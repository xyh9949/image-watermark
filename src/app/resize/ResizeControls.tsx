import { Input, InputNumber, Segmented, Select, Switch } from 'antd';
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Dot, Link2, Unlink2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { useSessionField } from '@/app/lib/stores/toolSession';
import type { ConversionSettings } from '@/app/lib/conversion/formats';
import type { ResizeOptions } from '@/app/lib/resize/geometry';
import { ConversionControls } from '@/app/convert/ConversionControls';

const presets = [[800, 800], [1600, 1600], [750], [1080, 1080], [1080, 1440], [1920, 1080], [1200, 630]];
const sizes = ['box', 'width', 'height', 'long', 'short', 'percent', 'ratio'] as const;
const arrows = [ArrowUpLeft, ArrowUp, ArrowUpRight, ArrowLeft, Dot, ArrowRight, ArrowDownLeft, ArrowDown, ArrowDownRight];

interface Props {
  locale: Locale;
  settings: ConversionSettings;
  options: ResizeOptions;
  disabled: boolean;
  invalid: boolean;
  namePreview: string;
  onChange: (patch: Partial<ConversionSettings>) => void;
}

export function ResizeControls({ locale, settings, options, disabled, invalid, namePreview, onChange }: Props) {
  const copy = getCopy(locale).resize;
  const [template, setTemplate] = useSessionField('resizeTemplate');
  const { sizing, mode, width, height, lockedRatio, percent, ratioWidth, ratioHeight, anchor, enlarge, transparent } = options;
  const box = sizing === 'box';
  const byRatio = sizing === 'ratio';
  const preset = presets.findIndex(([w, h]) => w === width && (h ? box && h === height : sizing === 'width'));
  const update = (patch: Partial<ResizeOptions>) => onChange({ resize: { ...options, ...patch } });

  // 锁定的是一批图片共享的目标框比例。每张原图始终等比缩放，不做拉伸。
  function changeSide(axis: 'width' | 'height', value: number | null) {
    const patch: Partial<ResizeOptions> = { [axis]: value };
    if (lockedRatio && box && value && value > 0) {
      if (axis === 'width') patch.height = Math.max(1, Math.round(value / lockedRatio));
      else patch.width = Math.max(1, Math.round(value * lockedRatio));
    }
    update(patch);
  }

  const input = (label: string, value: number | null, onChange: (n: number | null) => void, suffix = 'px') =>
    <InputNumber aria-label={label} className="w-full! min-w-0!" disabled={disabled} controls={false}
      status={invalid ? 'error' : undefined} value={value} onChange={onChange} suffix={suffix} />;

  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void) =>
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span><Switch aria-label={label} disabled={disabled} checked={checked} onChange={onChange} />
    </div>;

  return <>
    <div className="space-y-2">
      <div className="font-medium">{copy.preset}</div>
      <Select aria-label={copy.preset} disabled={disabled} value={preset} options={[
        { value: -1, label: copy.custom },
        ...presets.map((pair, i) => ({ value: i, label: copy.presets[i] + ' · ' + pair.join(' × ') + ' px' })),
      ]} onChange={i => {
        if (i === -1) return update({ sizing: 'box', width: null, height: null, lockedRatio: null });
        const [w, h] = presets[i];
        update({ sizing: h ? 'box' : 'width', width: w, height: h ?? height, lockedRatio: null });
      }} />
    </div>
    <div className="space-y-2">
      <div className="font-medium">{copy.sizing}</div>
      <Select aria-label={copy.sizing} disabled={disabled} value={sizing}
        options={sizes.map((value, i) => ({ value, label: copy.sizeModes[i] }))}
        onChange={value => update({ sizing: value, lockedRatio: null })} />
      {box ? <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-1">
        <div><div className="mb-1 text-xs text-muted-foreground">{copy.width}</div>
          {input(copy.width, width, n => changeSide('width', n))}</div>
        <Button size="icon" variant="ghost" aria-pressed={!!lockedRatio} aria-label={lockedRatio ? copy.unlock : copy.lock}
          title={lockedRatio ? copy.unlock : copy.lock} disabled={disabled || (!lockedRatio && invalid)}
          onClick={() => update({ lockedRatio: lockedRatio ? null : width! / height! })}>
          {lockedRatio ? <Link2 size={16} /> : <Unlink2 size={16} />}
        </Button>
        <div><div className="mb-1 text-xs text-muted-foreground">{copy.height}</div>
          {input(copy.height, height, n => changeSide('height', n))}</div>
      </div> : byRatio ? <>
        <Segmented block aria-label={copy.numericRatio} disabled={disabled} options={['1:1', '3:4', '4:3', '16:9']}
          value={ratioWidth + ':' + ratioHeight} onChange={value => {
            const [w, h] = String(value).split(':').map(Number);
            update({ ratioWidth: w, ratioHeight: h });
          }} />
        <div className="flex items-center gap-2">
          {input(copy.width, ratioWidth, ratioWidth => update({ ratioWidth }), '')}
          <span>:</span>
          {input(copy.height, ratioHeight, ratioHeight => update({ ratioHeight }), '')}
        </div>
      </> : sizing === 'percent' ? <>
        <Segmented block disabled={disabled} aria-label={copy.percent} options={[25, 50, 75, 100].map(value => ({ value, label: value + '%' }))}
          value={percent ?? 0} onChange={percent => update({ percent })} />
        {input(copy.percent, percent, percent => update({ percent }), '%')}
      </> : sizing === 'height' ? input(copy.height, height, n => changeSide('height', n))
        : input(copy[sizing], width, n => changeSide('width', n))}
      {invalid && <p role="alert" className="text-xs text-destructive">{copy.errors.dimensions}</p>}
      {!invalid && sizing === 'percent' && Number(percent) > 100 && !enlarge &&
        <p role="alert" className="text-xs text-destructive">{copy.errors.small}</p>}
    </div>
    {box && <div className="space-y-2">
      <div className="font-medium">{copy.mode}</div>
      <Segmented block disabled={disabled} aria-label={copy.mode} value={mode}
        options={(['fit', 'crop', 'pad'] as const).map(value => ({ value, label: copy[value] }))}
        onChange={mode => update({ mode })} />
    </div>}
    {(byRatio || (box && mode !== 'fit')) && <div className="flex items-center justify-between gap-3">
      <span className="font-medium">{copy.anchor}</span>
      <div role="group" aria-label={copy.anchor} className="grid grid-cols-3 gap-1">
        {arrows.map((Icon, i) => <Button key={i} disabled={disabled} variant={i === anchor ? 'default' : 'outline'}
          size="icon" title={copy.anchors[i]} aria-label={copy.anchors[i]} aria-pressed={i === anchor} onClick={() => update({ anchor: i })}>
          <Icon size={17} />
        </Button>)}
      </div>
    </div>}
    {!byRatio && toggle(copy.enlarge, enlarge, enlarge => update({ enlarge }))}
    {box && mode === 'pad' && settings.format !== 'JPG' &&
      toggle(copy.transparent, transparent, transparent => update({ transparent }))}
    <ConversionControls locale={locale} settings={settings} disabled={disabled} onChange={onChange} hasSvg={false} invalidWidth={false} />
    <div className="space-y-2">
      <label className="font-medium" htmlFor="resize-template">{copy.template}</label>
      <Input id="resize-template" disabled={disabled} value={template} maxLength={120}
        status={namePreview ? undefined : 'error'} onChange={event => setTemplate(event.target.value)} />
      <div className="flex flex-wrap gap-1">
        {['{name}', '{index:03}', '{date}'].map(token => <Button key={token} size="sm" variant="ghost"
          disabled={disabled || template.length + token.length > 120} onClick={() => setTemplate(template + token)}>{token}</Button>)}
      </div>
      <p className={namePreview ? 'break-all text-xs text-muted-foreground' : 'text-xs text-destructive'}>
        {namePreview || copy.noName}
      </p>
    </div>
  </>;
}
