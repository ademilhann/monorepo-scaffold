export type Release = { readonly version: string; readonly updates: number };

export const releaseName = ({ version, updates }: Release): string =>
  updates === 0 ? version : `${version} (update ${updates})`;
