import { CompressWorkspace } from '../../compress/CompressWorkspace';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { getCopy } from '@/app/lib/i18n';

export default function EnglishCompressPage() {
  const copy = getCopy('en').compress.page;

  return (
    <div className="flex flex-col min-w-0">
      <h1 className="sr-only">{copy.srTitle}</h1>
      <CompressWorkspace locale="en" />
      <ToolGeoSection locale="en" tool="compress" />
    </div>
  );
}
