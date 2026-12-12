// 文件验证工具函数
import { getCopy, type Locale } from '../i18n';
import { hasAnimation } from './animation';
import { formatFileSize } from './fileHelpers';

export { formatFileSize };

// 支持的图片格式
export const SUPPORTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg', 
  'image/png',
  'image/svg+xml',
  'image/webp'
] as const;

// 支持的文件扩展名
export const SUPPORTED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.svg',
  '.webp'
] as const;

// 文件大小限制（字节）
export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// 图片尺寸限制
export const MAX_IMAGE_DIMENSION = 8000; // 8000px
export const MIN_IMAGE_DIMENSION = 10; // 10px

// 验证结果接口
export type ValidationResult =
  | { isValid: true; width: number; height: number; warnings: string[] }
  | { isValid: false; errors: string[] };

// 文件信息接口
export interface FileInfo {
  name: string;
  size: number;
  type: string;
  lastModified: number;
}

// 小于 1 KB 的图标也可能是有效图片，以能否解码和实际像素尺寸为准。
async function validateFile(file: File, locale: Locale): Promise<ValidationResult> {
  const labels = getCopy(locale).upload;
  const failure = (reason: string): ValidationResult => ({ isValid: false, errors: [reason] });
  const extension = getFileExtension(file.name).toLowerCase();
  if (!isImageFile(file) || !SUPPORTED_EXTENSIONS.some((ext) => ext === extension)) {
    return failure(labels.unsupported);
  }
  if (file.size > MAX_FILE_SIZE) return failure(labels.tooLarge(formatFileSize(MAX_FILE_SIZE)));
  try {
    if (await hasAnimation(file)) return failure(labels.animated);
    const { width, height } = await getImageDimensions(file);
    if (Math.min(width, height) < MIN_IMAGE_DIMENSION || Math.max(width, height) > MAX_IMAGE_DIMENSION) {
      return failure(labels.invalidSize(MIN_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION));
    }
    const large = file.size > 10 * 1024 * 1024 || width * height > 16_000_000;
    return { isValid: true, width, height, warnings: large ? [labels.largeImage] : [] };
  } catch {
    return failure(labels.unreadable);
  }
}

// 按原索引收集并发结果，避免同名覆盖和解码速度改变批量命名顺序。
export async function validateFiles(files: File[], locale: Locale, onProgress: (percent: number) => void): Promise<ValidationResult[]> {
  const results = new Array<ValidationResult>(files.length);
  let nextIndex = 0;
  let completed = 0;
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, async () => {
    while (nextIndex < files.length) {
      const index = nextIndex++;
      results[index] = await validateFile(files[index], locale);
      onProgress(Math.round(++completed / files.length * 100));
    }
  }));
  return results;
}

/**
 * 获取文件扩展名
 */
export function getFileExtension(filename: string): string {
  const lastDotIndex = filename.lastIndexOf('.');
  return lastDotIndex === -1 ? '' : filename.slice(lastDotIndex);
}

/**
 * 获取图片尺寸
 */
export function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.width, height: img.height });
    };
    
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    
    img.src = url;
  });
}

/**
 * 检查是否为图片文件
 */
export function isImageFile(file: File): boolean {
  return SUPPORTED_IMAGE_TYPES.includes(file.type as typeof SUPPORTED_IMAGE_TYPES[number]);
}

/**
 * 生成文件预览URL
 */
export function createPreviewUrl(file: File): string {
  return URL.createObjectURL(file);
}

/**
 * 清理预览URL
 */
export function revokePreviewUrl(url: string): void {
  URL.revokeObjectURL(url);
}
