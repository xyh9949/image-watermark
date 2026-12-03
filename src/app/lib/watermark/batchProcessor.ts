// 批量水印处理器（使用离屏 StaticCanvas + Blob 导出 + 无二次压缩 ZIP 打包）

'use client';

import { WatermarkConfig, ImageInfo } from '../../types';
import {
  createTextWatermark,
  createImageWatermark,
  createFullscreenWatermark,
  type ExportImageFormat,
} from '../canvas/fabricUtils';
import { StaticCanvas, FabricImage } from 'fabric';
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
import {
  adjustWatermarkForImage,
  ScaledWatermarkConfig,
  optimizeBatchConfiguration,
} from './batchScalingUtils';

export interface BatchProcessingOptions {
  watermarkConfig: WatermarkConfig;
  images: ImageInfo[];
  onProgress?: (progress: number, currentImage: string) => void;
  onImageComplete?: (imageId: string, result: Blob | null) => void;
  onComplete?: (results: BatchProcessingResult[]) => void;
  onError?: (error: Error, imageId?: string) => void;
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
  private shouldStop = false;
  private scaledConfig: ScaledWatermarkConfig | null = null;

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
    this.shouldStop = false;

    const results: BatchProcessingResult[] = [];
    const { watermarkConfig, images, onProgress, onImageComplete, onComplete, onError } = options;

    const optimization = optimizeBatchConfiguration(watermarkConfig, images);
    this.scaledConfig = optimization.optimizedConfig;

    try {
      for (let i = 0; i < images.length; i++) {
        if (this.shouldStop) {
          break;
        }

        const image = images[i];
        const startTime = Date.now();

        try {
          const progress = Math.round((i / images.length) * 100);
          onProgress?.(progress, image.name);

          const adjustedConfig = this.scaledConfig
            ? adjustWatermarkForImage(this.scaledConfig)
            : watermarkConfig;

          const { blob, format } = await this.processImage(image, adjustedConfig, options);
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
          onImageComplete?.(image.id, blob);
        } catch (error) {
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
          onImageComplete?.(image.id, null);
          onError?.(error instanceof Error ? error : new Error(errorMessage), image.id);
        }
      }

      onProgress?.(100, '');
      onComplete?.(results);
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error('Batch processing failed'));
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

    this.canvas.clear();

    const fabricImage = await this.loadImageToCanvas(imageInfo);
    const imageWidth = fabricImage.getOriginalSize().width || imageInfo.width || 800;
    const imageHeight = fabricImage.getOriginalSize().height || imageInfo.height || 600;

    // 保持与单张预览画布一致的逻辑尺寸，确保水印视觉比例一致
    const maxDisplayWidth = 800;
    const maxDisplayHeight = 600;
    const scale = Math.min(maxDisplayWidth / imageWidth, maxDisplayHeight / imageHeight, 1);

    const canvasWidth = Math.round(imageWidth * scale);
    const canvasHeight = Math.round(imageHeight * scale);

    this.canvas.setDimensions({
      width: canvasWidth,
      height: canvasHeight,
    });

    fabricImage.set({
      scaleX: scale,
      scaleY: scale,
      left: 0,
      top: 0,
    });

    this.canvas.add(fabricImage);

    if (watermarkConfig.enabled) {
      await this.applyWatermark(watermarkConfig);
    }

    this.canvas.renderAll();

    const quality = options.quality ?? 0.92;
    const format = resolveBatchFormat(imageInfo, options.format);
    const multiplier = 1 / scale;

    const blob = await this.canvas.toBlob({
      format,
      quality: format === 'png' ? 1.0 : quality,
      multiplier,
    });

    if (!blob) {
      throw new Error('Failed to export watermarked image');
    }

    return { blob, format };
  }

  private async loadImageToCanvas(imageInfo: ImageInfo): Promise<FabricImage> {
    const fabricImage = await FabricImage.fromURL(imageInfo.url, {
      crossOrigin: 'anonymous',
    });

    fabricImage.set({
      left: 0,
      top: 0,
      originX: 'left',
      originY: 'top',
      selectable: false,
      evented: false,
    });

    return fabricImage;
  }

  private async applyWatermark(config: WatermarkConfig): Promise<void> {
    if (!this.canvas) return;

    const canvasWidth = this.canvas.getWidth();
    const canvasHeight = this.canvas.getHeight();
    let watermarkObject = null;

    switch (config.type) {
      case 'text':
        watermarkObject = createTextWatermark(config, canvasWidth, canvasHeight);
        break;
      case 'image':
        watermarkObject = await createImageWatermark(config, canvasWidth, canvasHeight);
        break;
      case 'fullscreen':
        watermarkObject = await createFullscreenWatermark(config, canvasWidth, canvasHeight);
        break;
    }

    if (watermarkObject) {
      this.canvas.add(watermarkObject);
    }
  }

  stop(): void {
    this.shouldStop = true;
  }

  isRunning(): boolean {
    return this.isProcessing;
  }

  dispose(): void {
    if (this.canvas) {
      void this.canvas.dispose().catch(() => undefined);
      this.canvas = null;
    }
    this.isProcessing = false;
    this.shouldStop = true;
  }
}

/**
 * 下载批量处理结果
 */
export async function downloadBatchResults(
  results: BatchProcessingResult[],
  zipName?: string,
  fileNameTemplate?: string
): Promise<void> {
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

  await downloadAsZip(successResults, zipName, template);
}

/**
 * 将多张图片以 STORE 模式（不二次压缩）打包成 ZIP 并下载，自动去重防止同名覆盖
 */
async function downloadAsZip(
  results: Array<BatchProcessingResult & { blob: Blob }>,
  zipName?: string,
  fileNameTemplate?: string
): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  const template = fileNameTemplate || DEFAULT_FILENAME_TEMPLATE;

  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const arrayBuffer = await result.blob.arrayBuffer();
    const nameWithoutExt = getFileNameWithoutExtension(result.imageName);
    const generatedName = parseFileNameTemplate(template, nameWithoutExt, i + 1);
    const extension = getExtensionForFormat(result.format);
    const safeFileName = dedupeFileName(`${generatedName}${extension}`, usedNames);
    files[safeFileName] = new Uint8Array(arrayBuffer);
  }

  const zipBlob = await zipFilesStore(files);
  const finalZipName = zipName || `watermarked-images-${new Date().toISOString().slice(0, 10)}.zip`;
  downloadBlob(zipBlob, finalZipName);
}

export function createBatchProcessor(): BatchWatermarkProcessor {
  return new BatchWatermarkProcessor();
}
