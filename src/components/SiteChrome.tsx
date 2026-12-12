'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button, Modal, Tag, Tooltip } from 'antd';
import { Github, Globe2, ShieldCheck, Stamp } from 'lucide-react';
import { APP_VERSION, GITHUB_URL } from '@/app/lib/site';
import { getCopy, getHtmlLang, getLanguageHref, getLocaleFromPathname } from '@/app/lib/i18n';
import { hasLocalFiles } from '@/app/lib/stores/toolSession';
import { TopNavigation } from './TopNavigation';

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [modal, modalContext] = Modal.useModal();
  const locale = getLocaleFromPathname(pathname);
  const copy = getCopy(locale).site;
  const workspace = getCopy(locale).workspace;
  const htmlLang = getHtmlLang(locale);
  return (
    <div className="min-h-dvh flex flex-col" lang={htmlLang}>
      {modalContext}
      <header className="site-header">
        <Link href={locale === 'en' ? '/en' : '/'} className="site-brand">
          <span className="brand-mark"><Stamp className="size-4" aria-hidden="true" /></span>
          <span>{copy.brandName}</span><Tag className="site-version">v{APP_VERSION}</Tag>
        </Link>
        <TopNavigation />
        <div className="site-global-actions">
          <span className="local-processing"><ShieldCheck className="size-4" aria-hidden="true" />{workspace.local}</span>
          <Button type="text" href={getLanguageHref(pathname)} className="site-language" aria-label={copy.languageAria}
            onClick={(event) => {
              // 两种语言使用独立静态根布局；跨语言刷新前提醒用户保留本地文件。
              if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              if (!hasLocalFiles()) return;
              event.preventDefault();
              modal.confirm({
                title: copy.languageAria,
                content: copy.languageWarning,
                onOk: () => window.location.assign(getLanguageHref(pathname)),
              });
            }}>
            <Globe2 className="size-4" aria-hidden="true" /><span>{copy.languageLabel}</span>
          </Button>
          <Tooltip title={copy.githubTitle}><Button type="text" href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="site-github"
            aria-label="GitHub" icon={<Github className="size-5" />} /></Tooltip>
        </div>
      </header>
      <main className="flex-1 min-w-0">{children}</main>
      <footer className="border-t px-5 py-4 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{copy.footer}</span>
          <div className="flex items-center gap-5">
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">{copy.openSource}</a>
            <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noopener noreferrer">{copy.feedback}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
