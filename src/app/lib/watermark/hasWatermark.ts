import type { WatermarkConfig } from '@/app/types';

// 普通与平铺模式都必须有实际内容，不能把空白图层当作成功的水印。
export function hasWatermark(config: WatermarkConfig): boolean {
  if (!config.enabled) return false;
  if (config.type === 'image') return !!config.imageStyle?.imageUrl;
  if (config.type === 'text') return !!config.textStyle?.content.trim();
  const tile = config.fullscreenStyle;
  return tile?.mode === 'image' ? !!tile.imageUrl : !!tile?.content.trim();
}
