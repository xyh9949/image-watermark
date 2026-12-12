import { fitsCanvas } from '../conversion/formats';

export interface ResizeOptions {
  sizing: 'box' | 'width' | 'height' | 'long' | 'short' | 'percent' | 'ratio';
  mode: 'fit' | 'crop' | 'pad';
  width: number | null;
  height: number | null;
  percent: number | null;
  ratioWidth: number | null;
  ratioHeight: number | null;
  lockedRatio: number | null;
  anchor: number;
  enlarge: boolean;
  transparent: boolean;
}

export interface Layout {
  width: number;
  height: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  limited: boolean;
}

export function validOptions(options: ResizeOptions) {
  const { sizing, width, height, percent, ratioWidth, ratioHeight } = options;
  const valid = (v: number | null, max = 16384) => v !== null && Number.isInteger(v) && v > 0 && v <= max;
  if (sizing === 'ratio') return valid(ratioWidth) && valid(ratioHeight);
  if (sizing === 'percent') return valid(percent, 1000);
  if (sizing === 'height') return valid(height);
  if (sizing !== 'box') return valid(width);
  return valid(width) && valid(height) && fitsCanvas(width!, height!);
}

const pixels = (value: number) => Math.max(1, Math.round(value));

// 预览和 Worker 共用像素坐标：s 为取样矩形，d 为输出画布内的绘制矩形。
// 九宫格按行从左上角 0 排到右下角 8，奇数像素的余量只取整一次。
export function layoutFor(w: number, h: number, options: ResizeOptions): Layout | 'large' | 'small' | 'dimensions' {
  if (!validOptions(options)) return 'dimensions';
  const { sizing, mode, anchor, enlarge } = options;
  const width = options.width!;
  const height = options.height!;
  const x = (anchor % 3) / 2;
  const y = Math.floor(anchor / 3) / 2;
  const crop = sizing === 'ratio' || (sizing === 'box' && mode === 'crop');
  if (crop) {
    // 比例裁剪只裁掉多余区域，固定像素裁剪另做一次重采样。
    const ratio = sizing === 'ratio' ? options.ratioWidth! / options.ratioHeight! : width / height;
    const sw = Math.min(w, pixels(h * ratio));
    const sh = Math.min(h, pixels(w / ratio));
    const dw = sizing === 'ratio' ? sw : width;
    const dh = sizing === 'ratio' ? sh : height;
    if (!enlarge && (dw > sw || dh > sh)) return 'small';
    if (!fitsCanvas(dw, dh)) return 'large';
    return {
      width: dw, height: dh, sx: Math.round((w - sw) * x), sy: Math.round((h - sh) * y),
      sw, sh, dx: 0, dy: 0, dw, dh, limited: false,
    };
  }

  let scale: number;
  switch (sizing) {
    case 'width': scale = width / w; break;
    case 'height': scale = height / h; break;
    case 'long': scale = width / Math.max(w, h); break;
    case 'short': scale = width / Math.min(w, h); break;
    case 'percent': scale = options.percent! / 100; break;
    default: scale = Math.min(width / w, height / h);
  }
  const limited = !enlarge && scale > 1;
  if (limited && sizing === 'percent') return 'small';
  if (limited) scale = 1;
  const dw = pixels(w * scale);
  const dh = pixels(h * scale);
  const pad = sizing === 'box' && mode === 'pad';
  if (!fitsCanvas(dw, dh)) return 'large';
  return {
    width: pad ? width : dw, height: pad ? height : dh, sx: 0, sy: 0, sw: w, sh: h,
    dx: pad ? Math.round((width - dw) * x) : 0, dy: pad ? Math.round((height - dh) * y) : 0,
    dw, dh, limited,
  };
}
