import type { NextConfig } from "next";
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// 内容变化时自动更换 URL；只有哈希地址使用长期缓存，旧客户端仍可访问原地址。
const wasmHash = createHash('sha256').update(readFileSync('public/zeroperl.wasm')).digest('hex').slice(0, 16);
const wasmUrl = `/metadata-engine/zeroperl-${wasmHash}.wasm`;

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_METADATA_WASM_URL: wasmUrl },

  async rewrites() {
    return [{ source: wasmUrl, destination: '/zeroperl.wasm' }];
  },

  images: {
    formats: ["image/webp", "image/avif"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60,
  },

  experimental: {
    // 曾复用旧的全局 CSS；生产构建重新编译，避免上传区域样式漏更新。
    turbopackFileSystemCacheForBuild: false,
    optimizePackageImports: ["lucide-react", "antd"],
  },

  compress: true,
  poweredByHeader: false,

  async redirects() {
    return [
      {
        source: "/home",
        destination: "/",
        permanent: true,
      },
    ];
  },

  async headers() {
    const contentSecurityPolicy = [
      "default-src 'self'",
      // 允许 Next.js 内联引导脚本及本地压缩/EXIF WASM 引擎编译执行
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' data: blob:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");

    const securityHeaders = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      },
      {
        key: "Content-Security-Policy",
        value: contentSecurityPolicy,
      },
    ];

    return [
      {
        source: wasmUrl,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: "/api/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store",
          },
          ...securityHeaders,
        ],
      },
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
