'use client';

import type { ExifTags } from '@uswriting/exiftool';
import type { MetadataTag, MetadataWriteResult } from '@/app/types/metadata';
import type { MetadataWorkerRequest, MetadataWorkerResponse } from './metadata.worker';

type PendingCall = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
};

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let requestCounter = 0;
const pendingCalls = new Map<number, PendingCall>();

function resetWorker(errorMessage: string) {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  const error = new Error(errorMessage);
  for (const pending of pendingCalls.values()) {
    pending.reject(error);
  }
  pendingCalls.clear();
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;

  try {
    const worker = new Worker(new URL('./metadata.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<MetadataWorkerResponse>) => {
      const response = event.data;
      const pending = pendingCalls.get(response.id);
      if (!pending) return;
      if (!response.ok && response.unavailable) {
        workerUnavailable = true;
        resetWorker(response.error);
        return;
      }
      pendingCalls.delete(response.id);
      if (response.ok) {
        pending.resolve(response.data);
      } else {
        pending.reject(new Error(response.error));
      }
    };
    worker.onerror = () => {
      workerUnavailable = true;
      resetWorker('Metadata worker encountered a runtime error.');
    };
    worker.onmessageerror = () => {
      workerUnavailable = true;
      resetWorker('Metadata worker failed to deserialize response.');
    };
    workerInstance = worker;
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type RequestPayload = DistributiveOmit<MetadataWorkerRequest, 'id'>;

async function callWorker<T>(payload: RequestPayload, fallback: () => Promise<T>): Promise<T> {
  const worker = getWorker();
  if (!worker) return fallback();

  const id = ++requestCounter;
  return new Promise<T>((resolve, reject) => {
    pendingCalls.set(id, {
      resolve: (value) => resolve(value as T),
      reject: (error) => {
        // Worker 不可用时自动平滑回退到主线程执行，确保功能不中断
        if (workerUnavailable) {
          fallback().then(resolve, reject);
        } else {
          reject(error);
        }
      },
    });
    try {
      worker.postMessage({ ...payload, id } as MetadataWorkerRequest);
    } catch {
      workerUnavailable = true;
      resetWorker('Metadata worker could not receive the request');
    }
  });
}

export function readMetadataAsync(file: File): Promise<MetadataTag[]> {
  return callWorker(
    { action: 'readMetadata', file },
    async () => (await import('./exifToolEngine')).readMetadata(file)
  );
}

export function readWritableMetadataEntriesAsync(file: File): Promise<ExifTags> {
  return callWorker(
    { action: 'readWritableMetadataEntries', file },
    async () => (await import('./exifToolEngine')).readWritableMetadataEntries(file)
  );
}

export function writeMetadataEntriesAsync(
  file: File,
  entries: ExifTags,
  outputSuffix = 'metadata'
): Promise<MetadataWriteResult> {
  return callWorker(
    { action: 'writeMetadataEntries', file, entries, outputSuffix },
    async () => (await import('./exifToolEngine')).writeMetadataEntries(file, entries, outputSuffix)
  );
}

export function clearMetadataAsync(file: File, outputSuffix = 'clean'): Promise<MetadataWriteResult> {
  return callWorker(
    { action: 'clearMetadata', file, outputSuffix },
    async () => (await import('./exifToolEngine')).clearMetadata(file, outputSuffix)
  );
}

export function stripCompressionMetadataAsync(file: File): Promise<MetadataWriteResult> {
  return callWorker(
    { action: 'stripCompressionMetadata', file },
    async () => (await import('./exifToolEngine')).stripCompressionMetadata(file)
  );
}

export function clearGpsAsync(file: File, outputSuffix = 'nogps'): Promise<MetadataWriteResult> {
  return callWorker(
    { action: 'clearGps', file, outputSuffix },
    async () => (await import('./exifToolEngine')).clearGps(file, outputSuffix)
  );
}

export function clearSelectedMetadataAsync(file: File, tagKeys: string[]): Promise<MetadataWriteResult> {
  return callWorker(
    { action: 'clearSelectedMetadata', file, tagKeys },
    async () => (await import('./exifToolEngine')).clearSelectedMetadata(file, tagKeys)
  );
}
