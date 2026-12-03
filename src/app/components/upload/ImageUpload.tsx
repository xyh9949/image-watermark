// 图片上传主组件

'use client';

import React, { useCallback } from 'react';
import { LocalUpload } from '@/components/ui/local-upload';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Upload,
  AlertCircle,
  X,
  Plus
} from 'lucide-react';
import { useImageStore } from '@/app/lib/stores';
import type { useImageUpload } from '@/app/hooks/useImageUpload';
import { FilePreviewList } from './FilePreview';
import {
  SUPPORTED_IMAGE_TYPES,
  MAX_FILE_SIZE,
  formatFileSize
} from '@/app/lib/utils/fileValidation';
import { DEFAULT_LOCALE, getCopy, type Locale } from '@/app/lib/i18n';

interface ImageUploadProps {
  className?: string;
  upload: ReturnType<typeof useImageUpload>;
  locale?: Locale;
}

export function ImageUpload({
  className = '',
  upload,
  locale = DEFAULT_LOCALE
}: ImageUploadProps) {
  const images = useImageStore((s) => s.images);
  const selectedImageIds = useImageStore((s) => s.selectedImageIds);
  const isUploading = useImageStore((s) => s.isUploading);
  const uploadProgress = useImageStore((s) => s.uploadProgress);
  const removeImage = useImageStore((s) => s.removeImage);
  const removeImages = useImageStore((s) => s.removeImages);
  const selectImage = useImageStore((s) => s.selectImage);
  const selectImages = useImageStore((s) => s.selectImages);
  const clearSelection = useImageStore((s) => s.clearSelection);
  const setCurrentImage = useImageStore((s) => s.setCurrentImage);
  const hasAnyImages = images.length > 0;
  const hasSelected = selectedImageIds.length > 0;
  const imageCount = images.length;

  const { handleFilesUpload, validationErrors, validationWarnings, clearMessages, disabled, maxFiles } = upload;
  const labels = getCopy(locale).upload;

  // 移除选中的图片
  const handleRemoveSelected = useCallback(() => {
    if (selectedImageIds.length > 0) {
      removeImages(selectedImageIds);
      clearSelection();
    }
  }, [removeImages, selectedImageIds, clearSelection]);

  return (
    <div className={`flex flex-col h-full space-y-4 ${className}`}>
      {/* 上传区域 */}
      <Card className={`flex-shrink-0 ${hasAnyImages ? 'p-4' : 'p-6'}`}>
        <div className="space-y-4">
          {/* 标题 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Upload className="h-5 w-5" />
              <h2 className="text-lg font-semibold">{labels.title}</h2>
            </div>
            {hasAnyImages && (
              <span className="text-sm text-muted-foreground">
                {maxFiles === Infinity ? labels.count(imageCount) : labels.limitedCount(imageCount, maxFiles)}
              </span>
            )}
          </div>

          {/* 拖拽上传区域 */}
          <LocalUpload accept={SUPPORTED_IMAGE_TYPES.join(',')} compact={hasAnyImages} disabled={disabled || isUploading} onFiles={handleFilesUpload}>


            <div className={hasAnyImages ? 'space-y-2' : 'space-y-4'}>
              {isUploading ? (
                <>
                  <Upload className={`mx-auto text-primary animate-bounce ${hasAnyImages ? 'h-6 w-6' : 'h-12 w-12'}`} />
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">{labels.uploading}</p>
                    <Progress value={uploadProgress} className="w-full max-w-xs mx-auto" />
                    <p className="text-xs text-muted-foreground">{uploadProgress}%</p>
                  </div>
                </>
              ) : (
                <>
                  <Upload className={`mx-auto text-muted-foreground ${hasAnyImages ? 'h-6 w-6' : 'h-12 w-12'}`} />
                  <div className="space-y-2">
                    <p className={`text-muted-foreground ${hasAnyImages ? 'text-xs' : 'text-sm'}`}>
                      {(hasAnyImages
                          ? labels.addMoreHint
                          : labels.emptyHint)
                      }
                    </p>
                    {!hasAnyImages && (
                      <p className="text-xs text-muted-foreground">
                        {labels.support} {formatFileSize(MAX_FILE_SIZE)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-center">
                    <Button variant="outline" size={hasAnyImages ? 'sm' : 'default'} disabled={disabled}>
                      <Plus className="h-4 w-4 mr-2" />
                      {hasAnyImages ? labels.addMore : labels.choose}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </LocalUpload>

        </div>
      </Card>

      {/* 错误和警告信息 */}
      {(validationErrors.length > 0 || validationWarnings.length > 0) && (
        <div className="space-y-2">
          {validationErrors.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-1">
                  {validationErrors.map((error, index) => (
                    <div key={index}>{error}</div>
                  ))}
                </div>
              </AlertDescription>
              <Button
                variant="ghost"
                size="sm"
                className="absolute top-2 right-2"
                onClick={clearMessages}
              >
                <X className="h-4 w-4" />
              </Button>
            </Alert>
          )}

          {validationWarnings.length > 0 && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-1">
                  {validationWarnings.map((warning, index) => (
                    <div key={index}>{warning}</div>
                  ))}
                </div>
              </AlertDescription>
              <Button
                variant="ghost"
                size="sm"
                className="absolute top-2 right-2"
                onClick={clearMessages}
              >
                <X className="h-4 w-4" />
              </Button>
            </Alert>
          )}
        </div>
      )}

      {/* 图片列表 - 带内置滚动条，避免页面整体滚动 */}
      {hasAnyImages && (
        <Card className="flex flex-col max-h-[60vh]">
          {/* 列表标题和操作 - 固定在顶部 */}
          <div className="flex-shrink-0 py-3 border-b">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">
                {labels.uploaded} ({imageCount})
              </h3>
              {hasSelected && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={labels.deleteSelected}
                  aria-label={labels.deleteSelected}
                  onClick={handleRemoveSelected}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {/* 文件预览列表 - 内置滚动区域 */}
          <div className="flex-1 overflow-y-auto py-2">
            {/* {{ Shrimp-X: Modify - 修复图片切换问题，点击图片时同时选择和设置为当前图片. Approval: Cunzhi(ID:timestamp). }} */}
            <FilePreviewList
              images={images}
              selectedIds={selectedImageIds}
              showProgress={isUploading}
              onSelect={(imageId) => {
                selectImage(imageId);
                setCurrentImage(imageId); // 同时设置为当前图片
              }}
              onSelectMultiple={selectImages}
              onRemove={removeImage}
              onPreview={setCurrentImage}
              locale={locale}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
