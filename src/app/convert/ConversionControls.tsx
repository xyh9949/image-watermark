import { ColorPicker, InputNumber, Segmented, Slider } from 'antd';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { outputTypes, type ConversionSettings, type OutputFormat } from '@/app/lib/conversion/formats';

interface Props {
  locale: Locale;
  settings: ConversionSettings;
  disabled: boolean;
  hasSvg: boolean;
  invalidWidth: boolean;
  onChange: (patch: Partial<ConversionSettings>) => void;
}

export function ConversionControls({ locale, settings, disabled, hasSvg, invalidWidth, onChange }: Props) {
  const copy = getCopy(locale).convert;
  const { format, background, quality, svgWidth, resize } = settings;
  const padding = resize?.sizing === 'box' && resize.mode === 'pad';
  const needsColor = format === 'JPG' || (padding && !resize.transparent);
  const backgroundLabel = padding ? getCopy(locale).resize.fill : copy.background;

  return <>
    <div className="space-y-3">
      <div id="output-format" className="font-medium">{copy.output}</div>
      <Segmented<OutputFormat> block disabled={disabled} aria-labelledby="output-format" value={format}
        options={Object.keys(outputTypes) as OutputFormat[]} onChange={format => onChange({ format })} />
      {!needsColor && <p className="text-xs text-muted-foreground">
        {format === 'PNG' ? copy.lossless + ' · ' : ''}{copy.alpha}
      </p>}
    </div>
    {format !== 'PNG' && <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="convert-quality" className="font-medium">{copy.quality}</label>
        <InputNumber id="convert-quality" min={1} max={100} precision={0} value={quality} disabled={disabled}
          onChange={value => { if (value !== null && value >= 1 && value <= 100) onChange({ quality: value }); }} />
      </div>
      <Slider min={1} max={100} disabled={disabled} value={quality} ariaLabelForHandle={copy.quality}
        onChange={quality => onChange({ quality })} />
    </div>}
    {needsColor && <div className="flex items-center justify-between gap-2">
      <span className="font-medium">{backgroundLabel}</span>
      <ColorPicker disabledAlpha disabled={disabled} format="hex" showText value={background}
        presets={[{ label: backgroundLabel, colors: ['#ffffff', '#f5f5f5', '#000000', '#1677ff'] }]}
        onChange={color => onChange({ background: color.toHexString() })} />
    </div>}
    {hasSvg && <div className="space-y-2">
      <label className="font-medium" htmlFor="svg-width">{copy.svgWidth}</label>
      <InputNumber id="svg-width" className="w-full!" value={svgWidth} disabled={disabled} placeholder={copy.auto}
        status={invalidWidth ? 'error' : undefined} suffix="px" onChange={svgWidth => onChange({ svgWidth })} />
      <p className={invalidWidth ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
        {invalidWidth ? copy.invalidWidth : copy.ratio}
      </p>
    </div>}
  </>;
}
