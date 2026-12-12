import { CompressWorkspace } from '@/app/compress/CompressWorkspace';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { getCopy } from '@/app/lib/i18n';

export default function CompressPage() {
  const copy = getCopy('zh').compress.page;

  return (
    <div className="flex flex-col min-w-0">
      <h1 className="sr-only">{copy.srTitle}</h1>
      <CompressWorkspace locale="zh" />
      <ToolGeoSection locale="zh" tool="compress" />
    </div>
  );
}
