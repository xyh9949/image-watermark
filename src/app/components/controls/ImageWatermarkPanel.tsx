'use client';

/* eslint-disable @next/next/no-img-element -- User-selected local object URL previews cannot be optimized by next/image. */

import React, { useEffect, useRef, useState } from 'react';
import { LocalUpload } from '@/components/ui/local-upload';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Plus, X } from 'lucide-react';
import type { ImageWatermarkStyle, WatermarkType } from '@/app/types';
import type { getCopy } from '@/app/lib/i18n';

type Labels = ReturnType<typeof getCopy>['watermarkControls'];

interface ImageWatermarkPanelProps {
  imageStyle?: ImageWatermarkStyle;
  labels: Labels;
  onSetWatermarkType: (type: WatermarkType) => void;
  onUpdateImageStyle: (updates: Partial<ImageWatermarkStyle>) => void;
  onError: (message: string | null) => void;
}

export function ImageWatermarkPanel({
  imageStyle,
  labels,
  onSetWatermarkType,
  onUpdateImageStyle,
  onError,
}: ImageWatermarkPanelProps) {
  const [watermarkImage, setWatermarkImage] = useState<File | null>(null);
  const [watermarkImageUrl, setWatermarkImageUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  // 组件卸载时回收 Object URL，防止内存泄漏
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleUpload = (files: File[]) => {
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
    const imageUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      // 替换前先释放旧的 Object URL
      if (objectUrlRef.current && objectUrlRef.current !== imageUrl) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = imageUrl;

      setWatermarkImage(file);
      setWatermarkImageUrl(imageUrl);
      onSetWatermarkType('image');
      onUpdateImageStyle({
        imageUrl,
        width: img.width,
        height: img.height,
        scale: 1.0,
        opacity: 0.8,
        rotation: 0,
        blendMode: 'normal',
        maintainAspectRatio: true,
      });
      setIsUploading(false);
    };

    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      onError(labels.imageLoadFailed);
      setIsUploading(false);
    };

    img.src = imageUrl;
  };

  const handleRemove = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setWatermarkImage(null);
    setWatermarkImageUrl(null);
    onUpdateImageStyle({ imageUrl: '' });
    onSetWatermarkType('text');
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>{labels.watermarkImage}</Label>
        {!watermarkImageUrl ? (
          <div className="space-y-2">
            <LocalUpload
              accept="image/*"
              inputId="watermark-image-upload"
              multiple={false}
              disabled={isUploading}
              onFiles={handleUpload}
            >
              <Plus className="mx-auto mb-2 size-5 text-muted-foreground" />
              {isUploading ? labels.uploading : labels.chooseImage}
            </LocalUpload>
            <p className="text-xs text-muted-foreground">{labels.supportWatermarkImage}</p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="relative border rounded-lg p-2 bg-gray-50">
              <img
                src={watermarkImageUrl}
                alt={labels.imagePreviewAlt}
                className="w-full h-20 object-contain rounded"
              />
              <Button
                variant="destructive"
                size="sm"
                className="absolute top-1 right-1"
                onClick={handleRemove}
                title={labels.removeImage}
                aria-label={labels.removeImage}
              >
                <X className="size-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {watermarkImage?.name} ({Math.round((watermarkImage?.size || 0) / 1024)}KB)
            </p>
          </div>
        )}
      </div>

      {watermarkImageUrl && imageStyle && (
        <>
          <div className="space-y-2">
            <Label>
              {labels.imageScale} ({Math.round(imageStyle.scale * 100)}%)
            </Label>
            <Slider
              aria-label={labels.imageScale}
              value={[imageStyle.scale * 100]}
              onValueChange={([scale]) => onUpdateImageStyle({ scale: scale / 100 })}
              min={10}
              max={300}
              step={5}
              className="w-full"
            />
            <div className="text-xs text-muted-foreground">
              {labels.originalSize}: {imageStyle.width} × {imageStyle.height}
            </div>
          </div>

          <div className="space-y-2">
            <Label>
              {labels.opacity} ({Math.round(imageStyle.opacity * 100)}%)
            </Label>
            <Slider
              aria-label={labels.opacity}
              value={[imageStyle.opacity * 100]}
              onValueChange={([opacity]) => onUpdateImageStyle({ opacity: opacity / 100 })}
              min={10}
              max={100}
              step={1}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <Label>
              {labels.rotation} ({imageStyle.rotation}°)
            </Label>
            <Slider
              aria-label={labels.rotation}
              value={[imageStyle.rotation]}
              onValueChange={([rotation]) => onUpdateImageStyle({ rotation })}
              min={-180}
              max={180}
              step={1}
              className="w-full"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => onUpdateImageStyle({ scale: 1.0, opacity: 0.8, rotation: 0 })}
          >
            {labels.resetParams}
          </Button>
        </>
      )}
    </div>
  );
}
