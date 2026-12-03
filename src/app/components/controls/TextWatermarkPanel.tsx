'use client';

import React from 'react';
import { Select, ColorPicker } from 'antd';
import { Disclosure } from '@/components/ui/disclosure';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import type { AdaptiveConfig, ScaleMode, TextWatermarkStyle } from '@/app/types';
import type { getCopy } from '@/app/lib/i18n';

type Labels = ReturnType<typeof getCopy>['watermarkControls'];
type WorkspaceLabels = ReturnType<typeof getCopy>['workspace'];

interface TextWatermarkPanelProps {
  textStyle?: TextWatermarkStyle;
  scaleMode: ScaleMode;
  adaptive: AdaptiveConfig;
  labels: Labels;
  workspace: WorkspaceLabels;
  onUpdateTextStyle: (updates: Partial<TextWatermarkStyle>) => void;
  onSetScaleMode: (mode: ScaleMode) => void;
  onUpdateAdaptive: (updates: Partial<AdaptiveConfig>) => void;
}

export function TextWatermarkPanel({
  textStyle,
  scaleMode,
  adaptive,
  labels,
  workspace,
  onUpdateTextStyle,
  onSetScaleMode,
  onUpdateAdaptive,
}: TextWatermarkPanelProps) {
  const strokeWidthRatio = textStyle?.stroke?.widthRatio ?? 0;
  const strokeColor = textStyle?.stroke?.color || '#ffffff';
  const strokeWidth = textStyle?.stroke?.width ?? 2;

  return (
    <div className="space-y-4">
      {/* 水印文字 */}
      <div className="space-y-2">
        <Label htmlFor="watermark-text">{labels.watermarkText}</Label>
        <Input
          id="watermark-text"
          type="text"
          placeholder={labels.watermarkTextPlaceholder}
          value={textStyle?.content || ''}
          onChange={(e) => onUpdateTextStyle({ content: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* 字体选择 */}
        <div className="space-y-2">
          <Label>{labels.font}</Label>
          <Select
            aria-label={labels.font}
            value={textStyle?.fontFamily || 'Arial'}
            onChange={(value) => onUpdateTextStyle({ fontFamily: value })}
            placeholder={labels.chooseFont}
            options={[
              { value: 'Arial', label: 'Arial' },
              { value: 'Helvetica', label: 'Helvetica' },
              { value: 'Times New Roman', label: 'Times New Roman' },
              { value: 'Georgia', label: 'Georgia' },
              { value: 'Verdana', label: 'Verdana' },
              { value: 'Microsoft YaHei', label: labels.microsoftYaHei },
              { value: 'SimHei', label: labels.simHei },
              { value: 'SimSun', label: labels.simSun },
            ]}
          />
        </div>
        <div className="space-y-2">
          <Label>{labels.fontWeight}</Label>
          <Select
            aria-label={labels.fontWeight}
            value={textStyle?.fontWeight || 'normal'}
            onChange={(value) =>
              onUpdateTextStyle({
                fontWeight: value as 'normal' | 'bold' | '100' | '300' | '500' | '700' | '900',
              })
            }
            placeholder={labels.chooseWeight}
            options={[
              { value: 'normal', label: labels.normal },
              { value: 'bold', label: labels.bold },
              { value: '100', label: labels.thin },
              { value: '300', label: labels.light },
              { value: '500', label: labels.medium },
              { value: '700', label: labels.heavy },
              { value: '900', label: labels.black },
            ]}
          />
        </div>
      </div>

      {/* 水印模式 */}
      <div className="space-y-2">
        <Label>{labels.mode}</Label>
        <Select
          aria-label={labels.mode}
          value={scaleMode}
          onChange={(value) => onSetScaleMode(value as ScaleMode)}
          placeholder={labels.chooseMode}
          options={[
            { value: 'adaptive', label: labels.adaptiveMode },
            { value: 'percentage', label: labels.percentageMode },
            { value: 'fixed', label: labels.fixedMode },
          ]}
        />
        <div className="text-xs text-gray-500">
          {scaleMode === 'percentage' && labels.percentageHelp}
          {scaleMode === 'fixed' && labels.fixedHelp}
        </div>
      </div>

      {/* 比例控制 */}
      {scaleMode === 'percentage' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>{labels.watermarkRatio}</Label>
            <div className="flex items-center space-x-2">
              <Input
                aria-label={labels.watermarkRatio}
                type="number"
                value={(adaptive.scaleRatio * 100).toFixed(1)}
                onChange={(e) => {
                  const value = Math.max(0.1, Math.min(100, parseFloat(e.target.value) || 0.1));
                  onUpdateAdaptive({ scaleRatio: value / 100 });
                }}
                className="w-16 px-2 py-1 text-sm border rounded"
                min="0.1"
                max="100"
                step="0.1"
              />
              <span className="text-sm text-gray-500">%</span>
            </div>
          </div>
          <Slider
            aria-label={labels.watermarkRatio}
            value={[adaptive.scaleRatio * 100]}
            onValueChange={(value) => onUpdateAdaptive({ scaleRatio: value[0] / 100 })}
            min={0.1}
            max={100}
            step={0.1}
            className="w-full"
          />
          <div className="text-xs text-gray-500">{labels.ratioHelp}</div>
        </div>
      )}

      {/* 字体大小 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>{labels.fontSize}</Label>
          <div className="flex items-center space-x-2">
            <Input
              aria-label={labels.fontSize}
              type="number"
              value={textStyle?.fontSize || 24}
              onChange={(e) => {
                const value = Math.max(8, Math.min(200, parseInt(e.target.value, 10) || 24));
                onUpdateTextStyle({ fontSize: value });
              }}
              className="w-16 px-2 py-1 text-sm border rounded"
              min="8"
              max="200"
              disabled={scaleMode === 'percentage'}
            />
            <span className="text-sm text-gray-500">px</span>
          </div>
        </div>
        <Slider
          aria-label={labels.fontSize}
          value={[textStyle?.fontSize || 24]}
          onValueChange={(value) => onUpdateTextStyle({ fontSize: value[0] })}
          min={8}
          max={200}
          step={1}
          className="w-full"
          disabled={scaleMode === 'percentage'}
        />
        {scaleMode === 'percentage' && (
          <div className="text-xs text-gray-500">{labels.percentageFontHelp}</div>
        )}
      </div>

      {/* 颜色选择 */}
      <div className="space-y-2">
        <Label htmlFor="watermark-color">{labels.color}</Label>
        <div className="flex items-center space-x-2">
          <ColorPicker
            value={textStyle?.color || '#000000'}
            onChange={(_, hex) => onUpdateTextStyle({ color: hex })}
            disabledAlpha
          >
            <Button id="watermark-color" variant="outline" size="icon" title={labels.color} aria-label={labels.color}>
              <span className="color-swatch" style={{ backgroundColor: textStyle?.color || '#000000' }} />
            </Button>
          </ColorPicker>
          <Input
            aria-label={labels.color}
            type="text"
            value={textStyle?.color || '#000000'}
            onChange={(e) => onUpdateTextStyle({ color: e.target.value })}
            className="flex-1"
            placeholder="#000000"
          />
        </div>
      </div>

      {/* 透明度 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>{labels.opacity}</Label>
          <div className="flex items-center space-x-2">
            <Input
              aria-label={labels.opacity}
              type="number"
              value={Math.round((textStyle?.opacity ?? 0.5) * 100)}
              onChange={(e) => {
                const value = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
                onUpdateTextStyle({ opacity: value / 100 });
              }}
              className="w-16 px-2 py-1 text-sm border rounded"
              min="0"
              max="100"
            />
            <span className="text-sm text-gray-500">%</span>
          </div>
        </div>
        <Slider
          aria-label={labels.opacity}
          value={[Math.round((textStyle?.opacity ?? 0.5) * 100)]}
          onValueChange={(value) => onUpdateTextStyle({ opacity: value[0] / 100 })}
          min={0}
          max={100}
          step={1}
          className="w-full"
        />
      </div>

      {/* 旋转与描边 */}
      <Disclosure title={<>{workspace.appearance}</>} className="tool-disclosure">
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{labels.rotation}</Label>
              <div className="flex items-center space-x-2">
                <Input
                  aria-label={labels.rotation}
                  type="number"
                  value={textStyle?.rotation || 0}
                  onChange={(e) => {
                    const value = Math.max(-180, Math.min(180, parseInt(e.target.value, 10) || 0));
                    onUpdateTextStyle({ rotation: value });
                  }}
                  className="w-16 px-2 py-1 text-sm border rounded"
                  min="-180"
                  max="180"
                />
                <span className="text-sm text-gray-500">°</span>
              </div>
            </div>
            <Slider
              aria-label={labels.rotation}
              value={[textStyle?.rotation || 0]}
              onValueChange={(value) => onUpdateTextStyle({ rotation: value[0] })}
              min={-180}
              max={180}
              step={1}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{labels.strokeWidth}</Label>
              <div className="flex items-center space-x-2">
                <Input
                  aria-label={labels.strokeWidth}
                  type="number"
                  value={Math.round(strokeWidthRatio * 100 * 10) / 10}
                  onChange={(e) => {
                    const pct = Math.max(0, Math.min(20, parseFloat(e.target.value) || 0));
                    onUpdateTextStyle({
                      stroke: {
                        ...textStyle?.stroke,
                        color: strokeColor,
                        width: pct > 0 ? Math.max(strokeWidth, 1) : 0,
                        widthRatio: pct / 100,
                      },
                    });
                  }}
                  className="w-16 px-2 py-1 text-sm border rounded"
                  min="0"
                  max="20"
                />
                <span className="text-sm text-gray-500">%</span>
              </div>
            </div>
            <Slider
              aria-label={labels.strokeWidth}
              value={[Math.round(strokeWidthRatio * 100)]}
              onValueChange={(value) =>
                onUpdateTextStyle({
                  stroke: {
                    ...textStyle?.stroke,
                    color: strokeColor,
                    width: value[0] > 0 ? Math.max(strokeWidth, 1) : 0,
                    widthRatio: value[0] / 100,
                  },
                })
              }
              min={0}
              max={20}
              step={1}
              className="w-full"
            />
          </div>

          {/* 按实际描边比例控制颜色选择器的显示 */}
          {strokeWidthRatio > 0 && (
            <div className="space-y-2">
              <Label htmlFor="stroke-color">{labels.strokeColor}</Label>
              <div className="flex items-center space-x-2">
                <ColorPicker
                  value={strokeColor}
                  onChange={(_, hex) =>
                    onUpdateTextStyle({
                      stroke: {
                        ...textStyle?.stroke,
                        width: Math.max(strokeWidth, 1),
                        widthRatio: strokeWidthRatio,
                        color: hex,
                      },
                    })
                  }
                  disabledAlpha
                >
                  <Button id="stroke-color" variant="outline" size="icon" title={labels.strokeColor} aria-label={labels.strokeColor}>
                    <span className="color-swatch" style={{ backgroundColor: strokeColor }} />
                  </Button>
                </ColorPicker>
                <Input
                  aria-label={labels.strokeColor}
                  type="text"
                  value={strokeColor}
                  onChange={(e) =>
                    onUpdateTextStyle({
                      stroke: {
                        ...textStyle?.stroke,
                        width: Math.max(strokeWidth, 1),
                        widthRatio: strokeWidthRatio,
                        color: e.target.value,
                      },
                    })
                  }
                  className="flex-1"
                  placeholder="#ffffff"
                />
              </div>
            </div>
          )}
        </div>
      </Disclosure>
    </div>
  );
}
