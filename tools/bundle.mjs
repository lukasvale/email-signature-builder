// Combines the app's markup, styles, script, and signature templates into one
// self-contained HTML snippet. Used by build-tilda.mjs and build-package.mjs.

import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Replaces exactly one occurrence, and fails loudly if the source has moved on.
function swap(text, from, to) {
  const parts = text.split(from);
  if (parts.length !== 2) throw new Error(`expected one "${from}", found ${parts.length - 1}`);
  return parts.join(to);
}

const compactHtml = (html) =>
  html.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s+/gm, '').replace(/\n{2,}/g, '\n').trim();

// A JS literal that is safe inside a <script> element.
const literal = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

// assetBaseExpression is the JavaScript that yields where /assets/ is served from.
export function buildSnippet(assetBaseExpression) {
  // ─── Markup ────────────────────────────────────────────────────────────────
  const page = read('index.html');
  const body = page.slice(page.indexOf('<body>') + '<body>'.length, page.indexOf('<script type="module"'));
  const markup = `<div class="sb-body">${compactHtml(body)}</div>`;
  const fontLink = page.match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)[0];

  // ─── Styles ────────────────────────────────────────────────────────────────
  // Inside a shadow root there is no <html> or <body>, so retarget those rules.
  let css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  css = swap(css, ':root {', ':host {');
  css = swap(css, '\nbody {', '\n.sb-body {\n  text-align: left;');
  css = `:host { all: initial; display: block; }\n${css}`.replace(/^\s+/gm, '');

  // ─── Templates ─────────────────────────────────────────────────────────────
  const registry = JSON.parse(read('templates/index.json'));
  const templates = {};
  for (const template of registry.templates) {
    for (const file of Object.values(template.files)) {
      templates[file] = compactHtml(read(`templates/${file}`));
    }
  }

  // ─── Script ────────────────────────────────────────────────────────────────
  const config = swap(read('config.js'), "export const ASSET_BASE_URL = '';",
    `const ASSET_BASE_URL = ${assetBaseExpression};`).replace(/^export /gm, '');
  const app = swap(read('main.js'), "import { resolveAssetBase } from './config.js';\n", '');
  const code = `${config}\n${app}`;
  if (/<\/?script/i.test(code)) throw new Error('script source must not contain a <script> tag');

  return `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontLink}
<div id="signature-builder"></div>
<script>
(function () {
'use strict';
var host = document.getElementById('signature-builder');
if (!host || host.shadowRoot) return;
var shadow = host.attachShadow({ mode: 'open' });
shadow.innerHTML = '<style>' + ${literal(css)} + '</style>' + ${literal(markup)};
const SIGNATURE_EMBED = {
root: shadow,
registry: ${literal(registry)},
templates: ${literal(templates)}
};

${code}
})();
</script>
`;
}

export { literal };
