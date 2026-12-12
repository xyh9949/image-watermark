import { fitsCanvas, isSvg, type ConversionRequest, type ConversionResult, type ConversionSettings } from './formats';

// Worker 无法可靠解码 SVG。只通过隔离的 Image 解码序列化结果，绝不向页面插入原始标记。
async function rasterizeSvg(file: File, targetWidth: number | null): Promise<ImageBitmap | 'animation' | 'large'> {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
  const root = doc.documentElement;
  if (!(root instanceof SVGSVGElement) || doc.querySelector('parsererror')) throw new Error('Invalid SVG');
  // 对声明了 SMIL 或 CSS 关键帧的 SVG 不做静态快照，避免与位图动图的处理规则不一致。
  if (root.querySelector('animate, animateMotion, animateTransform, set') ||
      Array.from(root.querySelectorAll('style')).some(style => /@(?:-webkit-)?keyframes\b/i.test(style.textContent))) {
    return 'animation';
  }
  const box = root.viewBox.baseVal;
  const length = (value: SVGLength) => value.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE ? 0 : value.value;
  const w = length(root.width.baseVal);
  const h = length(root.height.baseVal);
  const ratio = w && h ? w / h : box.width && box.height ? box.width / box.height : 0;
  if (ratio <= 0) throw new Error('Missing SVG dimensions');
  const width = targetWidth ?? Math.max(1, Math.round(w || h * ratio || box.width));
  const height = Math.max(1, Math.round(width / ratio));
  if (!fitsCanvas(width, height)) return 'large';
  // 只有固有尺寸、没有 viewBox 的 SVG 也必须缩放内容，而非只扩大画布。
  if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  // Chromium 对只有 viewBox 和 CSS 尺寸的 SVG 执行 createImageBitmap 时可能返回全透明位图。
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.style.setProperty('width', width + 'px', 'important');
  root.style.setProperty('height', height + 'px', 'important');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    context.drawImage(image, 0, 0, width, height);
    return canvas.transferToImageBitmap();
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 同一批次串行复用编码器；取消、离开页面或批次结束时终止 Worker，释放 WASM 内存。
export function createConverter(signal: AbortSignal) {
  let worker: Worker | undefined;
  const dispose = () => {
    worker?.terminate();
    worker = undefined;
  };
  signal.addEventListener('abort', dispose, { once: true });

  return async (file: File, settings: ConversionSettings): Promise<ConversionResult> => {
    let bitmap: ImageBitmap | undefined;
    if (isSvg(file)) {
      const raster = await rasterizeSvg(file, settings.svgWidth).catch(() => 'invalid' as const);
      if (typeof raster === 'string') return { error: raster };
      bitmap = raster;
    }
    if (signal.aborted) bitmap?.close();
    signal.throwIfAborted();
    return new Promise<ConversionResult>((resolve, reject) => {
      worker ??= new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' });
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = (event: MessageEvent<ConversionResult>) => {
        signal.removeEventListener('abort', abort);
        resolve(event.data);
      };
      worker.onerror = worker.onmessageerror = () => {
        signal.removeEventListener('abort', abort);
        dispose();
        resolve({ error: 'failed' });
      };
      worker.postMessage({ file, settings, bitmap } satisfies ConversionRequest, bitmap ? [bitmap] : []);
    });
  };
}
