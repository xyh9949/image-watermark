// Canvas操作自定义Hook

'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import { Canvas, FabricImage, FabricObject } from 'fabric';
import {
  initializeCanvas,
  loadImageToCanvas,
  applyWatermarkToCanvas,
  replaceWatermarkOnCanvas,
  removeWatermarkFromCanvas,
  clearWatermarks,
  exportCanvasAsImage,
  exportCanvasAsBlob,
  resizeCanvas,
  disposeCanvas,
  type ExportImageFormat,
} from '@/app/lib/canvas/fabricUtils';
import { FabricWatermarkObject } from '@/app/types/watermark';
import { WatermarkConfig, ImageInfo } from '@/app/types';

interface UseCanvasOptions {
  width?: number;
  height?: number;
  backgroundColor?: string;
  onCanvasReady?: (canvas: Canvas) => void;
  onObjectAdded?: (object: FabricObject) => void;
  onObjectRemoved?: (object: FabricObject) => void;
  onSelectionChanged?: (objects: FabricObject[]) => void;
}

interface UseCanvasReturn {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvas: Canvas | null;
  isReady: boolean;
  currentImage: FabricImage | null;
  watermarks: FabricWatermarkObject[];

  // 图片操作
  loadImage: (imageInfo: ImageInfo, signal: AbortSignal) => Promise<void>;
  clearImage: () => void;

  // 水印操作
  addWatermark: (config: WatermarkConfig) => Promise<FabricWatermarkObject | null>;
  replaceWatermark: (config: WatermarkConfig, shouldCancel?: () => boolean) => Promise<FabricWatermarkObject | null>;
  removeWatermark: (watermarkId: string) => void;
  updateWatermark: (watermarkId: string, config: WatermarkConfig) => Promise<void>;
  clearAllWatermarks: () => void;

  // Canvas操作
  exportImage: (format?: ExportImageFormat, quality?: number) => string | null;
  exportBlob: (format?: ExportImageFormat, quality?: number) => Promise<Blob | null>;
  resizeCanvas: (width: number, height: number) => void;
  fitToContainer: () => void;

  // 工具方法
  getCanvasDataURL: () => string | null;
  getCanvasBlob: (callback: (blob: Blob | null) => void, format?: string, quality?: number) => void;
}

export function useCanvas(options: UseCanvasOptions = {}): UseCanvasReturn {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastCssSizeRef = useRef<{ width: number; height: number } | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [currentImage, setCurrentImage] = useState<FabricImage | null>(null);
  const [watermarks, setWatermarks] = useState<FabricWatermarkObject[]>([]);

  // 初始化 Canvas（每个 DOM 节点仅初始化一次，通过 optionsRef 读取最新回调）
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let ownedCanvas: Canvas | null = null;
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const initCanvas = () => {
      if (disposed || !canvasRef.current) {
        return false;
      }

      try {
        const initialOptions = optionsRef.current;
        const fabricCanvas = initializeCanvas(canvasRef.current, {
          width: initialOptions.width || 800,
          height: initialOptions.height || 600,
          backgroundColor: initialOptions.backgroundColor || '#ffffff',
        });
        ownedCanvas = fabricCanvas;

        fabricCanvas.on('object:added', (e) => {
          if (e.target) optionsRef.current.onObjectAdded?.(e.target);
        });

        fabricCanvas.on('object:removed', (e) => {
          if (e.target) optionsRef.current.onObjectRemoved?.(e.target);
        });

        fabricCanvas.on('selection:created', (e) => {
          optionsRef.current.onSelectionChanged?.(e.selected || []);
        });

        fabricCanvas.on('selection:updated', (e) => {
          optionsRef.current.onSelectionChanged?.(e.selected || []);
        });

        fabricCanvas.on('selection:cleared', () => {
          optionsRef.current.onSelectionChanged?.([]);
        });

        setCanvas(fabricCanvas);
        setIsReady(true);
        optionsRef.current.onCanvasReady?.(fabricCanvas);
        return true;
      } catch {
        return false;
      }
    };

    let retryCount = 0;
    const maxRetries = 10;

    const tryInit = () => {
      if (disposed) return;
      if (initCanvas()) return;

      retryCount += 1;
      if (retryCount < maxRetries) {
        retryTimer = setTimeout(tryInit, 100 * retryCount);
      }
    };

    retryTimer = setTimeout(tryInit, 50);

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (ownedCanvas) disposeCanvas(ownedCanvas);
    };
  }, []);

  // 适应容器（仅调整 CSS 展示尺寸，不改变逻辑分辨率）
  const fitToContainer = useCallback(() => {
    if (!canvas || !canvasRef.current) return;

    const container = canvasRef.current.closest('[data-canvas-container]') ?? canvasRef.current.parentElement;
    if (!container) return;

    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;
    if (containerWidth === 0 || containerHeight === 0) return;

    const canvasAspectRatio = canvas.getWidth() / canvas.getHeight();
    const containerAspectRatio = containerWidth / containerHeight;

    let newWidth: number;
    let newHeight: number;

    if (canvasAspectRatio > containerAspectRatio) {
      newWidth = containerWidth;
      newHeight = containerWidth / canvasAspectRatio;
    } else {
      newHeight = containerHeight;
      newWidth = containerHeight * canvasAspectRatio;
    }

    const prevSize = lastCssSizeRef.current;
    if (
      prevSize &&
      Math.abs(prevSize.width - newWidth) < 0.5 &&
      Math.abs(prevSize.height - newHeight) < 0.5
    ) {
      return;
    }

    lastCssSizeRef.current = { width: newWidth, height: newHeight };
    canvas.setDimensions(
      { width: newWidth, height: newHeight },
      { cssOnly: true }
    );
  }, [canvas]);

  // 清除所有水印
  const clearAllWatermarks = useCallback(() => {
    if (!canvas) return;
    clearWatermarks(canvas);
    setWatermarks([]);
  }, [canvas]);

  // 加载图片并同步适配容器尺寸，避免切图时先以原始像素闪现再缩放
  const loadImage = useCallback(async (imageInfo: ImageInfo, signal: AbortSignal) => {
    if (!canvas) return;

    lastCssSizeRef.current = null;
    const image = await loadImageToCanvas(canvas, imageInfo, signal);
    signal.throwIfAborted();
    try {
      fitToContainer();
    } catch {}
    setWatermarks([]);
    setCurrentImage(image);
  }, [canvas, fitToContainer]);

  // 清除图片
  const clearImage = useCallback(() => {
    if (!canvas) return;
    lastCssSizeRef.current = null;
    canvas.clear();
    setCurrentImage(null);
    setWatermarks([]);
  }, [canvas]);

  // 原子替换水印（不先清空画布渲染无水印帧，彻底消除调参闪烁）
  const replaceWatermark = useCallback(
    async (config: WatermarkConfig, shouldCancel?: () => boolean): Promise<FabricWatermarkObject | null> => {
      if (!canvas) return null;

      const watermarkObject = await replaceWatermarkOnCanvas(canvas, config, shouldCancel);
      if (shouldCancel?.()) return null;

      setWatermarks((prev) => {
        if (!watermarkObject) return prev.length === 0 ? prev : [];
        return [watermarkObject];
      });
      return watermarkObject;
    },
    [canvas]
  );

  // 添加水印
  const addWatermark = useCallback(async (config: WatermarkConfig): Promise<FabricWatermarkObject | null> => {
    if (!canvas) return null;

    try {
      const watermarkObject = await applyWatermarkToCanvas(canvas, config);
      if (watermarkObject) {
        setWatermarks((prev) => [
          ...prev.filter((w) => w.id !== config.id),
          watermarkObject,
        ]);
      }
      return watermarkObject;
    } catch {
      return null;
    }
  }, [canvas]);

  // 移除水印
  const removeWatermark = useCallback((watermarkId: string) => {
    if (!canvas) return;

    setWatermarks((prev) => {
      const watermark = prev.find((w) => w.id === watermarkId);
      if (watermark) {
        removeWatermarkFromCanvas(canvas, watermark);
      }
      return prev.filter((w) => w.id !== watermarkId);
    });
  }, [canvas]);

  // 更新水印
  const updateWatermark = useCallback(async (_watermarkId: string, config: WatermarkConfig) => {
    await replaceWatermark(config);
  }, [replaceWatermark]);

  // 导出图片（DataURL）
  const exportImage = useCallback((format: ExportImageFormat = 'png', quality: number = 1.0): string | null => {
    if (!canvas) return null;
    return exportCanvasAsImage(canvas, format, quality);
  }, [canvas]);

  // 异步导出图片（Blob）
  const exportBlob = useCallback((format: ExportImageFormat = 'png', quality: number = 1.0): Promise<Blob | null> => {
    if (!canvas) return Promise.resolve(null);
    return exportCanvasAsBlob(canvas, format, quality);
  }, [canvas]);

  // 调整 Canvas 逻辑尺寸
  const resizeCanvasSize = useCallback((width: number, height: number) => {
    if (!canvas) return;
    resizeCanvas(canvas, width, height);
  }, [canvas]);

  // 获取 Canvas DataURL
  const getCanvasDataURL = useCallback((): string | null => {
    if (!canvas) return null;
    return canvas.toDataURL();
  }, [canvas]);

  // 获取 Canvas Blob
  const getCanvasBlob = useCallback((
    callback: (blob: Blob | null) => void,
    format: string = 'image/png',
    quality: number = 1.0
  ) => {
    if (!canvas) {
      callback(null);
      return;
    }
    canvas.getElement().toBlob(callback, format, quality);
  }, [canvas]);

  // 响应式调整（通过 ResizeObserver 监听容器实际尺寸变化）
  useEffect(() => {
    if (!isReady) return;

    const handleResize = () => {
      fitToContainer();
    };

    const container = canvasRef.current?.closest('[data-canvas-container]');
    const observer = new ResizeObserver(handleResize);
    if (container) observer.observe(container);

    const frameId = requestAnimationFrame(handleResize);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameId);
    };
  }, [isReady, fitToContainer]);

  return {
    canvasRef,
    canvas,
    isReady,
    currentImage,
    watermarks,
    loadImage,
    clearImage,
    addWatermark,
    replaceWatermark,
    removeWatermark,
    updateWatermark,
    clearAllWatermarks,
    exportImage,
    exportBlob,
    resizeCanvas: resizeCanvasSize,
    fitToContainer,
    getCanvasDataURL,
    getCanvasBlob,
  };
}
