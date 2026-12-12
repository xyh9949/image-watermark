import type { Metadata } from 'next';
import { OG_IMAGE_URL, SITE_NAME, SITE_URL } from '../lib/site';
import { DocumentLayout } from '../DocumentLayout';

export { viewport } from '../DocumentLayout';

// 基础metadata用于SSR
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "批量图片水印工具 - 免费在线添加文字/图片水印",
  description: "免费的浏览器端批量图片水印工具，支持文字水印、图片水印和全屏平铺水印。图片在本地浏览器处理，不上传服务器，适合摄影、电商、自媒体和设计作品版权保护。",
  keywords: "图片水印,批量处理,在线工具,水印添加,图片处理,版权保护,文字水印,图片水印,免费工具",
  authors: [{ name: "图片水印工具团队" }],
  applicationName: SITE_NAME,
  generator: "Next.js",
  // Open Graph
  openGraph: {
    title: "批量图片水印工具 - 免费在线添加文字/图片水印",
    description: "免费的浏览器端批量图片水印工具，支持文字水印、图片水印和全屏平铺水印。本地处理图片，不上传服务器。",
    url: SITE_URL,
    siteName: SITE_NAME,
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "批量图片水印工具 - 专业的在线图片水印添加工具",
      },
    ],
    locale: "zh_CN",
    type: "website",
  },
  // Twitter Card
  twitter: {
    card: "summary_large_image",
    title: "批量图片水印工具 - 免费在线添加文字/图片水印",
    description: "免费的浏览器端批量图片水印工具，支持文字水印、图片水印和全屏平铺水印。本地处理图片，不上传服务器。",
    images: [OG_IMAGE_URL],
    creator: "@imageWatermark",
    site: "@imageWatermark",
  },
  // Canonical URL
  alternates: {
    canonical: SITE_URL,
    languages: {
      'zh-CN': SITE_URL,
      en: `${SITE_URL}/en`,
    },
  },
};

export default function ChineseLayout({ children }: { children: React.ReactNode }) {
  return <DocumentLayout lang="zh-CN">{children}</DocumentLayout>;
}
