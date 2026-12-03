'use client';

/* eslint-disable @next/next/no-img-element -- Local object URL previews cannot be optimized by next/image. */

import { useEffect, useState } from 'react';

interface ObjectUrlImageProps {
  file: Blob;
  alt: string;
  className?: string;
}

/**
 * 安全管理本地 Blob Object URL 生命周期的预览组件（在 effect 中创建与销毁，避免并发渲染泄漏）。
 */
export function ObjectUrlImage({ file, alt, className }: ObjectUrlImageProps) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Object URL 必须在副作用中创建并由清理函数释放
    setUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  if (!url) {
    return <div className={className} aria-hidden="true" />;
  }

  return <img src={url} alt={alt} className={className} />;
}
