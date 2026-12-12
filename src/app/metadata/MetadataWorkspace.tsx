'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Select, Checkbox, Table, Input as AntInput } from 'antd';
import { Disclosure } from '@/components/ui/disclosure';
import { LocalUpload } from '@/components/ui/local-upload';
import { ObjectUrlImage } from '@/components/ObjectUrlImage';
import {
  CheckCircle2,
  Download,
  Eraser,
  FileImage,
  Loader2,
  MapPinOff,
  PackageOpen,
  PencilLine,
  Plus,
  Search,
  Tags,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolWorkspace } from '@/components/ToolWorkspace';
import { useSessionField } from '@/app/lib/stores/toolSession';
import { cn, safeUUID } from '@/lib/utils';
import { downloadBlob, zipFilesStore } from '@/app/lib/utils/fileHelpers';
import { getCopy, type Locale } from '@/app/lib/i18n';
import {
  buildCommonMetadataEntries,
  buildDraftFromTags,
  downloadModifiedFile,
  EMPTY_METADATA_DRAFT,
  formatFileSize,
  getSupportedMetadataFormats,
  isSupportedMetadataFile,
  hasInvalidGpsDraft,
  hasRemainingMetadata,
} from '@/app/lib/metadata/exifToolEngine';
import {
  clearGpsAsync,
  clearMetadataAsync,
  clearSelectedMetadataAsync,
  readMetadataAsync,
  writeMetadataEntriesAsync,
} from '@/app/lib/metadata/metadataWorkerClient';
import type { MetadataEditDraft, MetadataFileState, MetadataTag } from '@/app/types/metadata';

const GROUP_OPTIONS = ['all', 'File', 'EXIF', 'XMP', 'IPTC', 'ICC', 'PNG', 'WebP', 'Composite', 'System'];

type MetadataCopy = ReturnType<typeof getCopy>['metadata'];
type OperationMode = 'clearAll' | 'clearGps' | 'clearSelected' | 'apply' | 'batchAll' | 'batchGps' | null;

function createFileState(file: File): MetadataFileState {
  return {
    id: safeUUID(),
    originalFile: file,
    currentFile: file,
    tags: [],
    draft: { ...EMPTY_METADATA_DRAFT },
    baseDraft: { ...EMPTY_METADATA_DRAFT },
    selectedTagKeys: [],
    status: 'reading',
    modified: false,
  };
}

const draftFields = Object.keys(EMPTY_METADATA_DRAFT) as (keyof MetadataEditDraft)[];

function dirtyFields(file: MetadataFileState) {
  return draftFields.filter(key => file.draft[key] !== file.baseDraft[key]);
}

function hasDraft(file: MetadataFileState) {
  return dirtyFields(file).length > 0 || file.tags.some(tag => tag.changed);
}

// 普通表单提交的是无分组的别名，表格提交的是完整键名。数字写入后缀 # 不属于回读键。
function writeErrors(file: MetadataFileState, failures: MetadataWriteResultTags) {
  const byKey = new Map(failures.map(({ key, error }) => [key.replace(/#$/, ''), error]));
  const failedFields = failures.length ? dirtyFields(file).filter(field => {
    const oneField = { ...file.baseDraft, [field]: file.draft[field] };
    return Object.keys(buildCommonMetadataEntries(oneField, file.baseDraft)).some(key => byKey.has(key.replace(/#$/, '')));
  }) : [];
  return {
    failedFields,
    errorFor: (tag: MetadataTag) => byKey.get(tag.key) ?? byKey.get(tag.name),
  };
}

function failedMessage(message: string, failures: MetadataWriteResultTags) {
  const keys = failures.map(item => item.key.replace(/#$/, ''));
  return keys.length ? message + ': ' + keys.join(', ') : message;
}

export function MetadataWorkspace({ locale }: { locale: Locale }) {
  const copy = getCopy(locale).metadata;
  const [files, setFiles] = useSessionField('metadataFiles');
  const [activeId, setActiveId] = useSessionField('metadataActive');
  const [selectedFileIds, setSelectedFileIds] = useSessionField('metadataSelected');
  const [operationMode, setOperationMode] = useState<OperationMode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeFile = useMemo(
    () => files.find((fileState) => fileState.id === activeId) ?? null,
    [activeId, files]
  );

  const selectedFiles = useMemo(
    () => files.filter((fileState) => selectedFileIds.includes(fileState.id)),
    [files, selectedFileIds]
  );

  const updateFileState = useCallback((id: string, updater: (fileState: MetadataFileState) => MetadataFileState) => {
    setFiles((currentFiles) => currentFiles.map((fileState) => (
      fileState.id === id ? updater(fileState) : fileState
    )));
  }, [setFiles]);

  // 先回读再提交新文件，读回失败或仍有目标字段时保留上一个文件供重试，禁止导出。
  const readAndStoreMetadata = useCallback(async (
    id: string, file: File, modified = false, failedTags: MetadataWriteResultTags = [],
    removal?: 'all' | 'gps' | 'selected', keys?: string[],
  ) => {
    updateFileState(id, (fileState) => ({
      ...fileState,
      status: 'reading',
      error: undefined,
    }));

    try {
      const tags = await readMetadataAsync(file);
      // 切换工具后也要把已启动的读取提交到会话，防止文件永久停留在读取状态。
      if (removal && hasRemainingMetadata(tags, removal, keys)) throw new Error(copy.messages.verifyFailed);
      const baseDraft = buildDraftFromTags(tags);
      updateFileState(id, previous => {
        const draft = { ...baseDraft };
        const pending = new Map<string, MetadataTag>();
        // 清 GPS 后以回读内容为新基线，叠加无关的未提交改动，不把已清除的值写回。
        if (removal === 'gps') {
          for (const key of dirtyFields(previous)) draft[key] = previous.draft[key];
          for (const tag of previous.tags) if (tag.changed) pending.set(tag.key, tag);
        }
        const { errorFor, failedFields } = writeErrors(previous, failedTags);
        const nextTags = tags.map(tag => {
          const edit = pending.get(tag.key);
          return edit ? { ...tag, displayValue: edit.displayValue, changed: true } : { ...tag, error: errorFor(tag) };
        });
        return {
          ...previous, currentFile: file, tags: nextTags, draft, baseDraft, failedFields,
          selectedTagKeys: previous.selectedTagKeys.filter(key => nextTags.some(tag => tag.key === key)),
          status: 'ready',
          modified: previous.modified || modified,
          error: failedTags.length ? failedMessage(copy.messages.partialWrite, failedTags) : undefined,
        };
      });
      return true;
    } catch {
      updateFileState(id, (fileState) => ({
        ...fileState,
        status: 'error',
        error: removal ? copy.messages.verifyFailed : copy.messages.readFailed,
      }));
      return false;
    }
  }, [copy.messages, updateFileState]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const supportedFiles = acceptedFiles.filter(isSupportedMetadataFile);
    const unsupportedCount = acceptedFiles.length - supportedFiles.length;

    setNotice(null);
    setError(unsupportedCount > 0 ? copy.messages.unsupported(unsupportedCount, getSupportedMetadataFormats()) : null);

    if (supportedFiles.length === 0) return;

    const nextFileStates = supportedFiles.map(createFileState);
    setFiles((currentFiles) => [...currentFiles, ...nextFileStates]);
    setSelectedFileIds((currentIds) => [...currentIds, ...nextFileStates.map((fileState) => fileState.id)]);
    setActiveId((currentActiveId) => currentActiveId ?? nextFileStates[0].id);

    for (const fileState of nextFileStates) {
      void readAndStoreMetadata(fileState.id, fileState.currentFile);
    }
  }, [copy.messages, readAndStoreMetadata, setActiveId, setFiles, setSelectedFileIds]);

  const clearFiles = () => {
    setFiles([]);
    setSelectedFileIds([]);
    setActiveId(null);
    setNotice(null);
    setError(null);
  };

  const removeFile = (id: string) => {
    // 删除当前文件时同步选中剩余的第一张，避免先显示空白面板再切换。
    if (id === activeId) setActiveId(files.find((item) => item.id !== id)?.id ?? null);
    setFiles((currentFiles) => currentFiles.filter((fileState) => fileState.id !== id));
    setSelectedFileIds((currentIds) => currentIds.filter((fileId) => fileId !== id));
  };

  const updateDraft = (field: keyof MetadataEditDraft, value: string) => {
    if (!activeFile) return;
    updateFileState(activeFile.id, (fileState) => ({
      ...fileState,
      failedFields: fileState.failedFields?.filter(key => key !== field),
      draft: {
        ...fileState.draft,
        [field]: value,
      },
    }));
  };

  const updateTagValue = (tagKey: string, value: string) => {
    if (!activeFile) return;
    updateFileState(activeFile.id, (fileState) => ({
      ...fileState,
      tags: fileState.tags.map((tag) => (
        tag.key === tagKey
          ? { ...tag, displayValue: value, changed: value !== displayMetadataValue(tag.value), error: undefined }
          : tag
      )),
    }));
  };

  const toggleTagSelection = (tagKey: string) => {
    if (!activeFile) return;
    updateFileState(activeFile.id, (fileState) => {
      const isSelected = fileState.selectedTagKeys.includes(tagKey);
      return {
        ...fileState,
        selectedTagKeys: isSelected
          ? fileState.selectedTagKeys.filter((key) => key !== tagKey)
          : [...fileState.selectedTagKeys, tagKey],
      };
    });
  };

  const toggleFileSelection = (id: string) => {
    setSelectedFileIds((currentIds) => (
      currentIds.includes(id)
        ? currentIds.filter((fileId) => fileId !== id)
        : [...currentIds, id]
    ));
  };

  const applyEdits = async () => {
    if (!activeFile) return;
    if (hasInvalidGpsDraft(activeFile.draft)) {
      setError(copy.messages.invalidGps);
      return;
    }

    setOperationMode('apply');
    setNotice(null);
    setError(null);

    const commonEntries = buildCommonMetadataEntries(activeFile.draft, activeFile.baseDraft);
    const advancedEntries = Object.fromEntries(
      activeFile.tags
        .filter((tag) => tag.editable && tag.changed)
        .map(tag => {
          // 高级表格兼容方向的数字码与原始描述；保留 IFD0 等分组限制。
          const numeric = tag.name === 'Orientation' && /^[1-8]$/.test(tag.displayValue.trim());
          return numeric ? [tag.key + '#', Number(tag.displayValue)] : [tag.key, parseEditedTagValue(tag)];
        })
    );
    const entries = {
      ...commonEntries,
      ...advancedEntries,
    };

    if (Object.keys(entries).length === 0) {
      setNotice(copy.messages.noChanges);
      setOperationMode(null);
      return;
    }

    updateFileState(activeFile.id, (fileState) => ({ ...fileState, status: 'writing', error: undefined }));
    const result = await writeMetadataEntriesAsync(activeFile.currentFile, entries).catch(() => null);

    if (result?.success && result.file) {
      if (await readAndStoreMetadata(activeFile.id, result.file, true, result.failedTags)) {
        if (result.failedTags.length) setError(failedMessage(copy.messages.partialWrite, result.failedTags));
        else setNotice(copy.messages.writeSuccess);
      } else setError(copy.messages.readFailed);
    } else {
      const failures = result?.failedTags ?? [];
      const message = failedMessage(copy.messages.writeFailed, failures);
      markFailedTags(activeFile.id, failures, message);
      setError(message);
    }

    setOperationMode(null);
  };

  const runSingleClear = async (mode: 'all' | 'gps' | 'selected') => {
    if (!activeFile) return;

    const editingGps = dirtyFields(activeFile).some(key => key.startsWith('gps')) ||
      activeFile.tags.some(tag => tag.changed && (/^GPS/i.test(tag.name) || tag.key.startsWith('GPS:')));
    if (mode === 'gps' ? editingGps : hasDraft(activeFile)) {
      setNotice(null);
      setError(copy.messages.pendingEdits(activeFile.currentFile.name));
      return;
    }

    setOperationMode(mode === 'all' ? 'clearAll' : mode === 'gps' ? 'clearGps' : 'clearSelected');
    setNotice(null);
    setError(null);
    updateFileState(activeFile.id, (fileState) => ({ ...fileState, status: 'writing', error: undefined }));

    const result = await (mode === 'all'
      ? clearMetadataAsync(activeFile.currentFile)
      : mode === 'gps'
        ? clearGpsAsync(activeFile.currentFile)
        : clearSelectedMetadataAsync(activeFile.currentFile, activeFile.selectedTagKeys)).catch(() => null);

    if (result?.success && result.file && !result.failedTags.length &&
        await readAndStoreMetadata(activeFile.id, result.file, true, [], mode, activeFile.selectedTagKeys)) {
      setNotice(
        mode === 'all'
          ? copy.messages.clearAllSuccess
          : mode === 'gps'
            ? (hasDraft(activeFile) ? copy.messages.gpsWithDraft : copy.messages.clearGpsSuccess)
            : copy.messages.clearSelectedSuccess
      );
    } else {
      updateFileState(activeFile.id, (state) => ({ ...state, status: 'error', error: copy.messages.verifyFailed }));
      setError(copy.messages.verifyFailed);
    }

    setOperationMode(null);
  };

  const runBatchClear = async (mode: 'all' | 'gps') => {
    if (!selectedFiles.length || selectedFiles.some(file => file.status === 'reading' || file.status === 'writing')) return;
    // 批量清除会立即打包，不能悄悄省略任何勾选文件的草稿。
    const unsaved = selectedFiles.find(hasDraft);
    if (unsaved) {
      setActiveId(unsaved.id);
      setNotice(null);
      setError(copy.messages.pendingEdits(unsaved.currentFile.name));
      return;
    }

    setOperationMode(mode === 'all' ? 'batchAll' : 'batchGps');
    setNotice(null);
    setError(null);

    // 离开时只完成在途文件的回读，不继续排队或在其他工具触发下载。
    const completedFiles: File[] = [];
    const failedNames: string[] = [];

    for (const fileState of selectedFiles) {
      if (!mountedRef.current) break;
      updateFileState(fileState.id, (currentFileState) => ({ ...currentFileState, status: 'writing', error: undefined }));
      const result = await (mode === 'all'
        ? clearMetadataAsync(fileState.currentFile)
        : clearGpsAsync(fileState.currentFile)).catch(() => null);

      if (result?.success && result.file && !result.failedTags.length &&
          await readAndStoreMetadata(fileState.id, result.file, true, [], mode)) {
        completedFiles.push(result.file);
      } else {
        failedNames.push(fileState.currentFile.name);
        updateFileState(fileState.id, (currentFileState) => ({
          ...currentFileState,
          status: 'error',
          error: copy.messages.verifyFailed,
        }));
      }
    }

    if (!mountedRef.current) return;
    if (completedFiles.length > 0) {
      try {
        await downloadZip(completedFiles, mode === 'all' ? 'metadata_cleaned' : 'metadata_gps_removed');
        setNotice(copy.messages.batchSuccess(completedFiles.length));
      } catch {
        setError(copy.messages.downloadFailed);
      }
    }

    if (failedNames.length > 0) {
      setError(copy.messages.batchFailed(failedNames.length));
    }

    setOperationMode(null);
  };

  const downloadActiveFile = () => {
    if (!activeFile?.modified || activeFile.status !== 'ready' || hasChangedFields) return;
    downloadModifiedFile(activeFile.currentFile);
  };

  const markFailedTags = (id: string, failedTags: MetadataWriteResultTags, fallbackError: string) => {
    updateFileState(id, file => {
      const { errorFor, failedFields } = writeErrors(file, failedTags);
      return {
        ...file, status: 'ready', failedFields, error: fallbackError,
        tags: file.tags.map(tag => ({ ...tag, error: errorFor(tag) })),
      };
    });
  };

  const discardDraft = () => {
    if (!activeFile) return;
    updateFileState(activeFile.id, file => ({
      ...file, draft: file.baseDraft, failedFields: [], error: undefined,
      tags: file.tags.map(tag => ({ ...tag, displayValue: displayMetadataValue(tag.value), changed: false, error: undefined })),
    }));
    setError(null);
    setNotice(null);
  };

  const hasChangedFields = !!activeFile && hasDraft(activeFile);
  const isBusy = operationMode !== null || files.some((fileState) => (
    fileState.status === 'reading' || fileState.status === 'writing'
  ));

  return (
    <ToolWorkspace title={getCopy(locale).workspace.metadataTitle} fileCount={files.length} locale={locale} busy={isBusy} status={<>
        <StatusMessage notice={notice} error={error} copy={copy} />
        {files.some((file) => file.status === 'reading') && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />{copy.messages.reading}
          </p>
        )}
      </>} panels={[
        {
          id: 'upload', label: copy.page.uploadTab,
          content: <UploadPanel copy={copy} files={files} activeId={activeId}
            selectedFileIds={selectedFileIds} isBusy={isBusy} onDrop={onDrop}
            onClear={clearFiles} onRemoveFile={removeFile} onSelectFile={setActiveId}
            onToggleFileSelection={toggleFileSelection} />,
        },
        {
          id: 'view', label: copy.page.viewTab,
          content: <MetadataViewerPanel copy={copy} fileState={activeFile}
            onDrop={onDrop} isBusy={isBusy}
            onTagChange={updateTagValue} onToggleTagSelection={toggleTagSelection} />,
        },
        {
          id: 'edit', label: copy.page.editTab,
          content: <EditPanel copy={copy} locale={locale} fileState={activeFile}
            selectedFileCount={selectedFiles.length} operationMode={operationMode} busy={isBusy} onDiscard={discardDraft}
            hasChangedFields={hasChangedFields} onDraftChange={updateDraft} onApplyEdits={applyEdits}
            onClearAll={() => void runSingleClear('all')} onClearGps={() => void runSingleClear('gps')}
            onClearSelected={() => void runSingleClear('selected')}
            onBatchClearAll={() => void runBatchClear('all')} onBatchClearGps={() => void runBatchClear('gps')}
            onDownload={downloadActiveFile} />,
        },
      ]} />
  );
}

type MetadataWriteResultTags = Array<{ key: string; error: string }>;

function StatusMessage({ notice, error, copy }: { notice: string | null; error: string | null; copy: MetadataCopy }) {
  if (!notice && !error) return null;

  return (
    <div className="space-y-2">
      {notice && (
        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>{copy.messages.noticeTitle}</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <X className="h-4 w-4" />
          <AlertTitle>{copy.messages.errorTitle}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function UploadPanel({
  copy,
  files,
  activeId,
  selectedFileIds,
  isBusy,
  onDrop,
  onClear,
  onRemoveFile,
  onSelectFile,
  onToggleFileSelection,
}: {
  copy: MetadataCopy;
  files: MetadataFileState[];
  activeId: string | null;
  selectedFileIds: string[];
  isBusy: boolean;
  onDrop: (files: File[]) => void;
  onClear: () => void;
  onRemoveFile: (id: string) => void;
  onSelectFile: (id: string) => void;
  onToggleFileSelection: (id: string) => void;
}) {
  return (
    <div className="flex flex-col h-full space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="w-4 h-4" />
              {copy.upload.title}
            </CardTitle>
            {files.length > 0 && (
              <Button variant="ghost" size="icon" onClick={onClear} disabled={isBusy} title={copy.upload.removeFile} aria-label={copy.upload.removeFile}>
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <LocalUpload accept=".jpg,.jpeg,.png,.webp" compact={files.length > 0} disabled={isBusy} onFiles={onDrop}>

            <div className="space-y-3">
              <Upload className={cn('mx-auto text-muted-foreground', files.length > 0 ? 'w-7 h-7' : 'w-12 h-12')} />
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">
                  {(files.length > 0
                      ? copy.upload.addMoreHint
                      : copy.upload.emptyHint)}
                </p>
                {files.length === 0 && (
                  <p className="text-xs text-muted-foreground">{copy.upload.support}</p>
                )}
              </div>
              <Button variant="outline" disabled={isBusy}>
                <Plus className="w-4 h-4" />
                {files.length > 0 ? copy.upload.addMore : copy.upload.choose}
              </Button>
            </div>
          </LocalUpload>
        </CardContent>
      </Card>

      {files.length > 0 && (
        <Card className="flex flex-col max-h-[68vh]">
          <div className="flex-shrink-0 py-3 border-b">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium flex items-center gap-2">
                <FileImage className="w-4 h-4" />
                {copy.upload.files} ({files.length})
              </h3>
              <Badge variant="secondary">{copy.upload.selected(selectedFileIds.length)}</Badge>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto py-2">
            <div className="space-y-2">
              {files.map((fileState) => (
                <div
                  key={fileState.id}
                  className={cn(
                    'w-full text-left flex items-center gap-2 p-2 rounded border transition-colors',
                    activeId === fileState.id ? 'bg-primary/10 border-primary/40' : 'bg-muted/30 hover:bg-muted/50'
                  )}
                >
                  <Checkbox

                    checked={selectedFileIds.includes(fileState.id)}
                    onChange={() => onToggleFileSelection(fileState.id)}
                    onClick={(event) => event.stopPropagation()}
                    className="h-4 w-4 shrink-0"
                    aria-label={copy.upload.selectFile}
                  />
                  <button type="button" className="min-w-0 flex-1 flex items-center gap-3 text-left"
                    onClick={() => onSelectFile(fileState.id)} aria-pressed={activeId === fileState.id}>
                  <span className="w-11 h-11 rounded bg-muted overflow-hidden shrink-0">
                    <ObjectUrlImage
                      file={fileState.currentFile}
                      alt={fileState.currentFile.name}
                      className="w-full h-full object-cover"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <p className="text-xs font-medium break-all">{fileState.currentFile.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(fileState.currentFile.size)}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <FileStatusBadge copy={copy} fileState={fileState} />
                      {fileState.modified && <Badge variant="outline">{copy.upload.modified}</Badge>}
                    </div>
                    {fileState.error && (
                      <p className="mt-1 text-xs text-destructive line-clamp-2">{fileState.error}</p>
                    )}
                  </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRemoveFile(fileState.id);
                    }}
                    disabled={isBusy}
                    aria-label={`${copy.upload.removeFile}: ${fileState.currentFile.name}`}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function FileStatusBadge({ copy, fileState }: { copy: MetadataCopy; fileState: MetadataFileState }) {
  if (fileState.status === 'reading') {
    return (
      <Badge variant="secondary">
        <Loader2 className="w-3 h-3 animate-spin" />
        {copy.upload.reading}
      </Badge>
    );
  }

  if (fileState.status === 'writing') {
    return (
      <Badge variant="secondary">
        <Loader2 className="w-3 h-3 animate-spin" />
        {copy.upload.writing}
      </Badge>
    );
  }

  if (fileState.status === 'error') {
    return <Badge variant="destructive">{copy.upload.failed}</Badge>;
  }

  return <Badge variant="secondary">{copy.upload.ready(fileState.tags.length)}</Badge>;
}

function MetadataViewerPanel({
  copy,
  fileState,
  onDrop,
  isBusy,
  onTagChange,
  onToggleTagSelection,
}: {
  copy: MetadataCopy;
  fileState: MetadataFileState | null;
  onDrop: (files: File[]) => void;
  isBusy: boolean;
  onTagChange: (tagKey: string, value: string) => void;
  onToggleTagSelection: (tagKey: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');

  const visibleTags = useMemo(() => {
    if (!fileState) return [];

    const normalizedSearch = search.trim().toLowerCase();
    return fileState.tags.filter((tag) => {
      const matchesGroup = group === 'all' || tag.group === group;
      const matchesSearch = !normalizedSearch ||
        tag.name.toLowerCase().includes(normalizedSearch) ||
        tag.key.toLowerCase().includes(normalizedSearch) ||
        tag.displayValue.toLowerCase().includes(normalizedSearch);

      return matchesGroup && matchesSearch;
    });
  }, [fileState, group, search]);

  if (!fileState) {
    return (
      <LocalUpload accept=".jpg,.jpeg,.png,.webp" empty inputId={null} disabled={isBusy} onFiles={onDrop}>
        <div className="tool-empty">
          <div className="text-center max-w-sm">
            <Tags className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-lg font-medium mb-2">{copy.viewer.emptyTitle}</h3>
            <p className="text-sm text-muted-foreground">{copy.viewer.emptyDescription}</p>
            <Button className="mt-5" disabled={isBusy}>
              <Plus className="size-4" />{copy.upload.choose}
            </Button>
          </div>
        </div>
      </LocalUpload>
    );
  }

  return (
    <LocalUpload accept=".jpg,.jpeg,.png,.webp" preview inputId={null} disabled={isBusy} onFiles={onDrop}>
    <div className="tool-preview-shell bg-background">
      <div className="flex-shrink-0 p-4 border-b bg-background space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Tags className="w-4 h-4" />
              {copy.viewer.title}
            </h3>
            <p className="text-xs text-muted-foreground truncate">{fileState.currentFile.name}</p>
          </div>
          <Badge variant="secondary">{copy.viewer.tagCount(fileState.tags.length)}</Badge>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={copy.viewer.search}
              aria-label={copy.viewer.search}
              className="pl-9"
            />
          </div>
          <Select aria-label={copy.viewer.allGroups} value={group} onChange={setGroup} options={[...GROUP_OPTIONS.map((option) => (
                { value: option, label: option === 'all' ? copy.viewer.allGroups : option }
              ))]} />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto max-lg:max-h-[420px]">
        <Table<MetadataTag> rowKey="key" dataSource={visibleTags} pagination={false} size="small" tableLayout="fixed"
          locale={{ emptyText: copy.viewer.noResults }} columns={[
            { key: 'select', width: 40, title: <span className="sr-only">{copy.viewer.select}</span>, render: (_, tag) => (
              <Checkbox checked={fileState.selectedTagKeys.includes(tag.key)} onChange={() => onToggleTagSelection(tag.key)}
                disabled={!tag.editable || fileState.status !== 'ready'} aria-label={copy.viewer.selectTag(tag.name)} />
            ) },
            { key: 'tag', title: copy.viewer.tag, width: '40%', render: (_, tag) => <>
              <div className="font-medium">{tag.name}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono">{tag.group}</span>
                {!tag.editable && <span>{copy.viewer.readonly}</span>}
                {tag.changed && <Badge variant="outline">{copy.viewer.changed}</Badge>}
              </div>
            </> },
            { key: 'value', title: copy.viewer.value, render: (_, tag) => <>
              {tag.editable ? <Input value={tag.displayValue} disabled={fileState.status !== 'ready'}
                onChange={(event) => onTagChange(tag.key, event.target.value)} status={tag.error ? 'error' : undefined}
                aria-invalid={Boolean(tag.error)} aria-label={tag.key} />
                : <p className="text-muted-foreground leading-6">{tag.displayValue || '-'}</p>}
              {tag.error && <p className="mt-1 text-xs text-destructive">{tag.error}</p>}
            </> },
          ]} />
      </div>
    </div>
    </LocalUpload>
  );
}

function EditPanel({
  copy,
  locale,
  fileState,
  selectedFileCount,
  operationMode,
  busy: isWriting,
  onDiscard,
  hasChangedFields,
  onDraftChange,
  onApplyEdits,
  onClearAll,
  onClearGps,
  onClearSelected,
  onBatchClearAll,
  onBatchClearGps,
  onDownload,
}: {
  copy: MetadataCopy;
  locale: Locale;
  fileState: MetadataFileState | null;
  selectedFileCount: number;
  operationMode: OperationMode;
  busy: boolean;
  onDiscard: () => void;
  hasChangedFields: boolean;
  onDraftChange: (field: keyof MetadataEditDraft, value: string) => void;
  onApplyEdits: () => void;
  onClearAll: () => void;
  onClearGps: () => void;
  onClearSelected: () => void;
  onBatchClearAll: () => void;
  onBatchClearGps: () => void;
  onDownload: () => void;
}) {
  const selectedTagCount = fileState?.selectedTagKeys.length ?? 0;

  if (!fileState) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center p-6">
          <PencilLine className="w-14 h-14 mx-auto mb-3 text-muted-foreground/50" />
          <h3 className="font-medium">{copy.editor.emptyTitle}</h3>
        </div>
      </div>
    );
  }

  const fieldProps = (key: keyof MetadataEditDraft) => ({
    label: copy.fields[key],
    value: fileState.draft[key],
    invalid: fileState.failedFields?.includes(key),
    onChange: (value: string) => onDraftChange(key, value),
  });

  return (
    <div className="tool-control-panel">
      <div className="tool-panel-heading">
        <h2>{copy.editor.common}</h2>
        {hasChangedFields && <Button variant="ghost" size="icon" title={copy.messages.discard}
          aria-label={copy.messages.discard} disabled={isWriting} onClick={onDiscard}><Undo2 size={16} /></Button>}
      </div>
      <div className="tool-control-body space-y-4">
      <Card>
        <CardContent className="space-y-4">
          {/* 读取与写回会重新生成草稿，期间锁定输入，避免用户的新输入被覆盖。 */}
          <fieldset disabled={isWriting || fileState.status !== 'ready'} className="grid min-w-0 gap-3">
            <TextField {...fieldProps('title')} />
            <TextareaField {...fieldProps('description')} />
            <TextField {...fieldProps('keywords')} />
            <TextField {...fieldProps('author')} />
            <TextField {...fieldProps('copyright')} />
            {/* 较少使用的拍摄和 GPS 字段折叠，所有字段的草稿仍保留在 fileState。 */}
            <Disclosure  title={<>{getCopy(locale).workspace.capture}</>} className="tool-disclosure">
              <div className="space-y-3">
            <TextField type="datetime-local" {...fieldProps('capturedAt')} />
            <div className="grid grid-cols-2 gap-3">
              <TextField {...fieldProps('make')} />
              <TextField {...fieldProps('model')} />
            </div>
            <TextField {...fieldProps('lens')} />
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1.5">
                <Label className="text-xs" htmlFor="metadata-orientation">{copy.fields.orientation}</Label>
                <Select id="metadata-orientation" allowClear disabled={isWriting || fileState.status !== 'ready'}
                  value={fileState.draft.orientation || undefined}
                  status={fileState.failedFields?.includes('orientation') ? 'error' : undefined}
                  options={copy.fields.orientations.map((description, i) => ({ value: String(i + 1), label: (i + 1) + ' · ' + description }))}
                  onChange={value => onDraftChange('orientation', value ?? '')} />
              </div>
              <TextField {...fieldProps('software')} />
            </div>
            <TextareaField {...fieldProps('comment')} />
              </div></Disclosure>
            <Disclosure  title={<>{getCopy(locale).workspace.gps}</>} className="tool-disclosure">
            <div className="grid gap-3">
              <TextField {...fieldProps('gpsLatitude')} />
              <TextField {...fieldProps('gpsLongitude')} />
              <TextField {...fieldProps('gpsAltitude')} />
            </div>
            </Disclosure>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{copy.editor.actions}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={onClearGps} disabled={isWriting}>
              {operationMode === 'clearGps' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPinOff className="w-4 h-4" />}
              {copy.editor.clearGps}
            </Button>
            <Button variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={onClearSelected} disabled={isWriting || selectedTagCount === 0}>
              {operationMode === 'clearSelected' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eraser className="w-4 h-4" />}
              {copy.editor.clearSelected(selectedTagCount)}
            </Button>
          </div>

          <Button variant="outline" className="w-full text-destructive" onClick={onClearAll} disabled={isWriting}>
            {operationMode === 'clearAll' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            {copy.editor.clearAll}
          </Button>
          <p className="text-xs text-muted-foreground">{copy.messages.clearAllNote}</p>
        </CardContent>
      </Card>

      <Disclosure  title={<>{copy.editor.batch}</>} className="tool-disclosure">
        <div>
        <CardContent className="space-y-2">
          <Badge variant="secondary">{copy.editor.selectedFiles(selectedFileCount)}</Badge>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={onBatchClearGps} disabled={isWriting || selectedFileCount === 0}>
              {operationMode === 'batchGps' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPinOff className="w-4 h-4" />}
              {copy.editor.batchGps}
            </Button>
            <Button variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={onBatchClearAll} disabled={isWriting || selectedFileCount === 0}>
              {operationMode === 'batchAll' ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackageOpen className="w-4 h-4" />}
              {copy.editor.batchAll}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{locale === 'en' ? getSupportedMetadataFormats() : 'JPG、JPEG、PNG、WebP'}</p>
        </CardContent>
        </div>
      </Disclosure>
      </div>
      <div className="tool-action-bar">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={onApplyEdits} disabled={isWriting || !hasChangedFields || fileState.status !== 'ready'}>
            {operationMode === 'apply' ? <Loader2 className="size-4 animate-spin" /> : <PencilLine className="size-4" />}
            {operationMode === 'apply' ? copy.editor.applying : copy.editor.apply}
          </Button>
          <Button variant="outline" size="icon" onClick={onDownload}
            disabled={isWriting || !fileState.modified || fileState.status !== 'ready' || hasChangedFields}
            title={copy.editor.download} aria-label={copy.editor.download}><Download className="size-4" /></Button>
        </div>
        <small>{getCopy(locale).workspace.originalSafe}</small>
      </div>
    </div>
  );
}

function TextField({
  invalid,
  label,
  value,
  type = 'text',
  onChange,
}: {
  invalid?: boolean;
  label: string;
  value: string;
  type?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} status={invalid ? 'error' : undefined} aria-invalid={invalid} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function TextareaField({
  invalid,
  label,
  value,
  onChange,
}: {
  invalid?: boolean;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <AntInput.TextArea
        status={invalid ? 'error' : undefined} aria-invalid={invalid}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
      />
    </div>
  );
}

function parseEditedTagValue(tag: MetadataTag): string | number | boolean | Array<string | number | boolean> {
  const value = tag.displayValue.trim();
  if (value === '') return '';
  if (typeof tag.value === 'number') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (typeof tag.value === 'boolean') {
    return value.toLowerCase() === 'true';
  }
  if (Array.isArray(tag.value)) {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }

  return value;
}

function displayMetadataValue(value: unknown): string {
  if (value === null || typeof value === 'undefined') return '';
  if (Array.isArray(value)) return value.map(displayMetadataValue).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function downloadZip(files: File[], prefix: string) {
  const zipFiles: Record<string, Blob> = {};

  for (const [index, file] of files.entries()) {
    zipFiles[`${String(index + 1).padStart(2, '0')}_${file.name}`] = file;
  }

  // 使用异步 STORE 模式打包，避免 zipSync 阻塞主线程和对已压缩图片做无意义的二次压缩
  const zipBlob = await zipFilesStore(zipFiles);
  downloadBlob(zipBlob, `${prefix}_${new Date().toISOString().slice(0, 10)}.zip`);
}
