/**
 * Where a business's logo is served from. The logo lives in the database, but pages only carry this
 * short URL (not the image), so switching businesses doesn't send every logo with every page.
 * `version` changes when the logo changes (see loadWorkspace), so browsers can cache each version.
 */
export function logoUrl(orgId: string, version: string | null): string | null {
  return version ? `/api/logo/${orgId}?v=${version}` : null;
}

/** Where a client's logo is served from (null when they have none). */
export function contactLogoUrl(contactId: string, version: string | null): string | null {
  return version ? `/api/contact-logo/${contactId}?v=${version}` : null;
}

/** Where a product's picture is served from (null when it has none). */
export function itemImageUrl(itemId: string, version: string | null): string | null {
  return version ? `/api/item-image/${itemId}?v=${version}` : null;
}
