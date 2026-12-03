import { WatermarkWorkspace } from '../WatermarkWorkspace';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { getCopy } from '@/app/lib/i18n';

export default function EnglishHomePage() {
  const copy = getCopy('en').home;

  return (
    <div className="flex flex-col min-w-0">
      <h1 className="sr-only">{copy.srTitle}</h1>
      <WatermarkWorkspace locale="en" />
      <ToolGeoSection locale="en" tool="watermark" />
    </div>
  );
}
