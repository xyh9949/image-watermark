// 通用文件格式化、安全下载与无二次压缩 ZIP 打包工具

/**
 * 格式化文件大小为易读字符串。
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Bytes';

  const units = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unitIndex;
  return `${Number(value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1))} ${units[unitIndex]}`;
}

/**
 * 触发浏览器下载 Blob，并延迟释放 Object URL，避免部分浏览器或大文件下载被提前中断。
 */
export function downloadBlob(blob: Blob, fileName: string, revokeDelayMs = 1000): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, revokeDelayMs);
}

/**
 * 在新标签页安全预览 Blob 图片，并延迟释放 Object URL。
 */
export function openBlobPreview(blob: Blob, revokeDelayMs = 60_000): boolean {
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, opened ? revokeDelayMs : 1000);
  return Boolean(opened);
}

/**
 * 为重名文件自动追加数字后缀，避免 ZIP 打包时后一个文件静默覆盖前一个。
 */
export function dedupeFileName(fileName: string, usedNames: Set<string>): string {
  if (!usedNames.has(fileName)) {
    usedNames.add(fileName);
    return fileName;
  }

  const dotIndex = fileName.lastIndexOf('.');
  const baseName = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
  const extension = dotIndex > 0 ? fileName.slice(dotIndex) : '';

  let counter = 2;
  let candidate = `${baseName}_${counter}${extension}`;
  while (usedNames.has(candidate)) {
    counter += 1;
    candidate = `${baseName}_${counter}${extension}`;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * 使用 fflate 异步打包 ZIP（level: 0 仅归档不二次压缩，适合 JPG/PNG/WebP 等已压缩图片）。
 */
export async function zipFilesStore(files: Record<string, Uint8Array>): Promise<Blob> {
  const { zip } = await import('fflate');

  return new Promise<Blob>((resolve, reject) => {
    zip(files, { level: 0 }, (error, data) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(new Blob([data as BlobPart], { type: 'application/zip' }));
    });
  });
}
