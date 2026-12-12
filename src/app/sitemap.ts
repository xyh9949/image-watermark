import { MetadataRoute } from 'next';
import { SITE_URL } from './lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  // 两种语言使用同一组工具路径，保证每个条目都有双向的语言链接。
  return ['', '/en'].flatMap(prefix => ['', '/compress', '/convert', '/resize', '/metadata'].map(path => ({
    url: `${SITE_URL}${prefix}${path}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: path ? 0.9 : 1,
    alternates: { languages: { 'zh-CN': SITE_URL + path, en: SITE_URL + '/en' + path } },
  })));
}
