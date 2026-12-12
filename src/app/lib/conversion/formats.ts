import type { ResizeOptions } from '../resize/geometry';

export const outputTypes = { JPG: 'image/jpeg', PNG: 'image/png', WebP: 'image/webp', AVIF: 'image/avif' };
export type OutputFormat = keyof typeof outputTypes;
export const accept = '.jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.svg,image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/svg+xml';

export interface ConversionSettings {
  format: OutputFormat;
  quality: number;
  background: string;
  svgWidth: number | null;
  resize?: ResizeOptions;
}

export type ConversionResult =
  | { blob: Blob; width: number; height: number; sourceWidth: number; sourceHeight: number }
  | { error: 'invalid' | 'large' | 'animation' | 'failed' | 'small' | 'dimensions' };
export interface ConversionRequest { file: File; settings?: ConversionSettings; bitmap?: ImageBitmap }

export function isSvg(file: File) {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

// 对 SVG 在栅格化前检查；对位图在分配画布、编码缓冲前检查。
export function fitsCanvas(width: number, height: number) {
  return width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 32_000_000;
}
