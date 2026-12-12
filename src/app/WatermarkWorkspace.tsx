'use client';

import { useState } from 'react';
import { ToolWorkspace } from '@/components/ToolWorkspace';
import { ImageUpload } from '@/app/components/upload/ImageUpload';
import { LazyWatermarkCanvas } from '@/app/components/editor/LazyWatermarkCanvas';
import { WatermarkControls } from '@/app/components/controls/WatermarkControls';
import { useImageStore } from '@/app/lib/stores';
import { useImageUpload } from '@/app/hooks/useImageUpload';
import { getCopy, type Locale } from '@/app/lib/i18n';

export function WatermarkWorkspace({ locale }: { locale: Locale }) {
  const copy = getCopy(locale).home;
  const count = useImageStore((state) => state.images.length);
  const [processing, setProcessing] = useState(false);
  const upload = useImageUpload(locale, { disabled: processing });

  return (
    <ToolWorkspace
      title={getCopy(locale).workspace.watermarkTitle}
      fileCount={count}
      locale={locale}
      busy={upload.disabled}
      panels={[
        { id: 'upload', label: copy.tabs.upload, content: <ImageUpload locale={locale} upload={upload} /> },
        {
          id: 'edit',
          label: copy.tabs.edit,
          content: <LazyWatermarkCanvas locale={locale} onFiles={upload.handleFilesUpload} disabled={upload.disabled} />,
        },
        { id: 'controls', label: copy.tabs.controls, content: (
          <WatermarkControls locale={locale} isProcessing={processing} setIsProcessing={setProcessing} />
        ) },
      ]}
    />
  );
}
