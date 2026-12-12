import type { CodecResult, SizeTarget } from './imageCompression';

// 只检查 IDAT 前的 PNG 块，不在像素数据中搜索文本，不把 APNG 压成静态首帧。
export function isAnimatedPng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 8; offset + 12 <= bytes.length; offset += view.getUint32(offset) + 12) {
    const type = view.getUint32(offset + 4);
    if (type === 0x6163544c) return true; // acTL
    if (type === 0x49444154) return false; // IDAT
  }
  return true;
}

// 每个尺寸都从原始位图取样，避免在上一轮压缩的像素上反复重编码。
function rasterize(image: ImageBitmap, scale: number) {
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  if (!context) throw new Error('No 2D context');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return { canvas, context, width, height };
}

function nextScale(scale: number, size: number, limit: number) {
  // 文件字节数通常随像素面积变化；实际是否达标始终以编码后的字节数为准。
  return scale * Math.min(0.9, 0.94 * Math.sqrt(limit / size));
}

// 静态 PNG 仅在无损优化仍超限且用户同意时缩小，保留透明通道和 PNG 格式。
export async function resizePng(image: ImageBitmap, initialSize: number, limit: number): Promise<CodecResult> {
  let scale = nextScale(1, initialSize, limit);
  for (let i = 0; i < 4; i++) {
    const { canvas, width, height } = rasterize(image, scale);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    if (blob.size <= limit) {
      return { kind: 'encoded', bytes: await blob.arrayBuffer(), resized: { width, height } };
    }
    scale = nextScale(scale, blob.size, limit);
  }
  return { kind: 'oversize' };
}

// 每次搜索最多试编码 8 次；优先原分辨率，保留已试过且达标的最高质量候选。
export async function encodeToTarget(image: ImageBitmap, jpeg: boolean, target: SizeTarget): Promise<CodecResult> {
  const encode = jpeg
    ? await import('@jsquash/jpeg/encode.js').then(({ default: run }) =>
        (pixels: ImageData, quality: number) => run(pixels, { quality, auto_subsample: true }))
    : await import('@jsquash/webp/encode.js').then(({ default: run }) =>
        (pixels: ImageData, quality: number) => run(pixels, {
          quality, method: 4, use_sharp_yuv: 1, alpha_quality: 100,
        }));
  const limit = target.bytes;
  let scale = 1;
  let remaining = 8;
  for (let pass = 0; pass < 4 && remaining > 0; pass++) {
    const { context, width, height } = rasterize(image, scale);
    const pixels = context.getImageData(0, 0, width, height);
    let low = 35;
    let high = 95;
    let quality = pass === 0 ? 82 : low;
    let best: ArrayBuffer | undefined;
    while (low <= high && remaining > 0) {
      remaining--;
      const bytes = await encode(pixels, quality);
      if (bytes.byteLength <= limit) {
        best = bytes;
        if (bytes.byteLength >= limit * 0.98) break;
        low = quality + 1;
      } else {
        if (quality === low) {
          if (!best && target.allowResize) scale = nextScale(scale, bytes.byteLength, limit);
          break;
        }
        high = quality - 1;
      }
      // 首次超限先探测质量下限，确认本尺寸可行后再二分。
      quality = best ? Math.ceil((low + high) / 2) : low;
    }
    if (best) return { kind: 'encoded', bytes: best, resized: pass ? { width, height } : undefined };
    if (!target.allowResize) break;
  }
  return { kind: 'oversize' };
}
