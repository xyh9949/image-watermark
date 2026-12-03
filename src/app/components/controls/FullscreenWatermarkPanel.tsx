'use client';

/* eslint-disable @next/next/no-img-element -- User-selected local object URL previews cannot be optimized by next/image. */

import React, { useEffect, useRef, useState } from 'react';
import { Select, Checkbox, ColorPicker } from 'antd';
import { LocalUpload } from '@/components/ui/local-upload';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Plus } from 'lucide-react';
import type { FullscreenWatermarkStyle } from '@/app/types';
import type { getCopy } from '@/app/lib/i18n';

type Labels = ReturnType<typeof getCopy>['watermarkControls'];

interface FullscreenWatermarkPanelProps {
  fullscreenStyle?: FullscreenWatermarkStyle;
  labels: Labels;
  onUpdateFullscreenStyle: (updates: Partial<FullscreenWatermarkStyle>) => void;
  onError: (message: string | null) => void;
}

export function FullscreenWatermarkPanel({
  fullscreenStyle,
  labels,
  onUpdateFullscreenStyle,
  onError,
}: FullscreenWatermarkPanelProps) {
  const [isUploading, setIsUploading] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  // 组件卸载时释放全屏水印图片 Object URL
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleImageUpload = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    onError(null);

    if (!file.type.startsWith('image/')) {
      onError(labels.chooseImageFile);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      onError(labels.imageTooLarge);
      return;
    }

    setIsUploading(true);
    // 统一使用 Object URL 替代 FileReader Base64，避免内存膨胀和 localStorage 配额溢出
    const imageUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      if (objectUrlRef.current && objectUrlRef.current !== imageUrl) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = imageUrl;

      const originalWidth = img.width;
      const originalHeight = img.height;
      const maxDimension = Math.max(originalWidth, originalHeight, 1);
      const defaultScale = Math.max(0.01, Math.min(3.0, 120 / maxDimension));

      onUpdateFullscreenStyle({
        imageUrl,
        imageScale: defaultScale,
        imageOriginalWidth: originalWidth,
        imageOriginalHeight: originalHeight,
      });
      setIsUploading(false);
    };

    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      onError(labels.imageReadFailed);
      setIsUploading(false);
    };

    img.src = imageUrl;
  };

  const handleRemoveImage = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    onUpdateFullscreenStyle({
      imageUrl: '',
      imageScale: 1.0,
      imageOriginalWidth: 100,
      imageOriginalHeight: 100,
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>{labels.mode}</Label>
        <Select
          aria-label={labels.mode}
          value={fullscreenStyle?.mode || 'text'}
          onChange={(value: 'text' | 'image') => onUpdateFullscreenStyle({ mode: value })}
          options={[
            { value: 'text', label: labels.fullscreenModeText },
            { value: 'image', label: labels.fullscreenModeImage },
          ]}
        />
      </div>

      {fullscreenStyle?.mode === 'text' && (
        <>
          <div className="space-y-2">
            <Label>{labels.watermarkContent}</Label>
            <Input
              aria-label={labels.watermarkContent}
              value={fullscreenStyle?.content || ''}
              onChange={(e) => onUpdateFullscreenStyle({ content: e.target.value })}
              placeholder={labels.watermarkTextPlaceholder}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{labels.font}</Label>
              <Select
                aria-label={labels.font}
                value={fullscreenStyle?.fontFamily || 'Arial'}
                onChange={(value) => onUpdateFullscreenStyle({ fontFamily: value })}
                options={[
                  { value: 'Arial', label: 'Arial' },
                  { value: 'Helvetica', label: 'Helvetica' },
                  { value: 'Times New Roman', label: 'Times New Roman' },
                  { value: 'Georgia', label: 'Georgia' },
                  { value: 'Verdana', label: 'Verdana' },
                ]}
              />
            </div>

            <div className="space-y-2">
              <Label>{labels.fontSize}</Label>
              <div className="flex items-center space-x-2">
                <Slider
                  aria-label={labels.fontSize}
                  value={[fullscreenStyle?.fontSize || 48]}
                  onValueChange={([value]) => onUpdateFullscreenStyle({ fontSize: value })}
                  min={12}
                  max={200}
                  step={1}
                  className="flex-1"
                />
                <Input
                  aria-label={labels.fontSize}
                  type="number"
                  value={fullscreenStyle?.fontSize || 48}
                  onChange={(e) => {
                    const value = Math.max(12, Math.min(200, parseInt(e.target.value, 10) || 48));
                    onUpdateFullscreenStyle({ fontSize: value });
                  }}
                  className="w-20"
                  min={12}
                  max={200}
                />
                <span className="text-sm text-gray-500">px</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{labels.color}</Label>
            <ColorPicker
              value={fullscreenStyle?.color || '#000000'}
              onChange={(_, hex) => onUpdateFullscreenStyle({ color: hex })}
              disabledAlpha
            >
              <Button variant="outline" className="w-full" aria-label={labels.color}>
                <span className="color-swatch" style={{ backgroundColor: fullscreenStyle?.color || '#000000' }} />
                {fullscreenStyle?.color || '#000000'}
              </Button>
            </ColorPicker>
          </div>
        </>
      )}

      {fullscreenStyle?.mode === 'image' && (
        <>
          <div className="space-y-2">
            <Label>{labels.uploadFullscreenImage}</Label>
            <LocalUpload
              accept="image/*"
              inputId="fullscreen-image-upload"
              multiple={false}
              disabled={isUploading}
              onFiles={handleImageUpload}
            >
              <Plus className="mx-auto mb-2 size-5 text-muted-foreground" />
              <p className="text-sm">
                {isUploading ? labels.uploading : fullscreenStyle?.imageUrl ? labels.replaceImage : labels.dragImage}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{labels.supportFullscreenImage}</p>
            </LocalUpload>

            {fullscreenStyle?.imageUrl && (
              <div className="mt-2 space-y-2">
                <img
                  src={fullscreenStyle.imageUrl}
                  alt={labels.imagePreviewAlt}
                  className="max-w-full h-20 object-contain border rounded"
                />
                <Button variant="outline" size="sm" onClick={handleRemoveImage} className="w-full">
                  {labels.removeImage}
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>{labels.imageScale}</Label>
            <div className="flex items-center space-x-2">
              <Slider
                aria-label={labels.imageScale}
                value={[fullscreenStyle?.imageScale || 1.0]}
                onValueChange={([value]) => onUpdateFullscreenStyle({ imageScale: value })}
                min={0.01}
                max={3.0}
                step={0.01}
                className="flex-1"
              />
              <Input
                aria-label={labels.imageScale}
                type="number"
                value={((fullscreenStyle?.imageScale || 1.0) * 100).toFixed(1)}
                onChange={(e) => {
                  const percentage = parseFloat(e.target.value) || 100;
                  const scale = Math.max(1, Math.min(300, percentage)) / 100;
                  onUpdateFullscreenStyle({ imageScale: scale });
                }}
                className="w-20"
                min={1}
                max={300}
                step={0.1}
              />
              <span className="text-sm text-gray-500">%</span>
            </div>
            {fullscreenStyle?.imageOriginalWidth && (
              <div className="text-xs text-gray-400">
                {labels.originalSize}: {fullscreenStyle.imageOriginalWidth} × {fullscreenStyle.imageOriginalHeight}px
                <br />
                {labels.currentSize}:{' '}
                {Math.round((fullscreenStyle.imageOriginalWidth || 100) * (fullscreenStyle.imageScale || 1.0))} ×{' '}
                {Math.round((fullscreenStyle.imageOriginalHeight || 100) * (fullscreenStyle.imageScale || 1.0))}px
              </div>
            )}
          </div>
        </>
      )}

      {/* 透明度 */}
      <div className="space-y-2">
        <Label>{labels.opacity}</Label>
        <div className="flex items-center space-x-2">
          <Slider
            aria-label={labels.opacity}
            value={[fullscreenStyle?.opacity ?? 0.1]}
            onValueChange={([value]) => onUpdateFullscreenStyle({ opacity: value })}
            min={0.01}
            max={1.0}
            step={0.01}
            className="flex-1"
          />
          <Input
            aria-label={labels.opacity}
            type="number"
            value={Math.round((fullscreenStyle?.opacity ?? 0.1) * 100)}
            onChange={(e) => {
              const percentage = parseInt(e.target.value, 10) || 10;
              const opacity = Math.max(1, Math.min(100, percentage)) / 100;
              onUpdateFullscreenStyle({ opacity });
            }}
            className="w-20"
            min={1}
            max={100}
          />
          <span className="text-sm text-gray-500">%</span>
        </div>
      </div>

      {/* 旋转角度 */}
      <div className="space-y-2">
        <Label>{labels.rotation}</Label>
        <div className="flex items-center space-x-2">
          <Slider
            aria-label={labels.rotation}
            value={[fullscreenStyle?.rotation ?? -45]}
            onValueChange={([value]) => onUpdateFullscreenStyle({ rotation: value })}
            min={-180}
            max={180}
            step={1}
            className="flex-1"
          />
          <Input
            aria-label={labels.rotation}
            type="number"
            value={fullscreenStyle?.rotation ?? -45}
            onChange={(e) => {
              const angle = Math.max(-180, Math.min(180, parseInt(e.target.value, 10) || -45));
              onUpdateFullscreenStyle({ rotation: angle });
            }}
            className="w-20"
            min={-180}
            max={180}
          />
          <span className="text-sm text-gray-500">°</span>
        </div>
      </div>

      {/* 平铺设置 */}
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>{labels.tileSpacing}</Label>
          <div className="flex items-center space-x-2">
            <Slider
              aria-label={labels.tileSpacing}
              value={[fullscreenStyle?.tileSpacing || 200]}
              onValueChange={([value]) => onUpdateFullscreenStyle({ tileSpacing: value })}
              min={1}
              max={500}
              step={1}
              className="flex-1"
            />
            <Input
              aria-label={labels.tileSpacing}
              type="number"
              value={fullscreenStyle?.tileSpacing || 200}
              onChange={(e) => {
                const spacing = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 200));
                onUpdateFullscreenStyle({ tileSpacing: spacing });
              }}
              className="w-20"
              min={1}
              max={500}
            />
            <span className="text-sm text-gray-500">px</span>
          </div>
        </div>

        <div className="space-y-2">
          <Label>{labels.tileDensity}</Label>
          <div className="flex items-center space-x-2">
            <Slider
              aria-label={labels.tileDensity}
              value={[fullscreenStyle?.tileDensity || 0.5]}
              onValueChange={([value]) => onUpdateFullscreenStyle({ tileDensity: value })}
              min={0.1}
              max={2.0}
              step={0.1}
              className="flex-1"
            />
            <Input
              aria-label={labels.tileDensity}
              type="number"
              value={(fullscreenStyle?.tileDensity || 0.5).toFixed(1)}
              onChange={(e) => {
                const density = Math.max(0.1, Math.min(2.0, parseFloat(e.target.value) || 0.5));
                onUpdateFullscreenStyle({ tileDensity: density });
              }}
              className="w-20"
              min={0.1}
              max={2.0}
              step={0.1}
            />
          </div>
        </div>
      </div>

      {/* 对角线模式 */}
      <div className="flex items-center space-x-2">
        <Checkbox
          id="diagonalMode"
          checked={fullscreenStyle?.diagonalMode || false}
          onChange={(e) => onUpdateFullscreenStyle({ diagonalMode: e.target.checked })}
          className="rounded"
        />
        <Label htmlFor="diagonalMode">{labels.diagonalMode}</Label>
      </div>
    </div>
  );
}
