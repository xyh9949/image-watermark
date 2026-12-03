'use client';

import React, { useEffect, useState, useRef } from 'react';
import { Tabs, Alert as AntAlert } from 'antd';
import { Disclosure } from '@/components/ui/disclosure';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Play, Square } from 'lucide-react';
import { useWatermarkStore, useImageStore } from '@/app/lib/stores';
import type { BatchWatermarkProcessor, BatchProcessingResult } from '@/app/lib/watermark/batchProcessor';
import { generatePreviewFileName, DEFAULT_FILENAME_TEMPLATE, isValidTemplate } from '@/app/lib/utils/renamingUtils';
import { DEFAULT_LOCALE, getCopy, type Locale } from '@/app/lib/i18n';
import { TextWatermarkPanel } from './TextWatermarkPanel';
import { ImageWatermarkPanel } from './ImageWatermarkPanel';
import { FullscreenWatermarkPanel } from './FullscreenWatermarkPanel';
import { PositionControlPanel } from './PositionControlPanel';

interface WatermarkControlsProps {
  className?: string;
  locale?: Locale;
}

export function WatermarkControls({ className = '', locale = DEFAULT_LOCALE }: WatermarkControlsProps) {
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
  const imageCount = images.length;

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [currentProcessingImage, setCurrentProcessingImage] = useState('');
  const [processingResults, setProcessingResults] = useState<BatchProcessingResult[]>([]);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [fileNameTemplate, setFileNameTemplate] = useState(DEFAULT_FILENAME_TEMPLATE);

  const processorRef = useRef<BatchWatermarkProcessor | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      processorRef.current?.dispose();
      processorRef.current = null;
    };
  }, []);

  const labels = getCopy(locale).watermarkControls;
  const workspace = getCopy(locale).workspace;
  const usesEnglishDefaults = locale === 'en';

  useEffect(() => {
    if (usesEnglishDefaults) {
      if (currentConfig.textStyle?.content === '水印文字') {
        updateTextStyle({ content: 'Watermark text' });
      }
      if (currentConfig.fullscreenStyle?.content === '水印') {
        updateFullscreenStyle({ content: 'Watermark' });
      }
      return;
    }

    if (currentConfig.textStyle?.content === 'Watermark text') {
      updateTextStyle({ content: '水印文字' });
    }
    if (currentConfig.fullscreenStyle?.content === 'Watermark') {
      updateFullscreenStyle({ content: '水印' });
    }
  }, [
    usesEnglishDefaults,
    currentConfig.textStyle?.content,
    currentConfig.fullscreenStyle?.content,
    updateTextStyle,
    updateFullscreenStyle,
  ]);

  const handleStartProcessing = async () => {
    if (imageCount === 0 || !currentConfig.enabled) return;

    setIsProcessing(true);
    setProcessingProgress(0);
    setCurrentProcessingImage('');
    setProcessingError(null);
    setProcessingResults([]);

    try {
      if (!processorRef.current) {
        const { BatchWatermarkProcessor } = await import('@/app/lib/watermark/batchProcessor');
        if (!mountedRef.current) return;
        processorRef.current = new BatchWatermarkProcessor();
      }

      const processor = processorRef.current;

      await processor.processBatch({
        watermarkConfig: currentConfig,
        images,
        onProgress: (progress, imageName) => {
          if (!mountedRef.current) return;
          setProcessingProgress(progress);
          setCurrentProcessingImage(imageName);
        },
        onComplete: async (results) => {
          if (!mountedRef.current) return;
          setProcessingResults(results);
          setIsProcessing(false);

          try {
            const { downloadBatchResults } = await import('@/app/lib/watermark/batchProcessor');
            await downloadBatchResults(results, undefined, fileNameTemplate);
          } catch {
            if (mountedRef.current) {
              setProcessingError(labels.downloadFailed);
            }
          }
        },
        onError: (error) => {
          if (mountedRef.current) {
            setProcessingError(error.message);
          }
        },
        quality: 0.92,
      });
    } catch (error) {
      if (mountedRef.current) {
        setProcessingError(error instanceof Error ? error.message : labels.processFailed);
        setIsProcessing(false);
      }
    }
  };

  const handleStopProcessing = () => {
    processorRef.current?.stop();
    setIsProcessing(false);
  };

  return (
    <section className={`tool-control-panel ${className}`}>
      <div className="tool-panel-heading">
        <div>
          <h2 className="text-lg font-semibold">{labels.settings}</h2>
        </div>
        <Switch
          checked={currentConfig.enabled}
          onCheckedChange={() => updateConfig({ enabled: !currentConfig.enabled })}
          aria-label={labels.settings}
        />
      </div>

      <div className="tool-control-body space-y-4">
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
                  onSetWatermarkType={setWatermarkType}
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

        {processingResults.length > 0 && !isProcessing && (
          <div className="text-sm space-y-1">
            <div className="flex items-center justify-between">
              <span>{labels.completed}</span>
              <span className="text-primary">
                {processingResults.filter((r) => r.success).length}/{processingResults.length}
              </span>
            </div>
            {processingResults.some((r) => !r.success) && (
              <p className="text-xs text-destructive">
                {labels.failedCount(processingResults.filter((r) => !r.success).length)}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {!isProcessing ? (
            <Button
              className="w-full"
              disabled={!currentConfig.enabled || imageCount === 0}
              onClick={handleStartProcessing}
            >
              <Play className="h-4 w-4 mr-2" />
              {labels.startProcessing(imageCount)}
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
