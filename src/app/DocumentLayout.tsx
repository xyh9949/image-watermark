import type { Viewport } from 'next';
import './globals.css';
import { SiteChrome } from '@/components/SiteChrome';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { AntdProvider } from '@/components/AntdProvider';

// Viewport配置
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1.0,
  themeColor: '#ffffff',
  viewportFit: 'cover',
};

export function DocumentLayout({
  lang,
  children,
}: Readonly<{
  lang: 'zh-CN' | 'en';
  children: React.ReactNode;
}>) {
  return (
    <html lang={lang}>
      <body className="font-sans antialiased bg-background text-foreground overflow-x-hidden">
        {/* 兼容性：为不支持的环境提供 crypto.randomUUID polyfill（优先使用 Web Crypto） */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
  try {
    const g = globalThis;
    if (!g.crypto) g.crypto = {};
    if (typeof g.crypto.randomUUID !== 'function') {
      const uuidv4 = () => {
        try {
          if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
            const bytes = new Uint8Array(16);
            g.crypto.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            return hex.slice(0,8) + '-' + hex.slice(8,12) + '-' + hex.slice(12,16) + '-' + hex.slice(16,20) + '-' + hex.slice(20);
          }
        } catch {}
        let ts = Date.now();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const r = (ts + Math.random() * 16) % 16 | 0;
          ts = Math.floor(ts / 16);
          return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        });
      };
      g.crypto.randomUUID = uuidv4;
    }
  } catch {}
})();`
          }}
        />
        <AntdRegistry><AntdProvider><SiteChrome>{children}</SiteChrome></AntdProvider></AntdRegistry>
      </body>
    </html>
  );
}
