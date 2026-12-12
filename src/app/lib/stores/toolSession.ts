'use client';

import { useCallback, type SetStateAction } from 'react';
import { create } from 'zustand';
import type { CompressionSettings } from '../compression/imageCompression';
import type { ConversionResult, ConversionSettings } from '../conversion/formats';
import type { MetadataFileState } from '@/app/types/metadata';
import { useImageStore } from './imageStore';

export interface UploadedFileItem {
  id: string;
  file: File;
}

export interface CompressedFile {
  id: string;
  originalFile: File;
  compressedFile: File | null;
  originalSize: number;
  compressedSize: number;
  compressionRatio: number;
  status: 'pending' | 'processing' | 'completed' | 'error';
  error?: string;
  warning?: string;
  notice?: string;
}

export interface ConversionItem extends UploadedFileItem {
  result?: ConversionResult;
}

interface ToolSession {
  compressionFiles: UploadedFileItem[];
  compressionResults: CompressedFile[];
  compressionSettings: CompressionSettings;
  conversionItems: ConversionItem[];
  conversionActive: string;
  conversionSettings: ConversionSettings;
  resizeItems: ConversionItem[];
  resizeActive: string;
  resizeSettings: ConversionSettings;
  resizeTemplate: string;
  metadataFiles: MetadataFileState[];
  metadataActive: string | null;
  metadataSelected: string[];
}

// 与水印队列一样仅在当前标签页内存中保留文件。Worker、预览 URL 和弹窗仍由各页管理。
const useSession = create<ToolSession>(() => ({
  compressionFiles: [],
  compressionResults: [],
  compressionSettings: {
    mode: 'smart', targetKB: '200', allowResize: false, quality: 'medium', removeMetadata: true, deepCompression: false,
  },
  conversionItems: [],
  conversionActive: '',
  conversionSettings: { format: 'JPG', quality: 85, background: '#ffffff', svgWidth: null },
  resizeItems: [],
  resizeActive: '',
  resizeTemplate: 'resized-{name}',
  resizeSettings: {
    format: 'PNG', quality: 88, background: '#ffffff', svgWidth: null,
    resize: {
      sizing: 'box', mode: 'fit', width: 800, height: 800, percent: 50,
      ratioWidth: 1, ratioHeight: 1, lockedRatio: null, anchor: 4, enlarge: false, transparent: true,
    },
  },
  metadataFiles: [],
  metadataActive: null,
  metadataSelected: [],
}));

// 只订阅当前字段。异步任务用最新队列计算结果，避免并行读取时覆盖其他文件。
export function useSessionField<K extends keyof ToolSession>(key: K) {
  const value = useSession(state => state[key]);
  const setValue = useCallback((update: SetStateAction<ToolSession[K]>) => {
    useSession.setState(state => ({
      ...state, [key]: typeof update === 'function' ? update(state[key]) : update,
    }));
  }, [key]);
  return [value, setValue] as const;
}

export function hasLocalFiles() {
  const { compressionFiles, conversionItems, resizeItems, metadataFiles } = useSession.getState();
  return Boolean(compressionFiles.length || conversionItems.length || resizeItems.length || metadataFiles.length || useImageStore.getState().images.length);
}
