'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Modal, Segmented, Slider, Spin } from 'antd';
import { ChevronsLeftRight, Download } from 'lucide-react';
import { ObjectUrlImage } from '@/components/ObjectUrlImage';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { formatFileSize } from '@/app/lib/utils/fileHelpers';

type Dimensions = { width: number; height: number };

interface CompareProps {
  original: File;
  output: File;
  locale: Locale;
  onClose: () => void;
  onDownload: () => void;
}

export default function ComparePreview({ original, output, locale, onClose, onDownload }: CompareProps) {
  const labels = getCopy(locale).compress.results;
  const [before, setBefore] = useState<Dimensions>();
  const [after, setAfter] = useState<Dimensions>();
  const [position, setPosition] = useState(50);
  const [zoom, setZoom] = useState<'fit' | 'actual'>('fit');
  const viewport = useRef<HTMLDivElement>(null);
  const ready = before && after;
  const saved = (1 - output.size / original.size) * 100;

  // 100% 以原图像素为坐标系。只在切换时居中，拖分隔线不能改变观察区域。
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
    element.style.setProperty('--scroll-x', `${element.scrollLeft}px`);
  }, [zoom]);
  // 分隔线绑定可视区宽度，裁切点还需包含横向滚动的像素偏移。
  const split = `calc(${position}cqw + var(--scroll-x, 0px))`;

  const details = (label: string, file: File, dims?: Dimensions) => (
    <div>
      <div className="font-medium">{label}</div>
      <div className="text-xs text-muted-foreground tabular-nums">
        {formatFileSize(file.size)}{dims && <span className="inline-block"> · {dims.width} × {dims.height}</span>}
      </div>
    </div>
  );

  return (
    <Modal open centered width={960} onCancel={onClose} footer={null}
      title={<div className="truncate pr-8" title={original.name}>{original.name}</div>}>
      <div className="my-4 flex items-start justify-between gap-2">
        {details(labels.original, original, before)}
        <div className="text-right">{details(labels.compressed, output, after)}</div>
      </div>
      <Spin spinning={!ready}>
        <div className="compare-window">
          {/* 两层分别裁切，透明像素不得透出另一侧的原图。滑块命中区贯穿画面高度。 */}
          <div className="compare-frame" data-actual={zoom === 'actual' || undefined} style={{
            width: before && zoom === 'fit' ? `min(100%, ${before.width}px, ${54 * before.width / before.height}dvh)`
              : before ? `min(100%, ${before.width}px)` : '100%',
          }}>
            <div ref={viewport} className="compare-scroll"
              onScroll={({ currentTarget }) => currentTarget.style.setProperty('--scroll-x', `${currentTarget.scrollLeft}px`)}>
              <div className="relative" style={before ? {
                width: zoom === 'fit' ? '100%' : before.width, aspectRatio: `${before.width} / ${before.height}`,
              } : { height: 120 }}>
                <div className="absolute inset-0" style={{ clipPath: `inset(0 calc(100% - ${split}) 0 0)` }}>
                  <ObjectUrlImage file={original} alt={labels.original} onDimensions={(width, height) => setBefore({ width, height })} />
                </div>
                <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split})` }}>
                  <ObjectUrlImage file={output} alt={labels.compressed} onDimensions={(width, height) => setAfter({ width, height })} />
                </div>
              </div>
            </div>
            <Slider ariaLabelForHandle={labels.divider} value={position} onChange={setPosition}
              tooltip={{ open: false }} disabled={!ready}
              styles={{ rail: { opacity: 0 }, track: { opacity: 0 },
                handle: { width: 42, height: '100%', top: 0, margin: 0, opacity: 0 } }} />
            <div className="compare-line" style={{ left: `${position}%` }} aria-hidden="true">
              <span className="compare-grip"><ChevronsLeftRight size={20} /></span>
            </div>
          </div>
        </div>
      </Spin>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented<'fit' | 'actual'> value={zoom} onChange={setZoom} disabled={!ready} aria-label={labels.zoom}
          options={[{ value: 'fit', label: labels.fit }, { value: 'actual', label: '100%' }]} />
        <div className="flex items-center gap-3">
          <span className="text-primary text-sm tabular-nums">{labels.saved} {saved.toFixed(1)}%</span>
          <Button type="primary" aria-label={labels.download} title={labels.download}
            icon={<Download size={16} />} onClick={onDownload} />
        </div>
      </div>
    </Modal>
  );
}
