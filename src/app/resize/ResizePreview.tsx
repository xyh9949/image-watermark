import { Alert, Segmented, Spin } from 'antd';
import { useEffect, useState } from 'react';
import { ObjectUrlImage } from '@/components/ObjectUrlImage';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { createConverter } from '@/app/lib/conversion/conversion';
import type { ConversionResult, ConversionSettings } from '@/app/lib/conversion/formats';
import { layoutFor, type ResizeOptions } from '@/app/lib/resize/geometry';

interface Props {
  file: File;
  result?: Extract<ConversionResult, { blob: Blob }>;
  options: ResizeOptions;
  settings: ConversionSettings;
  locale: Locale;
}

// 只解码当前文件。已有成品时直接预览真实像素，切回原图才需要缩略图。
export function ResizePreview({ file, result, options, settings, locale }: Props) {
  const copy = getCopy(locale).resize;
  const [thumbnail, setThumbnail] = useState<ConversionResult>();
  const [original, setOriginal] = useState(false);
  const source = original ? thumbnail : result ?? thumbnail;
  useEffect(() => {
    if (source) return;
    const controller = new AbortController();
    const load = createConverter(controller.signal);
    load(file).then(value => {
      if (!controller.signal.aborted) setThumbnail(value);
    }).catch(() => {
      if (!controller.signal.aborted) setThumbnail({ error: 'failed' });
    }).finally(() => controller.abort());
    return () => controller.abort();
  }, [file, source]);

  if (!source) return <Spin />;
  if ('error' in source) return <Alert type="error" showIcon title={copy.errors[source.error]} />;
  const { sourceWidth: w, sourceHeight: h } = source;
  const layout = layoutFor(w, h, options);
  if (typeof layout === 'string') return <Alert type="warning" showIcon title={copy.errors[layout]} />;
  const { width, height, sx, sy, sw, sh, dx, dy, dw, dh } = layout;
  const ratio = original ? w / h : width / height;
  const opaque = settings.format === 'JPG' || (options.sizing === 'box' && options.mode === 'pad' && !options.transparent);

  // 用与导出相同的裁切和绘制矩形映射到预览框，不对整张原图反复编码。
  const imagePosition = original || result ? { inset: 0 } : {
    width: (w / sw * dw / width * 100) + '%', height: (h / sh * dh / height * 100) + '%',
    left: ((dx - sx * dw / sw) / width * 100) + '%', top: ((dy - sy * dh / sh) / height * 100) + '%',
  };
  return <div className="absolute inset-4 flex flex-col items-center gap-3">
    <Segmented aria-label={copy.preview} options={[copy.before, copy.after]}
      value={original ? copy.before : copy.after} onChange={label => setOriginal(label === copy.before)} />
    <div className="resize-viewport">
      <div className="resize-frame" style={{
        width: 'min(100cqw, ' + ratio * 100 + 'cqh)', aspectRatio: ratio,
        background: !original && !result && opaque ? settings.background : undefined,
      }}>
        <div className="absolute" style={imagePosition}>
          <ObjectUrlImage file={source.blob} alt={file.name} className="block size-full" />
        </div>
      </div>
    </div>
    <div className="text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
      {w} × {h} → <strong className="text-foreground">{width} × {height} px</strong>
      {layout.limited && <span> · {copy.limited}</span>}
    </div>
  </div>;
}
