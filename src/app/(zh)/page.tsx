import { WatermarkWorkspace } from '@/app/WatermarkWorkspace';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { getCopy } from '@/app/lib/i18n';

export default function HomePage() {
  const copy = getCopy('zh').home;

  return (
    <div className="flex flex-col min-w-0">
      <h1 className="sr-only">{copy.srTitle}</h1>
      <WatermarkWorkspace locale="zh" />
      <ToolGeoSection locale="zh" tool="watermark" />
    </div>
  );
}
