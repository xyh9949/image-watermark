// 元数据 ExifTool WASM 独立 Web Worker，避免解析/写入 EXIF 阻塞主线程 UI

import type { ExifTags } from '@uswriting/exiftool';
import {
  clearGps,
  clearMetadata,
  clearSelectedMetadata,
  readMetadata,
  readWritableMetadataEntries,
  stripCompressionMetadata,
  writeMetadataEntries,
} from './exifToolEngine';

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
  | { id: number; ok: false; error: string };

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

    const response: MetadataWorkerResponse = { id: request.id, ok: true, data };
    self.postMessage(response);
  } catch (error) {
    const response: MetadataWorkerResponse = {
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : 'Metadata worker failed.',
    };
    self.postMessage(response);
  }
});
