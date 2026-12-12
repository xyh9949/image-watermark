// 批量水印处理器（使用离屏 StaticCanvas + Blob 导出 + 无二次压缩 ZIP 打包）

'use client';

import { WatermarkConfig, ImageInfo } from '../../types';
import {
  loadImageToCanvas,
  replaceWatermarkOnCanvas,
  exportCanvasAsBlob,
  clearWatermarks,
  type ExportImageFormat,
} from '../canvas/fabricUtils';
import { StaticCanvas } from 'fabric';
import {
  parseFileNameTemplate,
  getFileNameWithoutExtension,
  DEFAULT_FILENAME_TEMPLATE,
} from '../utils/renamingUtils';
import {
  dedupeFileName,
  downloadBlob,
  zipFilesStore,
} from '../utils/fileHelpers';

export interface BatchProcessingOptions {
  watermarkConfig: WatermarkConfig;
  images: ImageInfo[];
  onProgress?: (progress: number, currentImage: string) => void;
  signal?: AbortSignal;
  quality?: number; // 输出质量 0-1
  format?: 'png' | 'jpeg' | 'jpg' | 'webp';
  fileNameTemplate?: string;
}

export interface BatchProcessingResult {
  imageId: string;
  imageName: string;
  success: boolean;
  blob?: Blob;
  format?: ExportImageFormat;
  error?: string;
  processingTime: number;
}

function resolveBatchFormat(
  imageInfo: ImageInfo,
  explicitFormat?: BatchProcessingOptions['format']
): ExportImageFormat {
  if (explicitFormat) {
    if (explicitFormat === 'jpg' || explicitFormat === 'jpeg') return 'jpeg';
    if (explicitFormat === 'webp') return 'webp';
    return 'png';
  }

  const mimeType = imageInfo.type?.toLowerCase() || '';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpeg';
  if (mimeType.includes('webp')) return 'webp';
  return 'png';
}

function getExtensionForFormat(format: ExportImageFormat | undefined): string {
  if (format === 'jpeg') return '.jpg';
  if (format === 'webp') return '.webp';
  return '.png';
}

export class BatchWatermarkProcessor {
  private canvas: StaticCanvas | null = null;
  private isProcessing = false;

  constructor() {
    this.initializeCanvas();
  }

  private initializeCanvas() {
    try {
      // 使用离屏 StaticCanvas，避免挂载到 document.body 及初始化交互事件层
      const canvasElement = document.createElement('canvas');
      this.canvas = new StaticCanvas(canvasElement, {
        width: 800,
        height: 600,
        backgroundColor: 'transparent',
      });
    } catch (error) {
      console.error('Failed to initialize batch processing canvas:', error);
    }
  }

  /**
   * 开始批量处理
   */
  async processBatch(options: BatchProcessingOptions): Promise<BatchProcessingResult[]> {
    if (this.isProcessing) {
      throw new Error('Batch processing is already in progress');
    }

    if (!this.canvas) {
      throw new Error('Canvas not initialized');
    }

    this.isProcessing = true;

    const results: BatchProcessingResult[] = [];
    const { watermarkConfig, images, onProgress, signal } = options;

    try {
      for (let i = 0; i < images.length; i++) {
        signal?.throwIfAborted();

        const image = images[i];
        const startTime = Date.now();

        try {
          const progress = Math.round((i / images.length) * 100);
          onProgress?.(progress, image.name);

          const { blob, format } = await this.processImage(image, watermarkConfig, options);
          signal?.throwIfAborted();
          const processingTime = Date.now() - startTime;

          const result: BatchProcessingResult = {
            imageId: image.id,
            imageName: image.name,
            success: true,
            blob,
            format,
            processingTime,
          };

          results.push(result);
        } catch (error) {
          signal?.throwIfAborted();
          const processingTime = Date.now() - startTime;
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';

          const result: BatchProcessingResult = {
            imageId: image.id,
            imageName: image.name,
            success: false,
            error: errorMessage,
            processingTime,
          };

          results.push(result);
        }
      }

      onProgress?.(100, '');
    } finally {
      this.isProcessing = false;
    }

    return results;
  }

  /**
   * 处理单张图片并直接导出二进制 Blob，避免超大 Base64 字符串驻留内存
   */
  private async processImage(
    imageInfo: ImageInfo,
    watermarkConfig: WatermarkConfig,
    options: BatchProcessingOptions
  ): Promise<{ blob: Blob; format: ExportImageFormat }> {
    if (!this.canvas) {
      throw new Error('Canvas not available');
    }

    // 与预览共用底图布局、水印配置和原始像素裁切，不按批内图片面积重写用户设置。
    await loadImageToCanvas(this.canvas, imageInfo, options.signal);
    const layer = await replaceWatermarkOnCanvas(this.canvas, watermarkConfig, () => !!options.signal?.aborted);
    options.signal?.throwIfAborted();
    if (!layer) throw new Error('Watermark unavailable');
    const format = resolveBatchFormat(imageInfo, options.format);
    const blob = await exportCanvasAsBlob(this.canvas, format, options.quality ?? 0.92);
    if (!blob) throw new Error('Image export failed');
    return { blob, format };
  }

  dispose(): void {
    if (this.canvas) {
      clearWatermarks(this.canvas);
      void this.canvas.dispose().catch(() => undefined);
      this.canvas = null;
    }
    this.isProcessing = false;
  }
}

/**
 * 下载批量处理结果
 */
export async function downloadBatchResults(
  results: BatchProcessingResult[],
  zipName?: string,
  fileNameTemplate?: string,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  const successResults = results.filter((r): r is BatchProcessingResult & { blob: Blob } => Boolean(r.success && r.blob));

  if (successResults.length === 0) {
    throw new Error('No successful results to download');
  }

  const template = fileNameTemplate || DEFAULT_FILENAME_TEMPLATE;

  if (successResults.length === 1) {
    const result = successResults[0];
    const nameWithoutExt = getFileNameWithoutExtension(result.imageName);
    const generatedName = parseFileNameTemplate(template, nameWithoutExt, 1);
    const extension = getExtensionForFormat(result.format);
    downloadBlob(result.blob, `${generatedName}${extension}`);
    return;
  }

  await downloadAsZip(successResults, zipName, template, signal);
}

/**
 * 将多张图片以 STORE 模式（不二次压缩）打包成 ZIP 并下载，自动去重防止同名覆盖
 */
async function downloadAsZip(
  results: Array<BatchProcessingResult & { blob: Blob }>,
  zipName?: string,
  fileNameTemplate?: string,
  signal?: AbortSignal,
): Promise<void> {
  const files: Record<string, Blob> = {};
  const usedNames = new Set<string>();
  const template = fileNameTemplate || DEFAULT_FILENAME_TEMPLATE;

  for (let i = 0; i < results.length; i++) {
    signal?.throwIfAborted();
    const result = results[i];
    const nameWithoutExt = getFileNameWithoutExtension(result.imageName);
    const generatedName = parseFileNameTemplate(template, nameWithoutExt, i + 1);
    const extension = getExtensionForFormat(result.format);
    const safeFileName = dedupeFileName(`${generatedName}${extension}`, usedNames);
    files[safeFileName] = result.blob;
  }

  const zipBlob = await zipFilesStore(files, signal);
  signal?.throwIfAborted();
  const finalZipName = zipName || `watermarked-images-${new Date().toISOString().slice(0, 10)}.zip`;
  downloadBlob(zipBlob, finalZipName);
}
