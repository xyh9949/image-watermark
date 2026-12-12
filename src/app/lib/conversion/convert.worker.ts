import type { AVIFModule } from '@jsquash/avif/codec/enc/avif_enc.js';
import { layoutFor } from '../resize/geometry';
import { isAnimatedPng, isAnimatedWebp } from '../utils/animation';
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
      (webp && isAnimatedWebp(header))) return 'animation';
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
    const { width: sourceWidth, height: sourceHeight } = image;
    if (!fitsCanvas(sourceWidth, sourceHeight)) return { error: 'large' };

    // 预览只回传有界缩略图及已校正方向的原始像素尺寸，修改裁剪参数时无需重复解码。
    if (!settings) {
      const scale = Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const preview = new OffscreenCanvas(width, height);
      const context = preview.getContext('2d');
      if (!context) return { error: 'failed' };
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      return { blob: await preview.convertToBlob(), width, height, sourceWidth, sourceHeight };
    }

    const options = settings.resize;
    const box = options && layoutFor(sourceWidth, sourceHeight, options);
    if (typeof box === 'string') return { error: box };
    const { width, height } = box ?? image;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    if (!ctx) return { error: 'failed' };
    if (box) {
      const { drawResized } = await import('../resize/render');
      await drawResized(ctx, image, box);
    } else {
      ctx.drawImage(image, 0, 0);
    }
    // putImageData 会覆盖目标 alpha，因此最后从像素背后铺底；透明输出不复制源文件元数据。
    if (settings.format === 'JPG' || (options?.sizing === 'box' && options.mode === 'pad' && !options.transparent)) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, width, height);
    }
    const type = outputTypes[settings.format];
    const blob = settings.format === 'PNG'
      ? await canvas.convertToBlob({ type })
      : new Blob([await encode(ctx.getImageData(0, 0, width, height), settings)], { type });
    if (!blob.size || blob.type !== type) return { error: 'failed' };
    return { blob, width, height, sourceWidth, sourceHeight };
  } finally {
    image.close();
  }
}

self.addEventListener('message', async (event: MessageEvent<ConversionRequest>) => {
  const result = await convert(event.data).catch(() => ({ error: 'failed' }));
  self.postMessage(result);
});
