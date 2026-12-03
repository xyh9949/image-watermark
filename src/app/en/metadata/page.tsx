import { MetadataWorkspace } from '../../metadata/MetadataWorkspace';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { getCopy } from '@/app/lib/i18n';

export default function EnglishMetadataPage() {
  const copy = getCopy('en').metadata.page;

  return (
    <div className="flex flex-col min-w-0">
      <h1 className="sr-only">{copy.srTitle}</h1>
      <MetadataWorkspace locale="en" />
      <ToolGeoSection locale="en" tool="metadata" />
    </div>
  );
}
