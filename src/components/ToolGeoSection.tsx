import { Disclosure } from '@/components/ui/disclosure';
import { getCopy, type Locale } from '@/app/lib/i18n';
import { GITHUB_URL, SITE_URL } from '@/app/lib/site';

export type ToolKind = 'watermark' | 'compress' | 'metadata';

function getToolRoutePath(tool: ToolKind, locale: Locale): string {
  const prefix = locale === 'en' ? '/en' : '';
  if (tool === 'compress') return `${prefix}/compress`;
  if (tool === 'metadata') return `${prefix}/metadata`;
  return prefix || '/';
}

/**
 * 服务端渲染的工具说明、特性与 FAQ 区块，按当前路由语言与工具类型输出精确的结构化数据。
 */
export function ToolGeoSection({ locale, tool }: { locale: Locale; tool: ToolKind }) {
  const allCopy = getCopy(locale);
  const copy =
    tool === 'compress'
      ? allCopy.compress.geo
      : tool === 'metadata'
        ? allCopy.metadata.geo
        : allCopy.home.geo;

  const routePath = getToolRoutePath(tool, locale);
  const pageUrl = routePath === '/' ? SITE_URL : `${SITE_URL}${routePath}`;

  const appJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: copy.heading,
    description: copy.paragraphs[0],
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Web Browser',
    inLanguage: locale === 'en' ? 'en' : 'zh-CN',
    url: pageUrl,
    sameAs: GITHUB_URL,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: locale === 'en' ? 'USD' : 'CNY',
      availability: 'https://schema.org/InStock',
    },
    featureList: copy.features.map((item) => item.title),
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: copy.faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  return (
    <section className="border-t bg-muted/20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="mx-auto max-w-5xl px-4 py-10 space-y-8">
        <div className="space-y-3">
          <h2 className="text-2xl font-semibold">{copy.heading}</h2>
          {copy.paragraphs.map((paragraph) => (
            <p key={paragraph} className="text-muted-foreground leading-7">
              {paragraph}
            </p>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {copy.features.map((feature) => (
            <div key={feature.title}>
              <h3 className="font-medium">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground leading-6">
                {feature.description}
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h2 className="text-xl font-semibold">{copy.faqHeading}</h2>
          <div className="divide-y rounded border bg-background">
            {copy.faqs.map((item) => (
              <Disclosure key={item.question} title={<>{item.question}</>} className="faq-collapse">
                <p className="mt-3 text-sm text-muted-foreground leading-6">{item.answer}</p>
              </Disclosure>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
