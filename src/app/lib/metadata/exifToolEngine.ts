import type { ExifTags } from '@uswriting/exiftool';
import type { MetadataEditDraft, MetadataTag, MetadataWriteResult } from '@/app/types/metadata';

const WASM_ASSET_PATH = process.env.NEXT_PUBLIC_METADATA_WASM_URL || '/zeroperl.wasm';
const SUPPORTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const READ_ONLY_GROUPS = new Set(['File', 'Composite', 'ExifTool', 'System']);
const READ_ONLY_TAG_NAMES = new Set([
  'sourcefile',
  'directory',
  'filename',
  'filesize',
  'filemodifydate',
  'fileaccessdate',
  'filecreatedate',
  'filepermissions',
  'filetype',
  'filetypeextension',
  'mimetype',
  'imagewidth',
  'imageheight',
  'megapixels',
  'exifbyteorder',
  'encodingprocess',
  'bitspercomponent',
  'bitspersample',
  'colorcomponents',
  'ycbcrsubsampling',
]);

export const EMPTY_METADATA_DRAFT: MetadataEditDraft = {
  title: '',
  description: '',
  keywords: '',
  author: '',
  copyright: '',
  capturedAt: '',
  make: '',
  model: '',
  lens: '',
  orientation: '',
  software: '',
  comment: '',
  gpsLatitude: '',
  gpsLongitude: '',
  gpsAltitude: '',
};

type ExifToolJsonRow = Record<string, unknown>;
type ExifToolModule = typeof import('@uswriting/exiftool');

let exifToolPromise: Promise<ExifToolModule> | null = null;
let wasmFetched = false;

// 区分引擎启动失败与单个文件的读写错误，避免坏文件触发整批回退。
export function hasFetchedWasm() {
  return wasmFetched;
}
let operationQueue: Promise<unknown> = Promise.resolve();

// ExifTool 共享 WASM 实例、临时文件和输出缓冲，必须串行访问；失败不能阻塞后续任务。
function withExifTool<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(operation);
  operationQueue = result.catch(() => undefined);
  return result;
}

function loadExifTool() {
  exifToolPromise ??= import('@uswriting/exiftool').catch((error) => {
    exifToolPromise = null;
    throw error;
  });
  return exifToolPromise;
}

async function fetchWasmAsset(...args: unknown[]) {
  const [input, init] = args;
  const shouldUsePublicAsset = typeof input === 'string' && input.endsWith('zeroperl.wasm');
  const response = await fetch(shouldUsePublicAsset ? WASM_ASSET_PATH : input as RequestInfo | URL, init as RequestInit | undefined);
  if (!response.ok) throw new Error('Metadata engine unavailable');
  wasmFetched = true;
  return response;
}

export function isSupportedMetadataFile(file: File) {
  if (SUPPORTED_MIME_TYPES.has(file.type)) return true;

  const extension = file.name.split('.').pop()?.toLowerCase();
  return extension ? SUPPORTED_EXTENSIONS.has(extension) : false;
}

export function getSupportedMetadataFormats() {
  return 'JPG, JPEG, PNG, WebP';
}

export function readMetadata(file: File): Promise<MetadataTag[]> {
  return withExifTool(() => readMetadataInternal(file));
}

async function readMetadataInternal(file: File): Promise<MetadataTag[]> {
  if (!isSupportedMetadataFile(file)) {
    throw new Error(`Unsupported file format. Supported formats: ${getSupportedMetadataFormats()}.`);
  }

  const exifTool = await loadExifTool();
  const result = await exifTool.parseMetadata<ExifToolJsonRow[]>(file, {
    args: ['-json', '-G1', '-a', '-s'],
    fetch: fetchWasmAsset,
    transform: (data) => JSON.parse(data) as ExifToolJsonRow[],
  });

  if (!result.success) {
    throw new Error(result.error || 'ExifTool could not read metadata from this file.');
  }

  // 空结果或解析错误不代表字段已清空；有效图片应至少具有文件类型。
  const row = result.data[0];
  if (!row?.['File:FileType'] || row['ExifTool:Error']) {
    throw new Error(String(row?.['ExifTool:Error'] || 'Missing file type'));
  }
  return Object.entries(row)
    .map(([rawKey, value]) => createMetadataTag(rawKey, value))
    .sort((a, b) => {
      const groupSort = a.group.localeCompare(b.group);
      return groupSort === 0 ? a.name.localeCompare(b.name) : groupSort;
    });
}

export async function writeMetadataEntries(
  file: File,
  entries: ExifTags,
  outputSuffix = 'metadata'
): Promise<MetadataWriteResult> {
  try {
    return await withExifTool(() => writeMetadataEntriesInternal(file, entries, outputSuffix));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Metadata engine failed.';
    return { success: false, failedTags: Object.keys(entries).map((key) => ({ key, error: message })), error: message };
  }
}

async function writeMetadataEntriesInternal(
  file: File, entries: ExifTags, outputSuffix: string
): Promise<MetadataWriteResult> {
  const exifTool = await loadExifTool();
  const entryList = Object.entries(entries);
  const failedTags: MetadataWriteResult['failedTags'] = [];
  let workingFile = file;
  let wroteAnyTag = false;

  if (entryList.length === 0) {
    return {
      success: true,
      file,
      failedTags,
    };
  }

  const batchResult = await exifTool.writeMetadata(file, entries, {
    fetch: fetchWasmAsset,
  });

  if (batchResult.success) {
    return {
      success: true,
      file: createOutputFile(file, batchResult.data, outputSuffix),
      failedTags,
    };
  }

  const batchError = batchResult.error || 'ExifTool could not write metadata to this file.';

  for (const [key, value] of entryList) {
    const result = await exifTool.writeMetadata(workingFile, { [key]: value }, {
      fetch: fetchWasmAsset,
    });

    if (result.success) {
      wroteAnyTag = true;
      workingFile = createOutputFile(file, result.data, outputSuffix);
    } else {
      failedTags.push({
        key,
        error: result.error || 'ExifTool could not write this tag.',
      });
    }
  }

  if (!wroteAnyTag && failedTags.length > 0) {
    return {
      success: false,
      failedTags,
      error: batchError,
    };
  }

  if (!wroteAnyTag) {
    return {
      success: true,
      file,
      failedTags,
    };
  }

  return {
    success: true,
    file: workingFile,
    failedTags,
  };
}

export async function readWritableMetadataEntries(sourceFile: File): Promise<ExifTags> {
  const tags = await readMetadata(sourceFile);
  return buildWritableMetadataEntries(tags);
}

export async function copyWritableMetadata(
  sourceFile: File,
  targetFile: File,
  outputSuffix = 'metadata'
): Promise<MetadataWriteResult> {
  const entries = await readWritableMetadataEntries(sourceFile);
  return writeMetadataEntries(targetFile, entries, outputSuffix);
}

export async function clearMetadata(file: File, outputSuffix = 'clean'): Promise<MetadataWriteResult> {
  // 删除 ICC 是清除全部元数据的预期行为。双 -q 仅抑制警告，实际错误及非零退出码仍返回失败。
  return writeWithRawArgs(file, ['-all=', '-q', '-q'], outputSuffix);
}

export function stripCompressionMetadata(file: File): Promise<MetadataWriteResult> {
  // 压缩回退可能直接使用原像素编码。仅保留影响显示的色彩和旋转信息，删除隐私字段及文件尾数据。
  return writeWithRawArgs(file, [
    '-all=', '--icc_profile:all', '-Trailer:All=', '-tagsFromFile', '@',
    '-IFD0:Orientation', '-ExifIFD:ColorSpace', '-InteropIFD:InteropIndex', '-q', '-q',
  ], 'compressed');
}

// 仅核对清除目标，不能把尺寸、格式等由文件结构推导的属性当成隐私残留。
export function hasRemainingMetadata(tags: MetadataTag[], mode: 'all' | 'gps' | 'selected', keys: string[] = []) {
  return tags.some((tag) => {
    if (mode === 'selected') return keys.includes(tag.key);
    if (/^GPS/i.test(tag.name) || tag.key.startsWith('GPS:')) return true;
    if (mode === 'gps') return false;
    return ['EXIF', 'XMP', 'IPTC', 'ICC'].includes(tag.group) ||
      /^(Comment|UserComment|Author|Artist|Title|Description|Copyright|Keywords|Location|Creator|SerialNumber)$/i.test(tag.name);
  });
}

export async function clearGps(file: File, outputSuffix = 'nogps'): Promise<MetadataWriteResult> {
  // 同时移除 EXIF 和 XMP 中的 GPS 字段，避免另一份坐标残留。
  return writeWithRawArgs(file, ['-gps:all=', '-gps*=', '-xmp:geotag=', '-xmp:geotime='], outputSuffix);
}

export async function clearSelectedMetadata(file: File, tagKeys: string[]): Promise<MetadataWriteResult> {
  const entries = Object.fromEntries(tagKeys.map((key) => [key, ''])) as ExifTags;
  return writeMetadataEntries(file, entries, 'metadata');
}

export function downloadModifiedFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // 延迟释放 Object URL，避免部分浏览器或大文件下载未开始时被提前回收
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

// ExifTool 默认返回可读描述，方向字段统一用 EXIF 的 1 到 8 作为表单值。
const orientationNames = [
  'Horizontal (normal)', 'Mirror horizontal', 'Rotate 180', 'Mirror vertical',
  'Mirror horizontal and rotate 270 CW', 'Rotate 90 CW', 'Mirror horizontal and rotate 90 CW', 'Rotate 270 CW',
];

function orientationCode(value: string) {
  const code = orientationNames.indexOf(value) + 1;
  return code ? String(code) : value;
}

export function buildDraftFromTags(tags: MetadataTag[]): MetadataEditDraft {
  return {
    title: findTagDisplayValue(tags, ['Title', 'ObjectName']),
    description: findTagDisplayValue(tags, ['Description', 'ImageDescription', 'Caption-Abstract']),
    keywords: findTagDisplayValue(tags, ['Keywords', 'Subject']),
    author: findTagDisplayValue(tags, ['Artist', 'Creator', 'Author', 'By-line']),
    copyright: findTagDisplayValue(tags, ['Copyright', 'Rights']),
    capturedAt: toDateTimeLocal(findTagDisplayValue(tags, ['DateTimeOriginal', 'CreateDate', 'DateCreated'])),
    make: findTagDisplayValue(tags, ['Make']),
    model: findTagDisplayValue(tags, ['Model']),
    lens: findTagDisplayValue(tags, ['LensModel', 'Lens']),
    orientation: orientationCode(findTagDisplayValue(tags, ['Orientation'])),
    software: findTagDisplayValue(tags, ['Software']),
    comment: findTagDisplayValue(tags, ['Comment', 'UserComment']),
    gpsLatitude: extractCoordinate(findTagDisplayValue(tags, ['GPSLatitude']), findTagDisplayValue(tags, ['GPSLatitudeRef'])),
    gpsLongitude: extractCoordinate(findTagDisplayValue(tags, ['GPSLongitude']), findTagDisplayValue(tags, ['GPSLongitudeRef'])),
    gpsAltitude: extractAltitude(findTagDisplayValue(tags, ['GPSAltitude']), findTagDisplayValue(tags, ['GPSAltitudeRef'])),
  };
}

export function buildCommonMetadataEntries(
  draft: MetadataEditDraft,
  baseDraft: MetadataEditDraft
): ExifTags {
  const entries: ExifTags = {};
  const addIfChanged = (
    field: keyof MetadataEditDraft,
    tagNames: string[],
    transform: (value: string) => ExifTags[string] = (value) => value
  ) => {
    if (draft[field] === baseDraft[field]) return;
    const value = draft[field].trim();
    const tagValue = value ? transform(value) : '';
    for (const tagName of tagNames) {
      entries[tagName] = tagValue;
    }
  };

  addIfChanged('title', ['Title', 'ObjectName']);
  addIfChanged('description', ['Description', 'ImageDescription', 'Caption-Abstract']);
  addIfChanged('keywords', ['Keywords', 'Subject'], (value) => splitKeywords(value));
  addIfChanged('author', ['Artist', 'Creator', 'Author']);
  addIfChanged('copyright', ['Copyright', 'Rights']);
  addIfChanged('capturedAt', ['DateTimeOriginal', 'CreateDate'], toExifDateTime);
  addIfChanged('make', ['Make']);
  addIfChanged('model', ['Model']);
  addIfChanged('lens', ['LensModel']);
  // 数值模式跳过 ExifTool 对方向描述的反向解析，空值仍按删除处理。
  addIfChanged('orientation', ['Orientation#'], Number);
  addIfChanged('software', ['Software']);
  addIfChanged('comment', ['Comment', 'UserComment']);

  addGpsEntries(entries, draft, baseDraft);

  return entries;
}

// 空值代表删除字段；其余输入必须是完整数字，不能把非法坐标静默转成删除或截断值。
export function hasInvalidGpsDraft(draft: MetadataEditDraft): boolean {
  return (['gpsLatitude', 'gpsLongitude', 'gpsAltitude'] as const).some((field) => {
    const text = draft[field].trim();
    if (!text) return false;
    const value = Number(text);
    const limit = field === 'gpsLatitude' ? 90 : field === 'gpsLongitude' ? 180 : Infinity;
    return !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) || !Number.isFinite(value) || Math.abs(value) > limit;
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Bytes';

  const units = ['Bytes', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unitIndex;
  return `${Number(value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1))} ${units[unitIndex]}`;
}

function addGpsEntries(entries: ExifTags, draft: MetadataEditDraft, baseDraft: MetadataEditDraft) {
  const latitudeChanged = draft.gpsLatitude !== baseDraft.gpsLatitude;
  const longitudeChanged = draft.gpsLongitude !== baseDraft.gpsLongitude;
  const altitudeChanged = draft.gpsAltitude !== baseDraft.gpsAltitude;

  if (latitudeChanged) {
    const latitude = Number.parseFloat(draft.gpsLatitude);
    if (Number.isFinite(latitude)) {
      entries.GPSLatitude = Math.abs(latitude);
      entries.GPSLatitudeRef = latitude < 0 ? 'S' : 'N';
    } else {
      entries.GPSLatitude = '';
      entries.GPSLatitudeRef = '';
    }
  }

  if (longitudeChanged) {
    const longitude = Number.parseFloat(draft.gpsLongitude);
    if (Number.isFinite(longitude)) {
      entries.GPSLongitude = Math.abs(longitude);
      entries.GPSLongitudeRef = longitude < 0 ? 'W' : 'E';
    } else {
      entries.GPSLongitude = '';
      entries.GPSLongitudeRef = '';
    }
  }

  if (altitudeChanged) {
    const altitude = Number.parseFloat(draft.gpsAltitude);
    if (Number.isFinite(altitude)) {
      entries.GPSAltitude = Math.abs(altitude);
      // # 关闭 ExifTool 的显示值转换，确保 1 写成“海平面以下”而非无效的枚举文本。
      entries['GPSAltitudeRef#'] = altitude < 0 ? 1 : 0;
    } else {
      entries.GPSAltitude = '';
      entries.GPSAltitudeRef = '';
    }
  }
}

async function writeWithRawArgs(file: File, args: string[], outputSuffix: string): Promise<MetadataWriteResult> {
  try {
    return await withExifTool(() => writeWithRawArgsInternal(file, args, outputSuffix));
  } catch (error) {
    return { success: false, failedTags: [], error: error instanceof Error ? error.message : 'Metadata engine failed.' };
  }
}

async function writeWithRawArgsInternal(file: File, args: string[], outputSuffix: string): Promise<MetadataWriteResult> {
  const exifTool = await loadExifTool();
  const result = await exifTool.writeMetadata(file, {}, {
    args,
    fetch: fetchWasmAsset,
  });

  if (!result.success) {
    return {
      success: false,
      failedTags: [],
      error: result.error || 'ExifTool could not write this file.',
    };
  }

  return {
    success: true,
    file: createOutputFile(file, result.data, outputSuffix),
    failedTags: [],
  };
}

function createMetadataTag(rawKey: string, value: unknown): MetadataTag {
  const separatorIndex = rawKey.indexOf(':');
  const rawGroup = separatorIndex > -1 ? rawKey.slice(0, separatorIndex) : 'File';
  const name = separatorIndex > -1 ? rawKey.slice(separatorIndex + 1) : rawKey;
  const group = normalizeGroup(rawGroup, name);
  const displayValue = displayMetadataValue(value);

  return {
    group,
    name,
    key: rawKey,
    value,
    displayValue,
    editable: isEditableTag(group, rawGroup, name, value),
    changed: false,
  };
}

function normalizeGroup(rawGroup: string, name: string) {
  if (name === 'SourceFile') return 'File';
  if (rawGroup.startsWith('XMP')) return 'XMP';
  if (rawGroup.startsWith('IPTC')) return 'IPTC';
  if (rawGroup.startsWith('ICC')) return 'ICC';
  if (rawGroup.startsWith('PNG')) return 'PNG';
  if (rawGroup.startsWith('WebP')) return 'WebP';
  if (rawGroup === 'Composite') return 'Composite';
  if (rawGroup === 'ExifTool') return 'ExifTool';
  if (rawGroup === 'System') return 'System';
  if (rawGroup === 'File') return 'File';
  if (['EXIF', 'IFD0', 'IFD1', 'ExifIFD', 'GPS', 'InteropIFD', 'MakerNotes'].includes(rawGroup)) return 'EXIF';
  return rawGroup || 'File';
}

function isEditableTag(group: string, rawGroup: string, name: string, value: unknown) {
  const normalizedName = normalizeTagName(name);
  if (READ_ONLY_GROUPS.has(group)) return false;
  if (READ_ONLY_TAG_NAMES.has(normalizedName)) return false;
  if (rawGroup.toLowerCase().includes('maker')) return false;
  if (normalizedName.includes('thumbnail')) return false;
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) return false;
  return true;
}

function displayMetadataValue(value: unknown): string {
  if (value === null || typeof value === 'undefined') return '';
  if (Array.isArray(value)) return value.map(displayMetadataValue).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function findTagDisplayValue(tags: MetadataTag[], aliases: string[]) {
  const normalizedAliases = aliases.map(normalizeTagName);
  const tag = tags.find((item) => {
    const normalizedName = normalizeTagName(item.name);
    const normalizedKey = normalizeTagName(item.key.split(':').pop() ?? item.key);
    return normalizedAliases.includes(normalizedName) || normalizedAliases.includes(normalizedKey);
  });

  return tag?.displayValue ?? '';
}

function normalizeTagName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildWritableMetadataEntries(tags: MetadataTag[]): ExifTags {
  const entries: ExifTags = {};

  for (const tag of tags) {
    if (!tag.editable) continue;
    // 重编码已应用方向并转换为 sRGB，不能写回旧图的编码结构、色彩配置或像素尺寸。
    if (['RIFF', 'WebP', 'ICC'].includes(tag.group)) continue;
    if (['orientation', 'exifimagewidth', 'exifimageheight', 'pixelxdimension', 'pixelydimension'].includes(normalizeTagName(tag.name))) continue;

    const value = toWritableTagValue(tag.value);
    if (typeof value === 'undefined') continue;

    entries[tag.key] = value;
  }

  return entries;
}

function toWritableTagValue(value: unknown): ExifTags[string] | undefined {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (!Array.isArray(value)) return undefined;

  const primitiveValues = value.filter((item): item is string | number | boolean => (
    typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
  ));

  return primitiveValues.length === value.length ? primitiveValues : undefined;
}

function toDateTimeLocal(value: string) {
  const dateMatch = value.match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (dateMatch) {
    return `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${dateMatch[4]}:${dateMatch[5]}`;
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) return '';

  const timezoneOffsetMs = parsedDate.getTimezoneOffset() * 60_000;
  return new Date(parsedDate.getTime() - timezoneOffsetMs).toISOString().slice(0, 16);
}

function toExifDateTime(value: string) {
  return value.replace('T', ' ').replace(/^(\d{4})-(\d{2})-(\d{2})/, '$1:$2:$3');
}

function splitKeywords(value: string) {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function extractCoordinate(value: string, reference = '') {
  if (!value) return '';

  // 先解析度分秒；parseFloat 会把 "33 deg 51... S" 错截为正数 33。
  const dms = value.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:deg|°)\s*(\d+(?:\.\d+)?)\s*['′]\s*(\d+(?:\.\d+)?)/i);
  const direction = value.trim().match(/([NSEW])$/i)?.[1] || reference[0] || '';
  const sign = /[SW]/i.test(direction) || value.trim().startsWith('-') ? -1 : 1;
  const decimal = Number(value.trim().replace(/\s*[NSEW]$/i, ''));
  const coordinate = dms
    ? sign * (Math.abs(Number(dms[1])) + Number(dms[2]) / 60 + Number(dms[3]) / 3600)
    : sign * Math.abs(decimal);
  return Number.isFinite(coordinate) ? String(Number(coordinate.toFixed(6))) : value;
}

function extractAltitude(value: string, reference: string) {
  if (!value) return '';
  const altitude = Number.parseFloat(value);
  const belowSeaLevel = /below/i.test(`${value} ${reference}`) || reference === '1';
  return Number.isFinite(altitude) ? String(belowSeaLevel ? -Math.abs(altitude) : altitude) : value;
}

function createOutputFile(sourceFile: File, data: ArrayBuffer, suffix: string) {
  return new File([data], createOutputName(sourceFile.name, suffix), {
    type: sourceFile.type || 'application/octet-stream',
    lastModified: Date.now(),
  });
}

function createOutputName(fileName: string, suffix: string) {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0) return `${fileName}_${suffix}`;

  const baseName = fileName.slice(0, dotIndex);
  const extension = fileName.slice(dotIndex);
  return `${baseName}_${suffix}${extension}`;
}
