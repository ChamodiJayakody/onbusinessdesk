/**
 * Where a business's logo is served from. The logo lives in the database, but pages only carry this
 * short URL (not the image), so switching businesses doesn't send every logo with every page.
 * `version` changes when the logo changes (see loadWorkspace), so browsers can cache each version.
 */
export function logoUrl(orgId: string, version: string | null): string | null {
  return version ? `/api/logo/${orgId}?v=${version}` : null;
}
