import type { Metadata } from 'next';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { OG_IMAGE_URL, SITE_URL } from '@/app/lib/site';
import { ToolGeoSection } from '@/components/ToolGeoSection';
import { ConvertWorkspace } from './ConvertWorkspace';

type BatchTool = 'convert' | 'resize';

export function convertMetadata(locale: Locale, tool: BatchTool = 'convert'): Metadata {
  const { seoTitle: title, geo } = getCopy(locale)[tool];
  const description = geo.paragraphs[0];
  const languages = { 'zh-CN': SITE_URL + '/' + tool, en: SITE_URL + '/en/' + tool };
  const url = locale === 'en' ? languages.en : languages['zh-CN'];
  return {
    title, description, alternates: { canonical: url, languages },
    openGraph: { title, description, url, type: 'website', images: [OG_IMAGE_URL], locale: locale === 'en' ? 'en_US' : 'zh_CN' },
    twitter: { title, description, card: 'summary_large_image', images: [OG_IMAGE_URL] },
  };
}

export function ConvertPage({ locale, tool = 'convert' }: { locale: Locale; tool?: BatchTool }) {
  return <div className="flex flex-col min-w-0">
    <h1 className="sr-only">{getCopy(locale)[tool].seoTitle}</h1>
    <ConvertWorkspace locale={locale} tool={tool} />
    <ToolGeoSection locale={locale} tool={tool} />
  </div>;
}
