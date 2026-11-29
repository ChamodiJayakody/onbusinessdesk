/**
 * Where a business's logo is served from. The logo lives in the database, but pages only carry this
 * short URL (not the image), so switching businesses doesn't send every logo with every page.
 * The `v` value changes when the logo changes, so browsers can cache each version for good.
 */
export function logoUrl(orgId: string, logoPng: string | null): string | null {
  if (!logoPng) return null;
  let h = 5381;
  for (let i = 0; i < logoPng.length; i += 7) h = ((h << 5) + h + logoPng.charCodeAt(i)) | 0;
  return `/api/logo/${orgId}?v=${(h >>> 0).toString(36)}`;
}
