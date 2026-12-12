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

export function isAnimatedWebp(header: Uint8Array) {
  return String.fromCharCode(...header.subarray(12, 16)) === 'VP8X' && Boolean(header[20] & 2);
}

// 对包含 SMIL 或 CSS 关键帧的 SVG 不导出单帧快照。
export function hasSvgAnimation(root: Element) {
  return !!root.querySelector('animate, animateMotion, animateTransform, set') ||
    Array.from(root.querySelectorAll('style')).some(style => /@(?:-webkit-)?keyframes\b/i.test(style.textContent));
}

// 水印导出使用静态画布，按实际文件头识别动画，不能依赖扩展名区分 PNG 与 APNG。
export async function hasAnimation(file: File) {
  const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  const magic = String.fromCharCode(...header);
  if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') return isAnimatedWebp(header);
  if (magic.startsWith('\x89PNG\r\n\x1a\n')) {
    const prefix = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
    // 有大型色彩配置块时，动画标志可能在首段之后。
    if (!isAnimatedPng(prefix)) return false;
    return prefix.length === file.size || isAnimatedPng(new Uint8Array(await file.arrayBuffer()));
  }
  if (file.type === 'image/svg+xml') {
    return hasSvgAnimation(new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement);
  }
  return magic.startsWith('GIF8');
}
