// Single source of truth for where signature images live.
//
// Signatures travel into recipients' inboxes, so their <img src> must be
// ABSOLUTE https URLs (relative paths would break once pasted). The render
// step replaces the {{assetBase}} token in templates with the value below.
//
// This is the folder that holds the image files themselves (no trailing slash).
// The files there must stay public and keep their names, because sent emails
// keep pointing at them. New or changed images must be uploaded there; the
// copies in /assets/ are not what recipients see.
//
// Leave it BLANK to load images from the /assets/ folder next to the app.
export const ASSET_BASE_URL = 'https://assets.geradovana.lt/files/uploaded/rte/Signatures';

// Resolves the effective base URL with no trailing slash.
export function resolveAssetBase() {
  const explicit = ASSET_BASE_URL.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  return new URL('assets', window.location.href).href;
}
