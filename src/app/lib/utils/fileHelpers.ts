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

// STORE 流按 1 MiB 读取，避免同时持有所有原图的 ArrayBuffer 和完整 ZIP 字节数组。
export async function zipFilesStore(files: Record<string, Blob>, signal?: AbortSignal): Promise<Blob> {
  const { Zip, ZipPassThrough } = await import('fflate');
  const parts: Blob[] = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    parts.push(new Blob([data as BlobPart]));
  });
  const step = 1024 * 1024;
  for (const [name, file] of Object.entries(files)) {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    for (let offset = 0; offset < file.size; offset += step) {
      signal?.throwIfAborted();
      const chunk = await file.slice(offset, offset + step).arrayBuffer();
      entry.push(new Uint8Array(chunk), offset + step >= file.size);
    }
    if (!file.size) entry.push(new Uint8Array(), true);
  }
  zip.end();
  return new Blob(parts, { type: 'application/zip' });
}
