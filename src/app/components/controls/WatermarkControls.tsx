'use client';

import React, { useEffect, useState, useRef } from 'react';
import { Button as AntButton, Tabs, Alert as AntAlert, Tooltip } from 'antd';
import { Disclosure } from '@/components/ui/disclosure';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Play, Square, Undo2, Redo2 } from 'lucide-react';
import { useWatermarkStore, useImageStore } from '@/app/lib/stores';
import { hasWatermark } from '@/app/lib/watermark/hasWatermark';
import { generatePreviewFileName, DEFAULT_FILENAME_TEMPLATE, isValidTemplate } from '@/app/lib/utils/renamingUtils';
import { DEFAULT_LOCALE, getCopy, type Locale } from '@/app/lib/i18n';
import { TextWatermarkPanel } from './TextWatermarkPanel';
import { ImageWatermarkPanel } from './ImageWatermarkPanel';
import { FullscreenWatermarkPanel } from './FullscreenWatermarkPanel';
import { PositionControlPanel } from './PositionControlPanel';

interface WatermarkControlsProps {
  className?: string;
  locale?: Locale;
  isProcessing: boolean;
  setIsProcessing: (busy: boolean) => void;
}

export function WatermarkControls({ className = '', locale = DEFAULT_LOCALE, isProcessing, setIsProcessing }: WatermarkControlsProps) {
  // 按需订阅字段，避免无关状态变化触发整个控制面板重渲染
  const currentConfig = useWatermarkStore((s) => s.currentConfig);
  const updateTextStyle = useWatermarkStore((s) => s.updateTextStyle);
  const updateImageStyle = useWatermarkStore((s) => s.updateImageStyle);
  const updateFullscreenStyle = useWatermarkStore((s) => s.updateFullscreenStyle);
  const updatePosition = useWatermarkStore((s) => s.updatePosition);
  const setWatermarkType = useWatermarkStore((s) => s.setWatermarkType);
  const setPosition = useWatermarkStore((s) => s.setPosition);
  const updateConfig = useWatermarkStore((s) => s.updateConfig);
  const setScaleMode = useWatermarkStore((s) => s.setScaleMode);
  const updateAdaptive = useWatermarkStore((s) => s.updateAdaptive);

  const images = useImageStore((s) => s.images);
  const selectedCount = useImageStore((s) => s.selectedImageIds.length);
  const uploading = useImageStore((s) => s.isUploading);
  const imageCount = selectedCount || images.length;
  const canUndo = useWatermarkStore((s) => s.historyIndex > 0);
  const canRedo = useWatermarkStore((s) => s.historyIndex < s.history.length - 1);
  const undo = useWatermarkStore((s) => s.undo);
  const redo = useWatermarkStore((s) => s.redo);

  const [processingProgress, setProcessingProgress] = useState(0);
  const [currentProcessingImage, setCurrentProcessingImage] = useState('');
  const [summary, setSummary] = useState<{ success: number; total: number } | null>(null);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [fileNameTemplate, setFileNameTemplate] = useState(DEFAULT_FILENAME_TEMPLATE);

  const taskRef = useRef<AbortController | null>(null);

  useEffect(() => () => taskRef.current?.abort(), []);

  const labels = getCopy(locale).watermarkControls;
  const workspace = getCopy(locale).workspace;

  useEffect(() => {
    // 默认语言只在初始化时处理，不占用撤销步数，也不改写用户主动输入的同名文字。
    const { currentConfig: config, loadConfig, history } = useWatermarkStore.getState();
    if (history.length !== 1) return;
    const english = locale === 'en';
    const text = config.textStyle;
    const tile = config.fullscreenStyle;
    const translateText = text?.content === (english ? '水印文字' : 'Watermark text');
    const translateTile = tile?.content === (english ? '水印' : 'Watermark');
    if (translateText || translateTile) {
      loadConfig({
        ...config,
        textStyle: translateText ? { ...text, content: english ? 'Watermark text' : '水印文字' } : text,
        fullscreenStyle: translateTile ? { ...tile, content: english ? 'Watermark' : '水印' } : tile,
      });
    }
  }, [locale]);

  useEffect(() => {
    if (isProcessing) return;
    // 不拦截输入框原生撤销、输入法组合键或弹窗内的编辑操作。
    const handleHistory = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="dialog"]'))) return;
      const key = event.key.toLowerCase();
      const forward = key === 'y' || (key === 'z' && event.shiftKey);
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (forward) redo();
      else undo();
    };
    document.addEventListener('keydown', handleHistory);
    return () => document.removeEventListener('keydown', handleHistory);
  }, [isProcessing, undo, redo]);

  const handleStartProcessing = async () => {
    // 开始时固定本批范围；勾选顺序不影响文件列表顺序和命名序号。
    const batch = selectedCount ? useImageStore.getState().getSelectedImages() : images;
    if (uploading || !batch.length || !hasWatermark(currentConfig) || taskRef.current) return;
    const task = new AbortController();
    taskRef.current = task;
    setIsProcessing(true);
    setProcessingProgress(0);
    setCurrentProcessingImage('');
    setProcessingError(null);
    setSummary(null);

    try {
      const { BatchWatermarkProcessor, downloadBatchResults } = await import('@/app/lib/watermark/batchProcessor');
      task.signal.throwIfAborted();
      const processor = new BatchWatermarkProcessor();
      try {
        const results = await processor.processBatch({
          watermarkConfig: currentConfig,
          images: batch,
          signal: task.signal,
          onProgress: (progress, name) => {
            if (task.signal.aborted) return;
            setProcessingProgress(progress);
            setCurrentProcessingImage(name);
          },
        });
        task.signal.throwIfAborted();
        // 只保存计数。下载后释放整批 Blob，取消的任务不打包半成品。
        const success = results.filter((result) => result.success).length;
        setSummary({ success, total: results.length });
        if (!success) throw new Error(labels.processFailed);
        await downloadBatchResults(results, undefined, fileNameTemplate, task.signal).catch(() => {
          if (!task.signal.aborted) setProcessingError(labels.downloadFailed);
        });
      } finally {
        processor.dispose();
      }
    } catch {
      if (!task.signal.aborted) setProcessingError(labels.processFailed);
    } finally {
      if (taskRef.current === task && !task.signal.aborted) {
        taskRef.current = null;
        setIsProcessing(false);
      }
    }
  };

  const handleStopProcessing = () => {
    taskRef.current?.abort();
    taskRef.current = null;
    setSummary(null);
    setIsProcessing(false);
  };

  return (
    <section className={`tool-control-panel ${className}`}>
      <div className="tool-panel-heading">
        <div>
          <h2 className="text-lg font-semibold">{labels.settings}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip title={labels.undo}>
            <AntButton type="text" size="small" icon={<Undo2 size={16} />} aria-label={labels.undo}
              disabled={!canUndo || isProcessing} onClick={undo} />
          </Tooltip>
          <Tooltip title={labels.redo}>
            <AntButton type="text" size="small" icon={<Redo2 size={16} />} aria-label={labels.redo}
              disabled={!canRedo || isProcessing} onClick={redo} />
          </Tooltip>
          <Switch
            disabled={isProcessing}
            checked={currentConfig.enabled}
            onCheckedChange={() => updateConfig({ enabled: !currentConfig.enabled })}
            aria-label={labels.settings}
          />
        </div>
      </div>

      <div className="tool-control-body space-y-4" inert={isProcessing}>
        {controlError && (
          <AntAlert type="error" title={controlError} showIcon closable={{ onClose: () => setControlError(null) }} />
        )}

        <Tabs
          activeKey={currentConfig.type}
          onChange={(value) => setWatermarkType(value as 'text' | 'image' | 'fullscreen')}
          className="w-full"
          items={[
            {
              key: 'text',
              label: labels.text,
              children: (
                <TextWatermarkPanel
                  textStyle={currentConfig.textStyle}
                  scaleMode={currentConfig.scaleMode}
                  adaptive={currentConfig.adaptive}
                  labels={labels}
                  workspace={workspace}
                  onUpdateTextStyle={updateTextStyle}
                  onSetScaleMode={setScaleMode}
                  onUpdateAdaptive={updateAdaptive}
                />
              ),
            },
            {
              key: 'image',
              label: labels.image,
              children: (
                <ImageWatermarkPanel
                  imageStyle={currentConfig.imageStyle}
                  labels={labels}
                  onRemove={() => updateConfig({
                    type: 'text',
                    imageStyle: currentConfig.imageStyle
                      ? { ...currentConfig.imageStyle, imageUrl: '', sourceFile: undefined }
                      : undefined,
                  })}
                  onUpdateImageStyle={updateImageStyle}
                  onError={setControlError}
                />
              ),
            },
            {
              key: 'fullscreen',
              label: labels.fullscreen,
              children: (
                <FullscreenWatermarkPanel
                  fullscreenStyle={currentConfig.fullscreenStyle}
                  labels={labels}
                  onUpdateFullscreenStyle={updateFullscreenStyle}
                  onError={setControlError}
                />
              ),
            },
          ]}
        />

        {currentConfig.type !== 'fullscreen' && (
          <PositionControlPanel
            positionConfig={currentConfig.position}
            labels={labels}
            onSelectPosition={setPosition}
            onUpdatePosition={updatePosition}
          />
        )}

        <Disclosure title={<>{workspace.exportSettings}</>} className="tool-disclosure">
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>{labels.filenameRule}</Label>
              <Input
                aria-label={labels.filenameRule}
                type="text"
                placeholder="watermarked-{name}"
                value={fileNameTemplate}
                onChange={(e) => setFileNameTemplate(e.target.value)}
                className={!isValidTemplate(fileNameTemplate) ? 'border-red-500' : ''}
              />
              <div className="text-xs text-muted-foreground space-y-1">
                <div>
                  {labels.preview}:{' '}
                  <span className="font-mono bg-gray-100 px-1 rounded">
                    {generatePreviewFileName(fileNameTemplate, 'example')}.jpg
                  </span>
                </div>
                <div>
                  {labels.variables}: <code className="bg-gray-100 px-1 rounded">{'{name}'}</code> {labels.originalName} |{' '}
                  <code className="bg-gray-100 px-1 rounded">{'{index}'}</code> {labels.index} |{' '}
                  <code className="bg-gray-100 px-1 rounded">{'{index:03}'}</code> {labels.paddedIndex} |{' '}
                  <code className="bg-gray-100 px-1 rounded">{'{date}'}</code> {labels.date}
                </div>
              </div>
            </div>

            {imageCount > 0 && (
              <div className="text-xs text-muted-foreground">
                <div className="font-medium mb-1">{labels.batchMode}</div>
                <div>
                  {currentConfig.scaleMode === 'percentage' && labels.batchPercentage}
                  {currentConfig.scaleMode === 'fixed' && labels.batchFixed}
                </div>
                <div className="text-xs mt-1">
                  {labels.willProcess(imageCount, currentConfig.scaleMode)}
                </div>
              </div>
            )}
          </div>
        </Disclosure>
      </div>

      <div className="tool-action-bar space-y-2">
        {isProcessing && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>{labels.progress}</span>
              <span>{Math.round(processingProgress)}%</span>
            </div>
            <Progress value={processingProgress} className="w-full" />
            {currentProcessingImage && (
              <p className="text-xs text-muted-foreground truncate">
                {labels.processing}: {currentProcessingImage}
              </p>
            )}
          </div>
        )}

        {processingError && (
          <AntAlert type="error" title={processingError} showIcon />
        )}

        {summary && !isProcessing && (
          <div className="text-sm space-y-1">
            <div className="flex items-center justify-between">
              <span>{labels.completed}</span>
              <span className="text-primary">
                {summary.success}/{summary.total}
              </span>
            </div>
            {summary.success < summary.total && (
              <p className="text-xs text-destructive">
                {labels.failedCount(summary.total - summary.success)}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {!isProcessing ? (
            <Button
              className="w-full"
              disabled={uploading || !hasWatermark(currentConfig) || imageCount === 0}
              onClick={handleStartProcessing}
            >
              <Play className="h-4 w-4 mr-2" />
              {selectedCount ? labels.processSelected(imageCount) : labels.startProcessing(imageCount)}
            </Button>
          ) : (
            <Button
              variant="destructive"
              className="w-full"
              onClick={handleStopProcessing}
            >
              <Square className="h-4 w-4 mr-2" />
              {labels.stopProcessing}
            </Button>
          )}
        </div>
        <small>{workspace.originalSafe}</small>
      </div>
    </section>
  );
}
