// Packages the app for hosting on your own web server.
//
//   node tools/build-package.mjs
//
// Output: dist/signature-builder/ (index.html, assets/, README.txt) and the same
// folder zipped as dist/signature-builder.zip. Upload the folder as it is.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSnippet } from './bundle.mjs';

const dist = new URL('../dist/', import.meta.url);
const folder = new URL('signature-builder/', dist);

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>Email Signature Builder</title>
<style>body { margin: 0; background: #edeae4; }</style>
<script>
// Where signature images are loaded from, by everyone who receives an email.
// Leave empty to use the address this page is served from. If that address only
// works inside your network, put a public https address here instead: the
// folder that contains /assets/, for example 'https://example.com/signatures'.
window.SIGNATURE_ASSET_BASE = '';
</script>
</head>
<body>
${buildSnippet("(window.SIGNATURE_ASSET_BASE || '')")}</body>
</html>
`;

const readme = `Email Signature Builder
=======================

Upload this whole folder to a web server and open index.html through its web
address. There is nothing to install or build. Opening the file straight from
your computer will produce signatures with broken images.

IMPORTANT: images in sent emails
--------------------------------
Signatures do not contain their images. Each email loads them from
<address of this folder>/assets/. So that address must:

  1. open for people OUTSIDE your company, without VPN or login;
  2. use https;
  3. stay the same for as long as you want old emails to show images. Do not
     rename or delete files in assets/.

If this site is internal only, publish the assets folder somewhere public and
set SIGNATURE_ASSET_BASE near the top of index.html to that address.

To check: copy a signature, email it to a personal address, and open it on a
phone that is not on the company network.

Notes
-----
- The page's own font loads from Google Fonts. Without access it falls back to
  a system font. Signatures themselves use Arial.
`;

rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
cpSync(new URL('../assets/', import.meta.url), new URL('assets/', folder), {
  recursive: true,
  filter: (source) => !source.endsWith('.DS_Store'),
});
writeFileSync(new URL('index.html', folder), page);
writeFileSync(new URL('README.txt', folder), readme);

const zip = new URL('signature-builder.zip', dist);
rmSync(zip, { force: true });
execFileSync('zip', ['-rqX', fileURLToPath(zip), 'signature-builder'], { cwd: fileURLToPath(dist) });
console.log('dist/signature-builder/ and dist/signature-builder.zip are ready');
