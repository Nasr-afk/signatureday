/** Some CDNs store HEIC under .heic but also serve a JPEG at the same path with .jpg */
export function heicUrlTryJpegExtension(url?: string): string | undefined {
  if (!url) return url;
  const qIndex = url.indexOf('?');
  const base = qIndex >= 0 ? url.slice(0, qIndex) : url;
  const query = qIndex >= 0 ? url.slice(qIndex) : '';

  if (!/\.(heic|heif)$/i.test(base)) return url;
  return base.replace(/\.(heic|heif)$/i, '.jpg') + query;
}
