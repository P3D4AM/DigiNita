/** آیا تصویر ریموت است؟ — next/image بدون remotePatterns برای تصاویر ریموت باید unoptimized باشد */
export function isRemoteImage(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

/** URL بهینه برای preload: تصاویر محلی از مسیر بهینه‌ساز next/image می‌گذریم، ریموت خام */
export function preloadUrl(src: string, width = 128): string {
  if (isRemoteImage(src)) return src;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}
