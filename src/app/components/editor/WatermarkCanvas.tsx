// 水印编辑Canvas组件

'use client';

import React, { useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  RotateCcw,
  Download,
  Eye,
  ImageIcon,
  Loader2,
  Maximize,
} from 'lucide-react';
import { useCanvas } from '@/app/hooks/useCanvas';
import { useImageStore, useWatermarkStore } from '@/app/lib/stores';
import type { ExportImageFormat } from '@/app/lib/canvas/fabricUtils';
import { downloadBlob, openBlobPreview } from '@/app/lib/utils/fileHelpers';
import { DEFAULT_LOCALE, getCopy, type Locale } from '@/app/lib/i18n';

interface WatermarkCanvasProps {
  className?: string;
  showControls?: boolean;
  locale?: Locale;
  onExport?: (dataUrl: string) => void;
}

function resolveExportFormat(mimeType: string | undefined): { format: ExportImageFormat; extension: string } {
  const normalized = mimeType?.toLowerCase() || '';
  if (normalized.includes('jpeg') || normalized.includes('jpg')) {
    return { format: 'jpeg', extension: '.jpg' };
  }
  if (normalized.includes('webp')) {
    return { format: 'webp', extension: '.webp' };
  }
  return { format: 'png', extension: '.png' };
}

export function WatermarkCanvas({
  className = '',
  showControls = true,
  locale = DEFAULT_LOCALE,
  onExport,
}: WatermarkCanvasProps) {
  const currentImage = useImageStore((s) => s.images.find((img) => img.id === s.currentImageId) || null);
  const currentConfig = useWatermarkStore((s) => s.currentConfig);
  const lastRenderedImageRef = useRef<unknown>(null);
  const loadedImageKeyRef = useRef<string | null>(null);

  const {
    canvasRef,
    isReady,
    currentImage: canvasImage,
    watermarks,
    loadImage,
    replaceWatermark,
    clearAllWatermarks,
    exportImage,
    exportBlob,
    fitToContainer,
  } = useCanvas({
    width: 800,
    height: 600,
    backgroundColor: '#f8f9fa',
  });
  const labels = getCopy(locale).watermarkCanvas;

  // 仅当选中的底图真正切换时重载画布，避免因对象引用或水印变更触发底图重绘闪烁
  useEffect(() => {
    if (!currentImage) {
      loadedImageKeyRef.current = null;
      return;
    }
    if (!isReady) return;

    const imageKey = `${currentImage.id}:${currentImage.url}`;
    if (loadedImageKeyRef.current === imageKey) return;

    let cancelled = false;

    const loadCurrentImage = async () => {
      try {
        await loadImage(currentImage);
        if (cancelled) return;
        loadedImageKeyRef.current = imageKey;
        fitToContainer();
      } catch (error) {
        if (!cancelled) {
          console.error('Failed to load image to canvas:', error);
        }
      }
    };

    void loadCurrentImage();

    return () => {
      cancelled = true;
    };
  }, [isReady, currentImage, loadImage, fitToContainer]);

  // 按动画帧合批并原子替换水印：先完整构造新水印再同帧替换旧水印，彻底消除闪烁
  useEffect(() => {
    if (!isReady || !canvasImage) return;

    let cancelled = false;
    const isNewImage = lastRenderedImageRef.current !== canvasImage;
    lastRenderedImageRef.current = canvasImage;

    const runRender = async () => {
      try {
        await replaceWatermark(currentConfig, () => cancelled);
      } catch (error) {
        if (!cancelled) {
          console.error('Failed to update watermark:', error);
        }
      }
    };

    if (isNewImage) {
      void runRender();
      return () => {
        cancelled = true;
      };
    }

    const frameId = requestAnimationFrame(() => {
      void runRender();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, [isReady, canvasImage, currentConfig, replaceWatermark]);

  // 保留原格式（含 WebP）导出单图，优先使用 Blob 降低内存开销
  const handleExport = useCallback(async () => {
    const { format, extension } = resolveExportFormat(currentImage?.type);
    const quality = format === 'png' ? 1.0 : 0.92;
    const fileName = currentImage?.name || 'image';
    const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '');
    const downloadName = `watermarked-${nameWithoutExt}${extension}`;

    if (onExport) {
      const dataUrl = exportImage(format, quality);
      if (dataUrl) onExport(dataUrl);
    }

    const blob = await exportBlob(format, quality);
    if (blob) {
      downloadBlob(blob, downloadName);
    }
  }, [exportBlob, exportImage, onExport, currentImage]);

  // 适应窗口
  const handleFitToWindow = useCallback(() => {
    fitToContainer();
  }, [fitToContainer]);

  // 使用 Blob URL 在新标签页安全预览（兼容 CSP 且避免巨型 Base64 字符串拼接）
  const handlePreview = useCallback(async () => {
    const { format } = resolveExportFormat(currentImage?.type);
    const quality = format === 'png' ? 1.0 : 0.92;
    const blob = await exportBlob(format, quality);
    if (blob) {
      openBlobPreview(blob);
    }
  }, [exportBlob, currentImage?.type]);

  // 清除水印
  const handleClearWatermarks = useCallback(() => {
    clearAllWatermarks();
  }, [clearAllWatermarks]);

  return (
    <section className={`tool-preview-shell ${className}`}>
      {/* 控制栏 */}
      {showControls && (
        <div className="tool-preview-toolbar">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <ImageIcon className="size-4 shrink-0" />
            <span className="truncate" title={currentImage?.name}>{currentImage?.name || labels.editor}</span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleFitToWindow}
              title={labels.fit}
              aria-label={labels.fit}
            >
              <Maximize className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handlePreview}
              title={labels.preview}
              aria-label={labels.preview}
            >
              <Eye className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleClearWatermarks}
              title={labels.clear}
              aria-label={labels.clear}
            >
              <RotateCcw className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleExport}
              title={labels.exportTitle}
              aria-label={labels.exportTitle}
              disabled={!isReady}
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Canvas容器 */}
      <div className="tool-preview-stage">
        <div data-canvas-container>
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-full touch-none"
            style={{
              display: isReady && currentImage ? 'block' : 'none',
              margin: '0 auto',
            }}
          />

          {/* 没有图片时的占位符 */}
          {!currentImage && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <Eye className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                <p className="text-muted-foreground">{labels.selectImage}</p>
              </div>
            </div>
          )}

          {/* Canvas初始化中 */}
          {currentImage && !isReady && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{labels.initializing}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 状态信息 */}
      {isReady && (
        <div className="tool-preview-status">
          <div className="flex flex-wrap items-center gap-2">
            <span>{currentImage?.width} × {currentImage?.height} px</span>
            <span>{labels.watermark}: {watermarks.length}</span>
          </div>

          <div className="flex items-center space-x-2">
            {currentConfig.enabled ? (
              <span className="flex items-center text-primary">
                <div className="w-2 h-2 bg-primary rounded-full mr-1"></div>
                {labels.enabled}
              </span>
            ) : (
              <span className="flex items-center text-gray-500">
                <div className="w-2 h-2 bg-gray-400 rounded-full mr-1"></div>
                {labels.disabled}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
