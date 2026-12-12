// 元数据 ExifTool WASM 独立 Web Worker，避免解析/写入 EXIF 阻塞主线程 UI

import type { ExifTags } from '@uswriting/exiftool';
import {
  clearGps,
  clearMetadata,
  clearSelectedMetadata,
  hasFetchedWasm,
  readMetadata,
  readWritableMetadataEntries,
  stripCompressionMetadata,
  writeMetadataEntries,
} from './exifToolEngine';

// ZeroPerl 1.0.10 仅用这两个全局名判断能否调用传入的 fetch，否则会加载 node:fs。
// 仅在这个专用 Worker 中声明标记，不修改依赖源码，也不访问 DOM。
// 不使用 typeof window：生产打包时可能被常量折叠，必须检查实际运行环境。
if (!('window' in globalThis) && !('document' in globalThis)) {
  Object.defineProperties(globalThis, {
    window: { value: globalThis },
    document: { value: Object.freeze({}) },
  });
}

export type MetadataWorkerRequest =
  | { id: number; action: 'readMetadata'; file: File }
  | { id: number; action: 'readWritableMetadataEntries'; file: File }
  | { id: number; action: 'writeMetadataEntries'; file: File; entries: ExifTags; outputSuffix?: string }
  | { id: number; action: 'clearMetadata'; file: File; outputSuffix?: string }
  | { id: number; action: 'stripCompressionMetadata'; file: File }
  | { id: number; action: 'clearGps'; file: File; outputSuffix?: string }
  | { id: number; action: 'clearSelectedMetadata'; file: File; tagKeys: string[] };

export type MetadataWorkerResponse =
  | { id: number; ok: true; data: unknown }
  | { id: number; ok: false; error: string; unavailable: boolean };

self.addEventListener('message', async (event: MessageEvent<MetadataWorkerRequest>) => {
  const request = event.data;

  try {
    let data: unknown;
    switch (request.action) {
      case 'readMetadata':
        data = await readMetadata(request.file);
        break;
      case 'readWritableMetadataEntries':
        data = await readWritableMetadataEntries(request.file);
        break;
      case 'writeMetadataEntries':
        data = await writeMetadataEntries(request.file, request.entries, request.outputSuffix);
        break;
      case 'clearMetadata':
        data = await clearMetadata(request.file, request.outputSuffix);
        break;
      case 'stripCompressionMetadata':
        data = await stripCompressionMetadata(request.file);
        break;
      case 'clearGps':
        data = await clearGps(request.file, request.outputSuffix);
        break;
      case 'clearSelectedMetadata':
        data = await clearSelectedMetadata(request.file, request.tagKeys);
        break;
    }

    // 写入 API 可能将初始化异常封装成失败结果，而不是直接抛出。
    if (!hasFetchedWasm() && data && typeof data === 'object' && 'success' in data && !data.success) {
      throw new Error('Metadata engine unavailable');
    }
    const response: MetadataWorkerResponse = { id: request.id, ok: true, data };
    self.postMessage(response);
  } catch (error) {
    const response: MetadataWorkerResponse = {
      id: request.id,
      ok: false,
      unavailable: !hasFetchedWasm(),
      error: error instanceof Error ? error.message : 'Metadata worker failed.',
    };
    self.postMessage(response);
  }
});
