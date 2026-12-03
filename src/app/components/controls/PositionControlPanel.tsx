'use client';

import React from 'react';
import { Disclosure } from '@/components/ui/disclosure';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import {
  ArrowUpLeft,
  ArrowUp,
  ArrowUpRight,
  ArrowLeft,
  Dot,
  ArrowRight,
  ArrowDownLeft,
  ArrowDown,
  ArrowDownRight,
} from 'lucide-react';
import type { PositionConfig, WatermarkPosition } from '@/app/types';
import type { getCopy } from '@/app/lib/i18n';

type Labels = ReturnType<typeof getCopy>['watermarkControls'];

const POSITION_GRID: WatermarkPosition[] = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'middle-center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];

const POSITION_ICONS = [
  ArrowUpLeft, ArrowUp, ArrowUpRight,
  ArrowLeft, Dot, ArrowRight,
  ArrowDownLeft, ArrowDown, ArrowDownRight,
];

interface PositionControlPanelProps {
  positionConfig: PositionConfig;
  labels: Labels;
  onSelectPosition: (position: WatermarkPosition) => void;
  onUpdatePosition: (updates: Partial<PositionConfig>) => void;
}

export function PositionControlPanel({
  positionConfig,
  labels,
  onSelectPosition,
  onUpdatePosition,
}: PositionControlPanelProps) {
  return (
    <>
      <div className="space-y-2">
        <Label>{labels.position}</Label>
        <div className="tool-position-grid">
          {POSITION_GRID.map((position, index) => {
            const Icon = POSITION_ICONS[index];
            const positionLabel = labels.positions[position];
            return (
              <Button
                key={position}
                variant={positionConfig.position === position ? 'default' : 'outline'}
                size="sm"
                className="aspect-square p-0"
                onClick={() => onSelectPosition(position)}
                title={positionLabel}
                aria-label={positionLabel}
                aria-pressed={positionConfig.position === position}
              >
                <Icon className="size-4" />
              </Button>
            );
          })}
        </div>
      </div>

      <Disclosure title={<>{labels.fineTune}</>} className="tool-disclosure">
        <div className="space-y-3">
          <div className="text-xs text-gray-500 mb-2">{labels.fineTuneHelp}</div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-muted-foreground">{labels.horizontalOffset}</Label>
              <div className="flex items-center space-x-2">
                <Input
                  aria-label={labels.horizontalOffset}
                  type="number"
                  value={((positionConfig.offsetX || 0) / 10).toFixed(1)}
                  onChange={(e) => {
                    const percentValue = Math.max(-50, Math.min(50, parseFloat(e.target.value) || 0));
                    onUpdatePosition({ offsetX: percentValue * 10 });
                  }}
                  className="w-16 px-2 py-1 text-sm border rounded"
                  min="-50"
                  max="50"
                  step="0.1"
                />
                <span className="text-sm text-gray-500">%</span>
              </div>
            </div>
            <Slider
              aria-label={labels.horizontalOffset}
              value={[(positionConfig.offsetX || 0) / 10]}
              onValueChange={(value) => onUpdatePosition({ offsetX: value[0] * 10 })}
              min={-50}
              max={50}
              step={0.1}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-muted-foreground">{labels.verticalOffset}</Label>
              <div className="flex items-center space-x-2">
                <Input
                  aria-label={labels.verticalOffset}
                  type="number"
                  value={((positionConfig.offsetY || 0) / 10).toFixed(1)}
                  onChange={(e) => {
                    const percentValue = Math.max(-50, Math.min(50, parseFloat(e.target.value) || 0));
                    onUpdatePosition({ offsetY: percentValue * 10 });
                  }}
                  className="w-16 px-2 py-1 text-sm border rounded"
                  min="-50"
                  max="50"
                  step="0.1"
                />
                <span className="text-sm text-gray-500">%</span>
              </div>
            </div>
            <Slider
              aria-label={labels.verticalOffset}
              value={[(positionConfig.offsetY || 0) / 10]}
              onValueChange={(value) => onUpdatePosition({ offsetY: value[0] * 10 })}
              min={-50}
              max={50}
              step={0.1}
              className="w-full"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => onUpdatePosition({ offsetX: 0, offsetY: 0 })}
          >
            {labels.resetOffset}
          </Button>
        </div>
      </Disclosure>
    </>
  );
}
