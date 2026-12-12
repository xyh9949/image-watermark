'use client';

import { useCallback, useState } from 'react';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { useImageStore } from '@/app/lib/stores';

// 左栏和中间拖放共用校验及消息状态，防止入口不同导致漏校验或重复添加。
export function useImageUpload(locale: Locale, { maxFiles = Infinity, disabled = false } = {}) {
  const isUploading = useImageStore((s) => s.isUploading);
  const addImages = useImageStore((s) => s.addImages);
  const getImageCount = useImageStore((s) => s.getImageCount);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const labels = getCopy(locale).upload;

  const handleFilesUpload = useCallback(async (files: File[]) => {
    if (disabled || isUploading) return;

    const currentCount = getImageCount();
    if (maxFiles !== Infinity && currentCount + files.length > maxFiles) {
      setValidationErrors([labels.maxFiles(maxFiles, currentCount)]);
      return;
    }

    try {
      const results = await addImages(files, locale);
      const errors: string[] = [];
      const warnings = new Set<string>();
      results.forEach((result, index) => {
        if (result.isValid) {
          result.warnings.forEach((warning) => warnings.add(warning));
        } else {
          errors.push(`${files[index].name}: ${result.errors.join(', ')}`);
        }
      });
      setValidationErrors(errors);
      setValidationWarnings([...warnings]);
    } catch (error) {
      setValidationErrors([labels.uploadFailed(error instanceof Error ? error.message : labels.unknownError)]);
    }
  }, [disabled, isUploading, maxFiles, addImages, getImageCount, labels, locale]);

  const clearMessages = useCallback(() => {
    setValidationErrors([]);
    setValidationWarnings([]);
  }, []);

  return {
    handleFilesUpload, validationErrors, validationWarnings, clearMessages,
    disabled: disabled || isUploading, maxFiles,
  };
}
