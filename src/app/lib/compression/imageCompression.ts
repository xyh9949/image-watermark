import { getCopy, type Locale } from '@/app/lib/i18n';
import type { ExifTags } from '@uswriting/exiftool';

export interface CompressionSettings {
  mode: 'smart' | 'target';
  targetKB: string;
  allowResize: boolean;
  quality: 'high' | 'medium' | 'low';
  removeMetadata: boolean;
  deepCompression: boolean;
}

export interface SizeTarget {
  bytes: number;
  allowResize: boolean;
}

// 与文件大小显示统一，1 KB = 1024 字节；空值和非法值不能退回普通压缩。
export function validTargetKB(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 102400;
}

export interface CodecRequest {
  file: File;
  quality: CompressionSettings['quality'];
  deepCompression: boolean;
  target?: SizeTarget;
}

export type CodecResult = { kind: 'encoded'; bytes: ArrayBuffer; deepBytes?: ArrayBuffer; resized?: { width: number; height: number } }
  | { kind: 'withinLimit' } | { kind: 'oversize' }
  | { kind: 'invalid' } | { kind: 'animation' } | { kind: 'fallback' };

// 每批串行复用一个 Worker，按格式懒加载 WASM，批次结束释放编码器内存。
export function createImageCompressor(locale: Locale) {
  const copy = getCopy(locale).compress.page;
  let worker: Worker | undefined;

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const dispose = () => {
    lifetime.abort();
    worker?.terminate();
    worker = undefined;
  };

  const encode = (request: CodecRequest) => new Promise<CodecResult>((resolve, reject) => {
    // 取消后结束等待中的 Promise；元数据处理晚于取消返回时，也不再创建 Worker。
    signal.throwIfAborted();
    worker ??= new Worker(new URL('./compression.worker.ts', import.meta.url), { type: 'module' });
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<CodecResult>) => {
      signal.removeEventListener('abort', abort);
      resolve(event.data);
    };
    worker.onerror = worker.onmessageerror = () => {
      signal.removeEventListener('abort', abort);
      worker?.terminate();
      worker = undefined;
      reject(new Error(copy.compressionFailed));
    };
    worker.postMessage(request);
  });

  async function compressToLimit(file: File, settings: CompressionSettings) {
    if (!validTargetKB(settings.targetKB)) throw new Error(copy.invalidLimit);
    const limit = Number(settings.targetKB) * 1024;
    let budget = limit;
    let entries: ExifTags | undefined;
    // 保留元数据时字节数可能增加。只按第一次实测开销再搜索一次，最终仍检查成品。
    for (let attempt = 0; attempt < 2 && budget > 0; attempt++) {
      const result = await encode({
        file, quality: 'medium', deepCompression: false, target: { bytes: budget, allowResize: settings.allowResize },
      });
      signal.throwIfAborted();
      if (result.kind === 'invalid') throw new Error(copy.imageLoadFailed);
      if (result.kind === 'animation') throw new Error(copy.animationLimit);
      if (result.kind === 'withinLimit') return { file, notice: copy.withinLimit };
      if (result.kind === 'oversize') {
        if (attempt) break;
        throw new Error(settings.allowResize ? copy.limitMissed : copy.limitNeedsResize);
      }
      if (result.kind !== 'encoded') throw new Error(copy.targetFailed);

      const options = { type: file.type, lastModified: file.lastModified };
      let output = new File([result.bytes], file.name, options);
      let warning: string | undefined;
      const reencoded = result.resized || file.type === 'image/jpeg' || file.type === 'image/webp';
      if (!settings.removeMetadata && reencoded) {
        const { readWritableMetadataEntriesAsync, writeMetadataEntriesAsync } = await import('../metadata/metadataWorkerClient');
        signal.throwIfAborted();
        entries ??= await readWritableMetadataEntriesAsync(file).catch(() => undefined);
        signal.throwIfAborted();
        if (!entries) throw new Error(copy.metadataFailed);
        const restored = await writeMetadataEntriesAsync(output, entries, 'compressed').catch(() => null);
        signal.throwIfAborted();
        if (!restored?.success || !restored.file) throw new Error(copy.metadataFailed);
        output = new File([restored.file], file.name, options);
        if (restored.failedTags.length) warning = copy.metadataPartial;
      }
      if (output.size <= limit) {
        const notice = result.resized ? copy.resized(result.resized.width, result.resized.height) : copy.targetMet;
        return { file: output, notice, warning };
      }
      budget = limit - (output.size - result.bytes.byteLength);
    }
    throw new Error(copy.metadataLimit);
  }

  async function compress(original: File, settings: CompressionSettings) {
    signal.throwIfAborted();
    const outputs = { type: original.type, lastModified: original.lastModified };
    let originalEncoding = original;
    if (settings.removeMetadata) {
      const { stripCompressionMetadataAsync } = await import('@/app/lib/metadata/metadataWorkerClient');
      signal.throwIfAborted();
      const result = await stripCompressionMetadataAsync(original);
      // 清理失败时禁止将带有隐私信息的原件作为回退结果提供下载。
      if (!result.success || !result.file) throw new Error(copy.metadataFailed);
      originalEncoding = new File([result.file], original.name, outputs);
      // 透明 WebP 清理后可能多出 VP8X 头。指定大小模式还会编码并校验最终字节数，
      // 中间文件变大不能当作清理失败；智能模式沿用原有回退保护。
      if (settings.mode !== 'target' && originalEncoding.size > original.size) throw new Error(copy.metadataFailed);
    }

    if (settings.mode === 'target') return compressToLimit(originalEncoding, settings);

    const result = await encode({
      file: originalEncoding, quality: settings.quality, deepCompression: settings.deepCompression,
    });
    if (result.kind === 'invalid') throw new Error(copy.imageLoadFailed);
    if (result.kind === 'animation') return { file: originalEncoding, notice: copy.animationPreserved };
    if (result.kind === 'fallback') return { file: originalEncoding, warning: copy.encoderFallback };
    if (result.kind !== 'encoded') throw new Error(copy.compressionFailed);

    let candidate = new File([result.bytes], original.name, outputs);
    let warning: string | undefined;
    // PNG/APNG 直接优化容器并保留元数据；只有像素重新编码的格式需要写回。
    const reencodedPixels = original.type === 'image/jpeg' || original.type === 'image/webp';
    if (!settings.removeMetadata && reencodedPixels && candidate.size < originalEncoding.size) {
      const {
        readWritableMetadataEntriesAsync,
        writeMetadataEntriesAsync,
      } = await import('@/app/lib/metadata/metadataWorkerClient');
      // 仅读取原图可写元数据一次，复用于基线与深度候选文件，避免重复执行 ExifTool 解析。
      const writableEntries = await readWritableMetadataEntriesAsync(original).catch(() => null);
      signal.throwIfAborted();
      if (!writableEntries) return { file: originalEncoding, warning: copy.metadataFallback };

      const metadata = await writeMetadataEntriesAsync(candidate, writableEntries, 'compressed').catch(() => null);
      signal.throwIfAborted();
      if (!metadata?.success || !metadata.file) return { file: originalEncoding, warning: copy.metadataFallback };
      candidate = new File([metadata.file], original.name, outputs);
      if (metadata.failedTags.length) warning = copy.metadataPartial;
      if (result.deepBytes) {
        // 同时比较元数据写回后的文件，深度候选不能丢失基线已保留的字段。
        const deep = new File([result.deepBytes], original.name, outputs);
        const restored = await writeMetadataEntriesAsync(deep, writableEntries, 'compressed').catch(() => null);
        const baselineFailures = new Set(metadata.failedTags.map(({ key }) => key));
        if (restored?.success && restored.file && restored.file.size < Math.min(candidate.size, originalEncoding.size) &&
            restored.failedTags.every(({ key }) => baselineFailures.has(key))) {
          return {
            file: new File([restored.file], original.name, outputs),
            warning: restored.failedTags.length ? copy.metadataPartial : undefined,
            notice: copy.deepApplied,
          };
        }
      }
    } else if (result.deepBytes && settings.removeMetadata) {
      return { file: new File([result.deepBytes], original.name, outputs), notice: copy.deepApplied };
    }

    // 以最终可下载文件作比较，避免重新编码增大体积或给已优化图片带来额外损失。
    return candidate.size < originalEncoding.size
      ? { file: candidate, warning }
      : { file: originalEncoding, notice: copy.keptEncoding };
  }

  return { compress, dispose };
}
