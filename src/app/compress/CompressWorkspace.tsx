'use client';

/* eslint-disable @next/next/no-img-element -- Local object URL previews cannot be optimized by next/image. */

import { useState, useCallback, useEffect, useRef } from 'react';
import { LocalUpload } from '@/components/ui/local-upload';
import { Alert, Input, Modal, Radio, Segmented, Tooltip } from 'antd';
import dynamic from 'next/dynamic';
import { ToolWorkspace } from '@/components/ToolWorkspace';
import { ObjectUrlImage } from '@/components/ObjectUrlImage';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Upload, FileImage, Download, FileArchive, CheckCircle, XCircle, PackageOpen, Plus, X, Square, Columns2 } from 'lucide-react';
import { cn, safeUUID } from '@/lib/utils';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { createImageCompressor, validTargetKB, type CompressionSettings } from '@/app/lib/compression/imageCompression';
import { useSessionField, type UploadedFileItem, type CompressedFile } from '@/app/lib/stores/toolSession';
import { downloadBlob, formatFileSize, zipFilesStore } from '@/app/lib/utils/fileHelpers';

const COMPRESS_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.apng': 'image/apng', '.webp': 'image/webp', '.gif': 'image/gif',
};
const COMPRESS_ACCEPT = Object.keys(COMPRESS_TYPES).join(',');
const ComparePreview = dynamic(() => import('./ComparePreview'));
const COMPRESS_MIME_TYPES = new Set(Object.values(COMPRESS_TYPES));

// 文件管理器有时只提供通用 MIME。按后缀补齐类型，Worker 仍需验证文件头并实际解码。
function normalizeImage(file: File) {
  if (COMPRESS_MIME_TYPES.has(file.type)) return file;
  if (file.type && file.type !== 'application/octet-stream' && file.type !== 'image/jpg') return null;
  const type = COMPRESS_TYPES[file.name.slice(file.name.lastIndexOf('.')).toLowerCase()];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : null;
}

// 文件上传组件
function FileUploadPanel({
  files,
  onDrop,
  onClear,
  onRemoveFile,
  isProcessing,
  locale,
}: {
  files: UploadedFileItem[];
  onDrop: (files: File[]) => void;
  onClear: () => void;
  onRemoveFile: (id: string) => void;
  isProcessing: boolean;
  locale: Locale;
}) {
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string>('');
  const labels = getCopy(locale).compress.fileUpload;

  useEffect(() => {
    return () => {
      if (previewImage) {
        URL.revokeObjectURL(previewImage);
      }
    };
  }, [previewImage]);

  const handlePreview = (file: File) => {
    const url = URL.createObjectURL(file);
    setPreviewImage(url);
    setPreviewName(file.name);
  };

  const closePreview = () => {
    setPreviewImage(null);
    setPreviewName('');
  };

  return (
    <div className="flex flex-col h-full space-y-4">
      {/* 上传区域 */}
      <Card className={`flex-shrink-0 ${files.length > 0 ? 'p-4' : 'p-6'}`}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Upload className="h-5 w-5" />
              <h2 className="text-lg font-semibold">{labels.title}</h2>
            </div>
            {files.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {labels.fileCount(files.length)}
                </span>
                <Button variant="ghost" size="sm" onClick={onClear} disabled={isProcessing}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>

          <LocalUpload accept={COMPRESS_ACCEPT} compact={files.length > 0} disabled={isProcessing} onFiles={onDrop}>
            <div className={files.length > 0 ? 'space-y-2' : 'space-y-4'}>
              <Upload className={`mx-auto text-muted-foreground ${files.length > 0 ? 'h-6 w-6' : 'h-12 w-12'}`} />
              <div className="space-y-2">
                <p className={`text-muted-foreground ${files.length > 0 ? 'text-xs' : 'text-sm'}`}>
                  {files.length > 0 ? labels.addMoreHint : labels.emptyHint}
                </p>
                {files.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    {labels.support}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-center">
                <Button variant="outline" size={files.length > 0 ? 'sm' : 'default'} disabled={isProcessing}>
                  <Plus className="h-4 w-4 mr-2" />
                  {files.length > 0 ? labels.addMore : labels.choose}
                </Button>
              </div>
            </div>
          </LocalUpload>
        </div>
      </Card>

      {/* 文件列表 */}
      {files.length > 0 && (
        <Card className="flex flex-col max-h-[60vh]">
          <div className="flex-shrink-0 p-4 border-b">
            <h3 className="text-sm font-medium flex items-center gap-2">
              <FileImage className="h-4 w-4" />
              {labels.pending} ({files.length})
            </h3>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-2">
              {files.map(({ id, file }) => (
                <div
                  key={id}
                  className="flex items-center gap-3 p-2 bg-muted/50 rounded text-sm group hover:bg-muted/70 transition-colors"
                >
                  <div
                    className="w-10 h-10 rounded overflow-hidden bg-muted flex-shrink-0 cursor-pointer"
                    onClick={() => handlePreview(file)}
                  >
                    <ObjectUrlImage
                      file={file}
                      alt={file.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div
                    className="flex-1 min-w-0 cursor-pointer"
                    onClick={() => handlePreview(file)}
                  >
                    <p className="font-medium truncate">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                    </p>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-shrink-0"
                    aria-label={`${getCopy(locale).workspace.removeFile}: ${file.name}`}
                    title={getCopy(locale).workspace.removeFile}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFile(id);
                    }}
                    disabled={isProcessing}
                  >
                    <X className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {previewImage && (
        <Modal open centered title={previewName} onCancel={closePreview} footer={null} destroyOnHidden
          width="min(1000px, calc(100vw - 32px))">
          <img src={previewImage} alt={previewName} className="mx-auto max-h-[70vh] max-w-full object-contain" />
        </Modal>
      )}
    </div>
  );
}

// 压缩控制面板组件
function CompressionControlPanel({
  settings,
  onSettingsChange,
  files,
  results,
  isProcessing,
  progress,
  onStartCompression,
  onStopCompression,
  onDownloadAll,
  isDownloading,
  locale,
}: {
  settings: CompressionSettings;
  onSettingsChange: (settings: CompressionSettings) => void;
  files: UploadedFileItem[];
  results: CompressedFile[];
  isProcessing: boolean;
  progress: number;
  onStartCompression: () => void;
  onStopCompression: () => void;
  onDownloadAll: () => void;
  isDownloading: boolean;
  locale: Locale;
}) {
  const completedResults = results.filter((r) => r.status === 'completed');
  const pending = files.length - results.length;
  const labels = getCopy(locale).compress.controls;
  const target = settings.mode === 'target';
  const invalid = target && !validTargetKB(settings.targetKB);
  const busy = isProcessing || isDownloading;
  const resultCopy = getCopy(locale).compress.results;

  return (
    <div className="tool-control-panel">
      <div className="tool-panel-heading"><h2>{labels.settings}</h2></div>
      <div className="tool-control-body space-y-5">
        <Card>
          <CardContent className="flex flex-col gap-4">
            <Segmented<CompressionSettings['mode']> block aria-label={labels.mode} disabled={busy} value={settings.mode}
              options={[{ value: 'smart', label: labels.smart }, { value: 'target', label: labels.target }]}
              onChange={(mode) => onSettingsChange({ ...settings, mode })} />
            {target ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="target-kb">{labels.limit}</Label>
                  {/* 保留输入原文；InputNumber 遇到越界值不会触发 onChange，可能误用上次的上限。 */}
                  <Input id="target-kb" inputMode="numeric" className="scroll-mb-44" aria-label={labels.limit}
                    aria-invalid={invalid} suffix="KB" status={invalid ? 'error' : undefined}
                    disabled={busy} value={settings.targetKB}
                    onChange={(event) => onSettingsChange({ ...settings, targetKB: event.target.value })} />
                  {invalid && <p role="alert" className="text-xs text-destructive">{getCopy(locale).compress.page.invalidLimit}</p>}
                  <Radio.Group block className="target-presets" optionType="button" aria-label={labels.presets}
                    disabled={busy} value={settings.targetKB}
                    onChange={(event) => onSettingsChange({ ...settings, targetKB: event.target.value })}
                    options={['100', '200', '500', '1024'].map(value => ({ value, label: value === '1024' ? '1 MB' : `${value} KB` }))} />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="allow-resize">{labels.resize}</Label>
                    <Switch id="allow-resize" checked={settings.allowResize} disabled={busy}
                      onCheckedChange={(allowResize) => onSettingsChange({ ...settings, allowResize })} />
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">{labels.resizePolicy}</p>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label className="text-sm">{labels.quality}</Label>
                <Segmented block className="quality-selector" aria-label={labels.quality} disabled={busy}
                  value={settings.quality} onChange={(quality) => onSettingsChange({ ...settings, quality })}
                  options={(['high', 'medium', 'low'] as const).map((quality) => ({ value: quality, label: labels[quality] }))} />
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="remove-metadata" className="text-sm">{labels.removeMetadata}</Label>
                <Switch
                  id="remove-metadata"
                  aria-describedby="compression-metadata-policy"
                  disabled={isProcessing || isDownloading}
                  checked={settings.removeMetadata}
                  onCheckedChange={(checked) =>
                    onSettingsChange({ ...settings, removeMetadata: checked })
                  }
                />
              </div>
            </div>

            <p id="compression-metadata-policy" className="text-xs leading-5 text-muted-foreground">
              {settings.removeMetadata ? labels.metadataPolicy : labels.metadataKeepPolicy}
            </p>
            {!target && <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="deep-compression" className="text-sm">{labels.deepCompression}</Label>
                <Switch id="deep-compression" aria-describedby="deep-compression-policy"
                  disabled={isProcessing || isDownloading} checked={settings.deepCompression}
                  onCheckedChange={(checked) => onSettingsChange({ ...settings, deepCompression: checked })} />
              </div>
              <p id="deep-compression-policy" className="text-xs leading-5 text-muted-foreground">
                {labels.deepCompressionPolicy}
              </p>
            </div>}
          </CardContent>
        </Card>
      </div>
      <div className="tool-action-bar space-y-2">
        {isProcessing ? (
          <Button className="w-full" variant="destructive" size="lg" onClick={onStopCompression}>
            <Square className="w-4 h-4 mr-2" />
            {labels.stop} ({Math.round(progress)}%)
          </Button>
        ) : (
          <Button
            className="w-full"
            variant={completedResults.length > 0 && !pending ? 'outline' : 'default'}
            size="lg"
            onClick={onStartCompression}
            disabled={files.length === 0 || isDownloading || invalid}
          >
            <PackageOpen className="w-4 h-4 mr-2" />
            {results.length && pending ? labels.resume(pending) : labels.start(files.length)}
          </Button>
        )}

        {isProcessing && (
          <div className="mt-4 space-y-2">
            <Progress value={progress} className="h-2" />
          </div>
        )}
        {completedResults.length > 0 && !isProcessing && (
          <Button className="w-full" variant={pending ? 'outline' : 'default'} onClick={onDownloadAll} disabled={isDownloading}>
            <Download className="size-4" />{isDownloading ? resultCopy.packaging
              : completedResults.length === files.length ? resultCopy.downloadAll
              : target && !pending ? resultCopy.downloadReady : resultCopy.downloadPartial(completedResults.length, files.length)}
          </Button>
        )}
        <small>{getCopy(locale).workspace.originalSafe}</small>
      </div>
    </div>
  );
}

// 处理结果预览组件
function ResultsPreviewPanel({
  results,
  onDownloadFile,
  onDrop,
  isProcessing,
  locale,
}: {
  results: CompressedFile[];
  onDownloadFile: (result: CompressedFile) => void;
  onDrop: (files: File[]) => void;
  isProcessing: boolean;
  locale: Locale;
}) {
  const [compareId, setCompareId] = useState<string | null>(null);
  const compared = results.find(result => result.id === compareId);
  const completedResults = results.filter((r) => r.status === 'completed');
  const labels = getCopy(locale).compress.results;
  const originalTotal = completedResults.reduce((sum, result) => sum + result.originalSize, 0);
  const compressedTotal = completedResults.reduce((sum, result) => sum + result.compressedSize, 0);

  if (results.length === 0) {
    return (
      <LocalUpload accept={COMPRESS_ACCEPT} empty inputId={null} disabled={isProcessing} onFiles={onDrop}>
        <div className="tool-empty">
          <div className="text-center p-8">
            <FileArchive className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-lg font-medium mb-2">{labels.waiting}</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              {labels.waitingDescription}
            </p>
            <Button className="mt-5" disabled={isProcessing}>
              <Plus className="size-4" />{getCopy(locale).compress.fileUpload.choose}
            </Button>
          </div>
        </div>
      </LocalUpload>
    );
  }

  return (
    <LocalUpload accept={COMPRESS_ACCEPT} preview inputId={null} disabled={isProcessing} onFiles={onDrop}>
      <div className="tool-preview-shell bg-background">
        <div className="tool-result-stats">
          <div><span>{labels.original}</span><strong>{formatFileSize(originalTotal)}</strong></div>
          <div><span>{labels.compressed}</span><strong>{formatFileSize(compressedTotal)}</strong></div>
          <div>
            <span>{getCopy(locale).compress.controls.ratio}</span>
            <strong className={originalTotal >= compressedTotal ? 'text-primary' : 'text-amber-700'}>
              {originalTotal ? ((1 - compressedTotal / originalTotal) * 100).toFixed(1) : '0'}%
            </strong>
          </div>
        </div>
        <div className="flex-shrink-0 p-4 border-b bg-background">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">
              {labels.results} ({completedResults.length}/{results.length})
            </h3>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="space-y-2">
            {results.map((result) => (
              <div key={result.id} className="tool-result-row text-sm group">
                <div
                  className={cn('w-12 h-12 rounded overflow-hidden bg-muted flex-shrink-0 relative', result.compressedFile && 'cursor-pointer')}
                  onClick={() => result.compressedFile && setCompareId(result.id)}
                >
                  <ObjectUrlImage
                    file={result.compressedFile || result.originalFile}
                    alt={result.originalFile.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-0 right-0 p-0.5 bg-background rounded-tl">
                    {result.status === 'completed' && (
                      <CheckCircle className="w-3 h-3 text-primary" />
                    )}
                    {result.status === 'error' && (
                      <XCircle className="w-3 h-3 text-red-500" />
                    )}
                    {result.status === 'processing' && (
                      <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    )}
                  </div>
                </div>

                <div className={cn("flex-1 min-w-0", result.compressedFile && "cursor-pointer")} onClick={() => result.compressedFile && setCompareId(result.id)}>
                  <p className="font-medium truncate">{result.originalFile.name}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {formatFileSize(result.originalSize)}
                      {result.status === 'completed' && (
                        <> → {formatFileSize(result.compressedSize)}</>
                      )}
                    </span>
                    {result.status === 'completed' && (
                      <Badge variant="secondary" className={cn('text-xs', result.compressionRatio >= 0
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-amber-500/20 text-amber-800 dark:text-amber-300')}>
                        {(-result.compressionRatio * 100).toFixed(1)}%
                      </Badge>
                    )}
                  </div>
                  {result.error && (
                    <p className="text-xs text-red-600 mt-1">{result.error}</p>
                  )}
                  {result.warning && (
                    <p className="text-xs text-amber-700 mt-1" role="status">{result.warning}</p>
                  )}
                  {result.notice && <p className="text-xs text-muted-foreground mt-1">{result.notice}</p>}
                </div>

                {result.status === 'completed' && result.compressedFile && (
                  <div className="flex shrink-0 items-center gap-1">
                    <Tooltip title={labels.compare}>
                      <Button size="icon" variant="ghost" aria-label={`${labels.compare}: ${result.originalFile.name}`}
                        onClick={() => setCompareId(result.id)}>
                        <Columns2 className="size-4" />
                      </Button>
                    </Tooltip>
                    <Button size="icon" variant="ghost" title={labels.download}
                      aria-label={`${getCopy(locale).watermarkCanvas.exportTitle}: ${result.originalFile.name}`}
                      onClick={() => onDownloadFile(result)}>
                      <Download className="size-4" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {compared?.compressedFile && (
          <ComparePreview original={compared.originalFile} output={compared.compressedFile} locale={locale}
            onClose={() => setCompareId(null)} onDownload={() => onDownloadFile(compared)} />
        )}
      </div>
    </LocalUpload>
  );
}

export function CompressWorkspace({ locale }: { locale: Locale }) {
  const pageCopy = getCopy(locale).compress.page;
  const [skipped, setSkipped] = useState(0);
  const [files, setFiles] = useSessionField('compressionFiles');
  const [results, setResults] = useSessionField('compressionResults');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [settings, setSettings] = useSessionField('compressionSettings');

  const mountedRef = useRef(true);
  const compressorRef = useRef<ReturnType<typeof createImageCompressor> | null>(null);

  // 页面离开时立即中止压缩并销毁编码 Worker，避免后台空转浪费资源
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      compressorRef.current?.dispose();
      compressorRef.current = null;
    };
  }, []);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const imageItems = acceptedFiles
      .map(normalizeImage)
      .filter((file): file is File => !!file)
      .map((file) => ({ id: safeUUID(), file }));
    setSkipped(acceptedFiles.length - imageItems.length);
    if (imageItems.length > 0) {
      setFiles((prev) => [...prev, ...imageItems]);
    }
  }, [setFiles]);

  const compressFile = async (
    { id, file }: UploadedFileItem,
    compressor: ReturnType<typeof createImageCompressor>
  ): Promise<CompressedFile> => {
    const baseResult = {
      id,
      originalFile: file,
      originalSize: file.size,
    };

    try {
      const finalized = await compressor.compress(file, settings);
      return {
        ...baseResult,
        compressedFile: finalized.file,
        compressedSize: finalized.file.size,
        compressionRatio: 1 - finalized.file.size / file.size,
        status: 'completed',
        warning: finalized.warning,
        notice: finalized.notice,
      };
    } catch (error) {
      return {
        ...baseResult,
        compressedFile: null,
        compressedSize: 0,
        compressionRatio: 0,
        status: 'error',
        error: error instanceof Error ? error.message : pageCopy.compressionFailed,
      };
    }
  };

  const stopCompression = useCallback(() => {
    compressorRef.current?.dispose();
    compressorRef.current = null;
    setIsProcessing(false);
  }, []);

  const startCompression = async () => {
    if (files.length === 0 || compressorRef.current || isDownloading) return;

    setIsProcessing(true);
    // 结果按队列顺序追加。停止后继续或新加文件时复用已完成的前缀，设置改变会清空前缀。
    const finished = results.length < files.length ? results : [];
    setProgress(finished.length / files.length * 100);
    setResults(finished);

    const compressor = createImageCompressor(locale);
    compressorRef.current = compressor;
    try {
      const newResults = [...finished];
      // 用本批实例识别结果，避免停止后立即重启时旧任务回写新一批的进度和文件。
      for (let index = finished.length; index < files.length; index++) {
        const item = files[index];
        if (compressorRef.current !== compressor) break;
        const result = await compressFile(item, compressor);
        if (compressorRef.current !== compressor) break;
        newResults.push(result);
        setResults([...newResults]);
        setProgress(((index + 1) / files.length) * 100);
      }
    } finally {
      if (compressorRef.current === compressor) {
        compressor.dispose();
        compressorRef.current = null;
        if (mountedRef.current) setIsProcessing(false);
      }
    }
  };

  const downloadFile = (result: CompressedFile) => {
    if (!result.compressedFile) return;
    downloadBlob(result.compressedFile, result.compressedFile.name);
  };

  const downloadAllFiles = async () => {
    const completedFiles = results.filter((r): r is CompressedFile & { compressedFile: File } => (
      r.status === 'completed' && Boolean(r.compressedFile)
    ));

    if (completedFiles.length === 0) return;

    if (completedFiles.length === 1) {
      downloadFile(completedFiles[0]);
      return;
    }

    setIsDownloading(true);

    try {
      const zipFiles: Record<string, Blob> = {};
      for (const [index, result] of completedFiles.entries()) {
        zipFiles[`${String(index + 1).padStart(2, '0')}_${result.compressedFile.name}`] = result.compressedFile;
      }

      const zipBlob = await zipFilesStore(zipFiles);
      if (mountedRef.current) downloadBlob(zipBlob, `compressed_images_${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (error) {
      console.error('批量下载失败:', error);
      for (let i = 0; mountedRef.current && i < completedFiles.length; i++) {
        downloadFile(completedFiles[i]);
        if (i < completedFiles.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    } finally {
      if (mountedRef.current) {
        setIsDownloading(false);
      }
    }
  };

  const clearFiles = () => {
    setSkipped(0);
    setFiles([]);
    setResults([]);
    setProgress(0);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((item) => item.id !== id));
    setResults((prev) => prev.filter((result) => result.id !== id));
  };

  // 设置变化时原结果的画质与隐私策略不再匹配，禁止继续下载。
  const changeSettings = (next: CompressionSettings) => {
    setSettings(next);
    setResults([]);
    setProgress(0);
  };

  return (
    <ToolWorkspace
      title={getCopy(locale).workspace.compressTitle}
      fileCount={files.length}
      locale={locale}
      busy={isProcessing || isDownloading}
      status={skipped > 0 && <Alert type="warning" showIcon title={pageCopy.skipped(skipped)} />}
      panels={[
        {
          id: 'upload',
          label: pageCopy.uploadTab,
          content: (
            <FileUploadPanel
              files={files}
              onDrop={onDrop}
              onClear={clearFiles}
              onRemoveFile={removeFile}
              isProcessing={isProcessing || isDownloading}
              locale={locale}
            />
          ),
        },
        {
          id: 'preview',
          label: pageCopy.resultsTab,
          content: (
            <ResultsPreviewPanel
              results={results}
              onDownloadFile={downloadFile}
              onDrop={onDrop}
              isProcessing={isProcessing || isDownloading}
              locale={locale}
            />
          ),
        },
        {
          id: 'controls',
          label: pageCopy.controlsTab,
          content: (
            <CompressionControlPanel
              settings={settings}
              onSettingsChange={changeSettings}
              files={files}
              results={results}
              isProcessing={isProcessing}
              progress={progress}
              onStartCompression={startCompression}
              onStopCompression={stopCompression}
              onDownloadAll={downloadAllFiles}
              isDownloading={isDownloading}
              locale={locale}
            />
          ),
        },
      ]}
    />
  );
}
