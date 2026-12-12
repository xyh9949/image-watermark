import type { Layout } from './geometry';

// 先裁后缩，避免超宽长图为裁剪区域以外的像素分配重采样缓冲。
export async function drawResized(ctx: OffscreenCanvasRenderingContext2D, image: ImageBitmap, box: Layout) {
  const { sx, sy, sw, sh, dx, dy, dw, dh } = box;
  if (sw === dw && sh === dh) {
    ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
    return;
  }
  // 超大图用浏览器原生缩放，避免同时分配多份全尺寸像素和 WASM 浮点缓冲。
  if (sw * sh + dw * dh <= 16_000_000) {
    const input = new OffscreenCanvas(sw, sh);
    const source = input.getContext('2d', { willReadFrequently: true });
    if (source) {
      try {
        source.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
        const pixels = source.getImageData(0, 0, sw, sh);
        input.width = input.height = 1;
        const { default: resize } = await import('@jsquash/resize');
        // 预乘透明度并在线性空间采样，减少透明边缘的暗边。
        const scaled = await resize(pixels, { width: dw, height: dh, method: 'lanczos3', premultiply: true, linearRGB: true });
        ctx.putImageData(scaled, dx, dy);
        return;
      } catch {
        // WASM 加载失败的环境仍可按同一组坐标输出。
      }
    }
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
}
