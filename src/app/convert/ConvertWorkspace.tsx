'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Progress, Tag } from 'antd';
import { ArrowLeftRight, Scaling, ChevronLeft, ChevronRight, Download, FileImage, FileArchive, Plus, Square, Trash2, Upload, X } from 'lucide-react';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { createConverter } from '@/app/lib/conversion/conversion';
import { useSessionField, type ConversionItem as Item } from '@/app/lib/stores/toolSession';
import { accept, isSvg, type ConversionResult, type ConversionSettings } from '@/app/lib/conversion/formats';
import { dedupeFileName, downloadBlob, formatFileSize, zipFilesStore } from '@/app/lib/utils/fileHelpers';
import { ToolWorkspace } from '@/components/ToolWorkspace';
import { ObjectUrlImage } from '@/components/ObjectUrlImage';
import { LocalUpload } from '@/components/ui/local-upload';
import { Button } from '@/components/ui/button';
import { safeUUID } from '@/lib/utils';
import { validOptions } from '@/app/lib/resize/geometry';
import { getFileNameWithoutExtension, parseFileNameTemplate, isValidTemplate } from '@/app/lib/utils/renamingUtils';
import { ResizeControls } from '../resize/ResizeControls';
import { ResizePreview } from '../resize/ResizePreview';
import { ConversionControls } from './ConversionControls';

function output(item: Item) {
  return item.result && 'blob' in item.result ? item.result : undefined;
}

function canPreview(file: File) {
  return !/\.hei[cf]$/i.test(file.name) && !/^image\/hei[cf]$/i.test(file.type);
}

// 两个工具共享队列行为、编码和下载流程，但文件、设置与结果各自保存在独立会话中。
export function ConvertWorkspace({ locale, tool }: { locale: Locale; tool: 'convert' | 'resize' }) {
  const resizing = tool === 'resize';
  const dictionary = getCopy(locale);
  const { workspace } = dictionary;
  const copy = dictionary[tool];
  const errors = { ...dictionary.resize.errors, ...copy.errors };
  const ActionIcon = resizing ? Scaling : ArrowLeftRight;
  const [settings, setSettings] = useSessionField(resizing ? 'resizeSettings' : 'conversionSettings');
  const [items, setItems] = useSessionField(resizing ? 'resizeItems' : 'conversionItems');
  const [activeId, setActiveId] = useSessionField(resizing ? 'resizeActive' : 'conversionActive');
  const [template] = useSessionField('resizeTemplate');
  const [processing, setProcessing] = useState('');
  const [packing, setPacking] = useState(false);
  const [notice, setNotice] = useState('');
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);

  const busy = !!processing || packing;
  const index = Math.max(0, items.findIndex(item => item.id === activeId));
  const active = items[index];
  const result = active && output(active);
  const hasSvg = items.some(item => isSvg(item.file));
  const width = settings.svgWidth;
  const invalidWidth = hasSvg && width !== null && (!Number.isInteger(width) || width < 1 || width > 16384);
  const resize = settings.resize;
  const invalidSize = !!resize && !validOptions(resize);
  const invalidName = resizing && !isValidTemplate(template);
  const invalid = invalidWidth || invalidSize || invalidName ||
    (resize?.sizing === 'percent' && Number(resize.percent) > 100 && !resize.enlarge);
  const count = items.length;
  const failed = items.filter(item => item.result && 'error' in item.result).length;
  const ready = items.filter(item => output(item));
  const pending = count - ready.length;

  // 以原队列顺序命名、去重。模板变化只改变文件名，不重新编码像素。
  const used = new Set<string>();
  const filename = (name: string, position: number) => {
    const base = getFileNameWithoutExtension(name).replace(/[\\/:*?"<>|]/g, '_') || 'image';
    const stem = resizing ? parseFileNameTemplate(template.trim(), base, position + 1) : base;
    return (stem.trim() || 'image') + '.' + settings.format.toLowerCase();
  };
  const names = new Map(items.map(({ id, file }, position) =>
    [id, dedupeFileName(filename(file.name, position), used)]));
  const namePreview = invalidName ? '' : active ? names.get(active.id)! : filename('example', 0);

  function addFiles(files: File[]) {
    if (task.current) return;
    const added = files.filter(file => file.size <= 50 * 1024 * 1024).map(file => ({ file, id: safeUUID() }));
    setNotice(added.length !== files.length ? copy.errors.size : '');
    if (added.length) {
      setItems(current => [...current, ...added]);
      setActiveId(added[0].id);
    }
  }

  function updateSettings(patch: Partial<ConversionSettings>) {
    if (task.current || Object.entries(patch).every(([key, value]) => settings[key as keyof ConversionSettings] === value)) return;
    setSettings({ ...settings, ...patch });
    // 比例锁只约束下次输入，不影响已生成的像素。
    if (patch.resize && resize && Object.keys(patch).length === 1 &&
      Object.entries(patch.resize).every(([key, value]) => key === 'lockedRatio' || resize[key as keyof typeof resize] === value)) return;
    // 设置改变后不可继续下载旧格式或旧底色的产物。
    if (ready.length || failed) setItems(items.map(({ file, id }) => ({ file, id })));
  }

  function stop() {
    task.current?.abort();
    task.current = null;
    setProcessing('');
    setPacking(false);
  }

  async function run() {
    if (task.current || invalid) return;
    const controller = new AbortController();
    task.current = controller;
    const convert = createConverter(controller.signal);
    setNotice('');
    try {
      // 只处理未完成的项，允许停止后继续、追加文件或重试损坏项。
      for (const item of items) {
        if (output(item)) continue;
        setProcessing(item.id);
        const converted = await convert(item.file, settings).catch((): ConversionResult => ({ error: 'failed' }));
        if (controller.signal.aborted) return;
        setItems(current => current.map(entry => entry.id === item.id ? { ...entry, result: converted } : entry));
      }
    } finally {
      if (task.current === controller) stop();
    }
  }

  async function downloadAll() {
    if (task.current || invalid || !ready.length) return;
    const files = Object.fromEntries(ready.map(item => [names.get(item.id)!, output(item)!.blob]));
    if (ready.length === 1) return downloadBlob(output(ready[0])!.blob, names.get(ready[0].id)!);
    const controller = new AbortController();
    task.current = controller;
    setPacking(true);
    setNotice('');
    try {
      const zip = await zipFilesStore(files, controller.signal);
      if (!controller.signal.aborted) downloadBlob(zip, resizing ? 'resized_images.zip' : 'converted_images.zip');
    } catch {
      if (!controller.signal.aborted) setNotice(copy.errors.zip);
    } finally {
      if (task.current === controller) stop();
    }
  }

  const upload = { accept, disabled: busy, onFiles: addFiles };
  const files = <div className="space-y-4">
    <div className="flex items-center justify-between">
      <h2 className="font-semibold">{workspace.files}</h2>
      {count > 0 && <Button size="sm" variant="ghost" disabled={busy} icon={<Trash2 size={15} />}
        onClick={() => { setItems([]); setNotice(''); }}>{copy.clear}</Button>}
    </div>
    <LocalUpload {...upload} compact={!!count}>
      <div className="space-y-3 px-2 text-xs text-muted-foreground">
        <Upload className="mx-auto" size={count ? 22 : 40} />
        <p>{copy.drop}</p>
        {!count && <p>{copy.formats} · 50 MB</p>}
        <Button disabled={busy} variant="outline" icon={<Plus size={15} />}>{workspace.addFiles}</Button>
      </div>
    </LocalUpload>
    <div className="tool-file-list">
      {items.map(item => {
        const converted = output(item);
        const error = item.result && 'error' in item.result && errors[item.result.error];
        return <div key={item.id} className="tool-file-row" data-active={item === active}>
          <button type="button" className="tool-file-preview" aria-pressed={item === active} onClick={() => setActiveId(item.id)}>
            <span className="tool-file-thumbnail grid place-items-center">
              {!error && (converted || canPreview(item.file))
                ? <ObjectUrlImage file={converted?.blob ?? item.file} alt="" className="absolute inset-0 size-full object-contain" />
                : <FileImage size={21} />}
            </span>
            <span className="min-w-0">
              <span className="tool-file-name">{item.file.name}</span>
              <span className="tool-file-details">{formatFileSize(item.file.size)} · {processing === item.id ? copy.running
                : error ? <span className="text-destructive">{copy.failedCount}</span> : converted ? copy.complete : copy.waiting}</span>
            </span>
          </button>
          <Button variant="ghost" size="icon" title={workspace.removeFile} aria-label={workspace.removeFile} disabled={busy}
            onClick={() => setItems(items.filter(row => row.id !== item.id))}><X size={16} /></Button>
        </div>;
      })}
    </div>
  </div>;

  const preview = !active ? <LocalUpload {...upload} empty inputId={null}>
    <div className="tool-empty">
      <ActionIcon />
      <h2>{workspace.chooseFirst}</h2>
      <p>{copy.formats}</p>
      <Button icon={<Plus size={16} />}>{copy.choose}</Button>
    </div>
  </LocalUpload> : <LocalUpload {...upload} preview inputId={null}>
    <div className="tool-preview-shell">
      <div className="tool-preview-toolbar">
        <span className="truncate text-sm font-medium" title={active.file.name}>{active.file.name}</span>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon" title={copy.previous} aria-label={copy.previous} disabled={!index}
            onClick={() => setActiveId(items[index - 1].id)}><ChevronLeft size={16} /></Button>
          <span className="text-xs tabular-nums">{index + 1} / {count}</span>
          <Button variant="ghost" size="icon" title={copy.next} aria-label={copy.next} disabled={index === count - 1}
            onClick={() => setActiveId(items[index + 1].id)}><ChevronRight size={16} /></Button>
          {result && ready.length > 1 && <Button variant="ghost" size="icon" title={copy.download} aria-label={copy.download} disabled={busy || invalid}
            onClick={() => downloadBlob(result.blob, names.get(active.id)!)}><Download size={16} /></Button>}
        </div>
      </div>
      <div className="tool-preview-stage max-lg:min-h-72!">
        {active.result && 'error' in active.result
          ? <Alert type="error" showIcon title={errors[active.result.error]} />
          : resize
            ? <ResizePreview key={active.id} file={active.file} result={result} options={resize} settings={settings} locale={locale} />
            : !result && !canPreview(active.file)
            ? <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground"><FileImage size={34} />{copy.noPreview}</div>
            : <div className="compare-window absolute inset-4!">
              <ObjectUrlImage key={active.id} file={result?.blob ?? active.file} alt={active.file.name} className="size-full object-contain" />
            </div>}
      </div>
      <div className="tool-preview-status">
        <span>{copy.source} · {formatFileSize(active.file.size)}</span>
        {result && <span><Tag color="blue">{settings.format}</Tag>{!resize && <>{result.width} × {result.height} · </>}{formatFileSize(result.blob.size)}</span>}
      </div>
    </div>
  </LocalUpload>;

  const controls = <div className="tool-control-panel">
    <div className="tool-panel-heading"><h2>{copy.settings}</h2></div>
    <div className={resize ? 'tool-control-body resize-controls text-sm' : 'tool-control-body space-y-6 text-sm'}>
      {resize
        ? <ResizeControls locale={locale} settings={settings} options={resize} disabled={busy}
            onChange={updateSettings} invalid={invalidSize} namePreview={namePreview} />
        : <ConversionControls locale={locale} settings={settings} disabled={busy} onChange={updateSettings}
            hasSvg={hasSvg} invalidWidth={invalidWidth} />}
    </div>
    <div className="tool-action-bar space-y-2">
      {(ready.length > 0 || failed > 0 || processing) && <div className="text-xs text-muted-foreground" aria-live="polite">
        {copy.complete} {ready.length} / {count}{failed > 0 && <span className="text-destructive"> · {copy.failedCount} {failed}</span>}
      </div>}
      {processing && <Progress percent={Math.round(100 * items.findIndex(item => item.id === processing) / count)} showInfo={false} />}
      {busy ? <Button block variant="outline" onClick={stop} icon={<Square size={15} />}>
        {packing ? copy.packing : copy.running} · {copy.stop}
      </Button> : <>
        {(pending > 0 || !count) && <Button block icon={<ActionIcon size={16} />} disabled={!count || invalid} onClick={run}>
          {failed && failed === pending ? copy.retried : copy.start}
        </Button>}
        {ready.length > 0 && <Button block disabled={invalid} variant={pending ? 'outline' : 'default'} onClick={downloadAll}
          icon={ready.length > 1 ? <FileArchive size={16} /> : <Download size={16} />}>
          {ready.length > 1 ? copy.zip + ' (' + ready.length + ')' : copy.download}
        </Button>}
      </>}
      <small>{workspace.originalSafe}</small>
    </div>
  </div>;

  return <ToolWorkspace title={copy.title} locale={locale} fileCount={count} busy={busy}
    status={notice && <Alert type="warning" showIcon title={notice} />} panels={[
      { id: 'files', label: workspace.files, content: files },
      { id: 'preview', label: copy.preview, content: preview },
      { id: 'settings', label: copy.settings, content: controls },
    ]} />;
}
