import type { AVIFModule } from '@jsquash/avif/codec/enc/avif_enc.js';
import { isAnimatedPng } from '../compression/targetSize';
import { fitsCanvas, outputTypes, type ConversionRequest, type ConversionResult, type ConversionSettings } from './formats';

let avif: AVIFModule | undefined;

// 按容器标识判断，兼容 MIME 为空的手机文件；拒绝动画，避免静默丢掉后续帧。
async function decode(file: File): Promise<ImageBitmap | 'animation' | 'invalid'> {
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const ascii = String.fromCharCode(...header);
  const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
  const png = ascii.startsWith('\x89PNG\r\n\x1a\n');
  const webp = ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP';
  const brand = ascii.slice(4, 8) === 'ftyp' ? ascii.slice(8, 12) : '';
  const heic = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand);
  if (brand === 'avis' || brand === 'msf1' || brand === 'hevc' || brand === 'hevx' ||
      (webp && ascii.slice(12, 16) === 'VP8X' && (header[20] & 2))) return 'animation';
  if (!png && !jpeg && !webp && !heic && brand !== 'avif') return 'invalid';
  if (png && isAnimatedPng(new Uint8Array(await file.arrayBuffer()))) return 'animation';
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // 优先原生解码；仅在需要时加载 CSP 兼容的 HEIF 或 AVIF 解码器。
    if (heic) {
      const { heicTo } = await import('heic-to/csp');
      return heicTo({ blob: file, type: 'bitmap' });
    }
    if (brand === 'avif') {
      const { default: decodeAvif } = await import('@jsquash/avif/decode.js');
      const data = await decodeAvif(await file.arrayBuffer());
      if (data) return createImageBitmap(data);
    }
    return 'invalid';
  }
}

async function encode(pixels: ImageData, { format, quality }: ConversionSettings) {
  if (format === 'JPG') {
    const { default: jpeg } = await import('@jsquash/jpeg/encode.js');
    return jpeg(pixels, { quality, auto_subsample: quality < 90, chroma_subsample: quality < 90 ? 2 : 1 });
  }
  if (format === 'WebP') {
    const { default: webp } = await import('@jsquash/webp/encode.js');
    return webp(pixels, { quality, method: 4, use_sharp_yuv: 1, alpha_quality: 100 });
  }
  // 使用单线程入口，避免依赖 SharedArrayBuffer 或打包额外的多线程 Worker。
  const { defaultOptions } = await import('@jsquash/avif/meta.js');
  if (!avif) {
    const { default: factory } = await import('@jsquash/avif/codec/enc/avif_enc.js');
    const { initEmscriptenModule } = await import('@jsquash/avif/utils.js');
    avif = await initEmscriptenModule<AVIFModule>(factory);
  }
  const bytes = avif.encode(new Uint8Array(pixels.data.buffer), pixels.width, pixels.height, {
    ...defaultOptions, quality, qualityAlpha: 100, speed: 7,
  });
  if (!bytes) throw new Error('AVIF encoding failed');
  return bytes.slice().buffer;
}

async function convert({ file, bitmap, settings }: ConversionRequest): Promise<ConversionResult> {
  const image = bitmap ?? await decode(file).catch(() => 'invalid' as const);
  if (typeof image === 'string') return { error: image };
  try {
    const { width, height } = image;
    if (!fitsCanvas(width, height)) return { error: 'large' };
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    if (!ctx) return { error: 'failed' };
    // 只为不支持透明度的 JPG 铺底，其他目标保留 alpha。按像素重编码，不复制源文件的 EXIF。
    if (settings.format === 'JPG') {
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(image, 0, 0);
    const type = outputTypes[settings.format];
    const blob = settings.format === 'PNG'
      ? await canvas.convertToBlob({ type })
      : new Blob([await encode(ctx.getImageData(0, 0, width, height), settings)], { type });
    if (!blob.size || blob.type !== type) return { error: 'failed' };
    return { blob, width, height };
  } finally {
    image.close();
  }
}

self.addEventListener('message', async (event: MessageEvent<ConversionRequest>) => {
  const result = await convert(event.data).catch(() => ({ error: 'failed' }));
  self.postMessage(result);
});
