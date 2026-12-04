/** My profile photo's URL; `version` changes with the photo (see loadWorkspace). */
export function avatarUrl(version: string | null): string | null {
  return version ? `/api/avatar?v=${version}` : null;
}
