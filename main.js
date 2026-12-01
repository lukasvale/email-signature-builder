import { resolveAssetBase } from './config.js';

const FIELD_IDS = ['name', 'jobTitleLocal', 'jobTitleEng', 'phone', 'email'];

// Set only by the Tilda package (tools/build-tilda.mjs), which runs the app in a
// shadow root with the templates built in.
const embed = typeof SIGNATURE_EMBED === 'undefined' ? null : SIGNATURE_EMBED;
const root  = embed ? embed.root : document;

const els = {
  templateRow: root.getElementById('templateRow'),
  thumbRow:    root.getElementById('thumbRow'),
  unavailable:      root.getElementById('unavailable'),
  unavailableTitle: root.getElementById('unavailableTitle'),
  unavailableBtn:   root.getElementById('unavailableBtn'),
  pickerStatus:     root.getElementById('pickerStatus'),
  preview:     root.getElementById('preview'),
  skeleton:    root.getElementById('skeleton'),
  copyBtn:     root.getElementById('copyBtn'),
  actionsRow:  root.getElementById('actionsRow'),
  copyAlert:   root.getElementById('copyAlert'),
  editHint:    root.getElementById('editHint'),
  manual:      root.getElementById('manualFallback'),
  manualStage: root.getElementById('manualStage'),
};

// ─── State ─────────────────────────────────────────────────────────────────

let currentTemplateText = '';
const templateCache = new Map();

let registry = null;          // templates/index.json
let selectedTemplateId = '';
let selectedCountryId = '';
let loadRequest = 0;          // ignores responses from a superseded selection

// Typed values — persists when switching templates
const fieldValues = {
  name: '', jobTitleLocal: '', jobTitleEng: '', phone: '', email: '',
};

// Placeholder text — updated per country
let fieldPlaceholders = {
  name:          'Name Surname',
  jobTitleLocal: 'Job title in local language',
  jobTitleEng:   'Job title in English language',
  phone:         '+371 20 000 000',
  email:         'name@example.com',
};

let copyBlocked = false;      // a copy was refused and fields are still empty

// ─── Helpers ───────────────────────────────────────────────────────────────

function escapeHtml(v) {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Parses template markup in a detached document, so images don't request
// their unresolved {{assetBase}} URLs.
function inertHost(markup) {
  const host = document.implementation.createHTMLDocument('').createElement('div');
  host.innerHTML = markup;
  return host;
}

// ─── Editable render ───────────────────────────────────────────────────────
// Attribute tokens (src, href) are resolved via DOM walk first so they never
// get wrapped in <span> tags. Text-content tokens become contenteditable .fz spans.

function renderEditable() {
  if (!currentTemplateText) return;

  const host = inertHost(currentTemplateText);

  const assetBase = resolveAssetBase();

  // Pass 1 — fix attribute tokens via DOM (safe, no regex-on-HTML)
  host.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      if (!attr.value.includes('{{')) return;
      let val = attr.value.replace(/\{\{assetBase\}\}/g, assetBase);
      FIELD_IDS.forEach((id) => {
        val = val.replace(
          new RegExp(`\\{\\{${id}\\}\\}`, 'g'),
          fieldValues[id] || fieldPlaceholders[id] || ''
        );
      });
      val = val.replace(/\{\{\w+\}\}/g, ''); // strip any remaining tokens
      attr.value = val;
    });
  });

  let html = host.innerHTML;

  // Strip authoring comments (keep MSO conditionals)
  html = html.replace(/<!--([\s\S]*?)-->/g, (m, inner) =>
    /\[if|endif/i.test(inner) ? m : ''
  );

  // Pass 2 — separator tokens → live updatable spans
  html = html
    .replace(/\{\{slashSuffix\}\}/g, `<span class="fz-sep" data-sep="slash"></span>`)
    .replace(/\{\{titleSep\}\}/g,    `<span class="fz-sep" data-sep="title"></span>`);

  // Pass 3 — field tokens in text content → contenteditable .fz spans
  FIELD_IDS.forEach((id) => {
    const re    = new RegExp(`\\{\\{${id}\\}\\}`, 'g');
    const value = escapeHtml(fieldValues[id] || '');
    const ph    = escapeHtml(fieldPlaceholders[id] || '');
    html = html.replace(re,
      `<span class="fz" data-field="${id}" contenteditable="true" spellcheck="false" data-placeholder="${ph}">${value}</span>`
    );
  });

  els.preview.innerHTML = html;
  if (els.skeleton) els.skeleton.hidden = true;

  updateSeparators();
  attachFieldListeners();
  fitSignature();
}

// ─── Width fitting ─────────────────────────────────────────────────────────
// A template can mark a table [data-fit] so its full-width rows end where the
// table marked [data-fit-source] ends. Email clients can't do this in HTML
// alone, so the measured width is written into the signature.

function setTableWidth(table, width) {
  table.setAttribute('width', width);
  // Edit the style text directly: going through el.style rewrites every value.
  table.setAttribute('style',
    table.getAttribute('style').replace(/(^|;\s*)width\s*:[^;]*/, `$1width:${width}px`));
}

// Fits the preview and returns the width, or null if the template has no marks.
function fitSignature() {
  const source = els.preview.querySelector('[data-fit-source]');
  const target = els.preview.querySelector('[data-fit]');
  if (!source || !target) return null;
  // Give the content room first, or the current width would limit the measurement.
  setTableWidth(target, 2000);
  const width = Math.ceil(source.getBoundingClientRect().width);
  if (!width) return null;
  setTableWidth(target, width);
  return width;
}

// ─── Separator logic ───────────────────────────────────────────────────────

function updateSeparators() {
  const hasBoth = !!(fieldValues.jobTitleLocal && fieldValues.jobTitleEng);
  els.preview.querySelectorAll('[data-sep="slash"]').forEach((s) => {
    s.textContent = hasBoth ? ' /' : '';
  });
  els.preview.querySelectorAll('[data-sep="title"]').forEach((s) => {
    s.textContent = hasBoth ? ' / ' : '';
  });
}

// ─── Field listeners + edit-icon injection ─────────────────────────────────
// Each .fz span gets wrapped in .fz-wrap alongside a pencil icon.
// .fz-wrap:hover / :focus-within in CSS handles icon visibility reliably
// because hovering anywhere over the parent keeps :hover true.

const PENCIL_SVG = `<svg width="11" height="11" viewBox="0 0 11 11" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M7.5 1L10 3.5L3.5 10H1V7.5L7.5 1Z" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M6 2.5L8.5 5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
</svg>`;

function attachFieldListeners() {
  els.preview.querySelectorAll('.fz').forEach((span) => {
    const field = span.dataset.field;

    // Wrap span + inject icon as a sibling inside the wrapper.
    // Hover on .fz-wrap (parent) stays true whether mouse is on text or icon.
    const wrap = document.createElement('span');
    wrap.className = 'fz-wrap';
    span.parentNode.insertBefore(wrap, span);
    wrap.appendChild(span);

    const icon = document.createElement('span');
    icon.className = 'fz-icon';
    icon.innerHTML = PENCIL_SVG;
    icon.addEventListener('click', () => span.focus()); // clicking icon = focus field
    wrap.appendChild(icon);

    // ── Event handlers ──────────────────────────────────────────────────

    span.addEventListener('input', () => {
      fieldValues[field] = span.innerText.replace(/[\r\n]/g, '').trim();
      // Browsers can leave a <br> behind, which would hide the placeholder.
      if (!fieldValues[field]) span.textContent = '';
      if (field === 'jobTitleLocal' || field === 'jobTitleEng') {
        updateSeparators();
      }
      fitSignature();
      updateCompleteness();
    });

    // No newlines — Enter blurs, Tab moves to next/prev field
    span.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        navigateField(span, +1);
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        navigateField(span, e.shiftKey ? -1 : +1);
      }
    });

    // Strip HTML on paste — plain text only
    span.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = (e.clipboardData.getData('text/plain') || '')
        .replace(/[\r\n]/g, ' ')
        .trim();
      document.execCommand('insertText', false, text);
    });
  });
}

function navigateField(currentSpan, direction) {
  const spans = [...els.preview.querySelectorAll('.fz')];
  const next  = spans[spans.indexOf(currentSpan) + direction];
  if (next) next.focus();
  else currentSpan.blur();
}

// ─── Copy-time render ─────────────────────────────────────────────────────
// Fresh render from original template text — handles data-show-if, slashSuffix.
// No contenteditable or helper classes in the output.

function render(templateText, data, width) {
  const host = inertHost(templateText);

  host.querySelectorAll('[data-show-if]').forEach((el) => {
    if (!data[el.getAttribute('data-show-if')]) el.remove();
  });
  host.querySelectorAll('[data-show-if-any]').forEach((el) => {
    const tokens = el.getAttribute('data-show-if-any').split(',').map((t) => t.trim());
    if (tokens.every((t) => !data[t])) el.remove();
  });
  host.querySelectorAll('[data-show-if], [data-show-if-any]').forEach((el) => {
    el.removeAttribute('data-show-if');
    el.removeAttribute('data-show-if-any');
  });

  const fit = host.querySelector('[data-fit]');
  if (fit && width) setTableWidth(fit, width);
  host.querySelectorAll('[data-fit], [data-fit-source]').forEach((el) => {
    el.removeAttribute('data-fit');
    el.removeAttribute('data-fit-source');
  });

  let html = host.innerHTML;
  html = html.replace(/<!--([\s\S]*?)-->/g, (m, inner) =>
    /\[if|endif/i.test(inner) ? m : ''
  );

  const replacements = {
    assetBase:   resolveAssetBase(),
    titleSep:    data.jobTitleLocal && data.jobTitleEng ? ' / ' : '',
    slashSuffix: data.jobTitleLocal && data.jobTitleEng ? ' /' : '',
  };
  FIELD_IDS.forEach((id) => (replacements[id] = escapeHtml(data[id] || '')));

  return html
    .replace(/\{\{(\w+)\}\}/g, (m, t) =>
      Object.prototype.hasOwnProperty.call(replacements, t) ? replacements[t] : ''
    )
    .trim();
}

// ─── Validation ────────────────────────────────────────────────────────────

function readEditableValues() {
  const data = {};
  FIELD_IDS.forEach((id) => {
    const span = els.preview.querySelector(`[data-field="${id}"]`);
    data[id] = span ? span.innerText.replace(/[\r\n]/g, '').trim() : '';
  });
  return data;
}

// Only fields the current template actually shows can be required.
function emptyFields(data) {
  return FIELD_IDS.filter(
    (id) => !data[id] && els.preview.querySelector(`[data-field="${id}"]`)
  );
}

// Keeps the line under the preview, the red fields, and the alert in step with
// what is still empty.
function updateCompleteness() {
  const missing = emptyFields(readEditableValues());
  if (!missing.length) copyBlocked = false;

  els.editHint.textContent = missing.length
    ? 'Fill in all highlighted fields before you copy'
    : 'All fields filled. You can copy your signature.';
  els.editHint.classList.toggle('edit-hint--done', !missing.length);

  els.preview.querySelectorAll('.fz').forEach((span) => {
    span.classList.toggle('fz--error', copyBlocked && missing.includes(span.dataset.field));
  });

  els.copyAlert.hidden = !copyBlocked;
  els.actionsRow.classList.toggle('actions--blocked', copyBlocked);
}

const SHAKE = [0, -6, 5, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` }));

// A short sideways shake. Calling it again replays it.
function shake(el) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(SHAKE, { duration: 380, easing: 'ease-out' });
}

// Refuses the copy: says so, marks the empty fields, and puts the cursor in the
// first one.
function blockCopy(firstMissing) {
  copyBlocked = true;
  updateCompleteness();
  showCopyError();
  shake(els.copyBtn);
  shake(els.copyAlert);

  const span = els.preview.querySelector(`[data-field="${firstMissing}"]`);
  span.focus({ preventScroll: true });
  span.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ─── Template loading ──────────────────────────────────────────────────────

async function loadRegistry() {
  if (embed) return embed.registry;
  const res = await fetch('./templates/index.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`registry ${res.status}`);
  return res.json();
}

async function loadTemplate(file) {
  if (embed) return embed.templates[file];
  if (templateCache.has(file)) return templateCache.get(file);
  const res = await fetch(`./templates/${file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`template ${res.status}`);
  const text = await res.text();
  templateCache.set(file, text);
  return text;
}

// ─── Selection ─────────────────────────────────────────────────────────────
// A signature is one template (Christmas, Classic) in one country version.

function setCopyAvailable(available) {
  els.copyBtn.disabled = !available;
  els.editHint.hidden = !available;
}

function syncPickers() {
  els.templateRow.querySelectorAll('input').forEach((input) => {
    input.checked = input.value === selectedTemplateId;
  });

  const template = registry.templates.find((t) => t.id === selectedTemplateId);
  els.thumbRow.querySelectorAll('.thumb').forEach((btn) => {
    const active  = btn.dataset.country === selectedCountryId;
    const missing = !template.files[btn.dataset.country];
    btn.classList.toggle('thumb--active', active);
    btn.classList.toggle('thumb--soon', missing);
    btn.setAttribute('aria-pressed', String(active));
    btn.querySelector('.thumb__meta').textContent =
      missing ? 'Coming soon' : btn.dataset.countryName;
  });
}

function showUnavailable(template, country) {
  const fallback = registry.templates.find((t) => t.files[country.id]);
  const message  = `The ${template.label} version for ${country.brand} is coming soon`;

  els.preview.innerHTML = '';
  els.unavailableTitle.textContent = message;
  els.unavailableBtn.hidden = !fallback;
  if (fallback) {
    els.unavailableBtn.textContent = `Use ${fallback.label} template`;
    els.unavailableBtn.onclick = () => {
      select({ templateId: fallback.id });
      els.templateRow.querySelector('input:checked').focus();
    };
  }
  els.unavailable.hidden = false;
  els.pickerStatus.textContent = message;
}

async function select({ templateId = selectedTemplateId, countryId = selectedCountryId }) {
  selectedTemplateId = templateId;
  selectedCountryId  = countryId;
  const request = ++loadRequest;

  const template = registry.templates.find((t) => t.id === templateId);
  const country  = registry.countries.find((c) => c.id === countryId);
  const file     = template.files[countryId];

  Object.assign(fieldPlaceholders, country.placeholders);
  syncPickers();

  // Nothing from the previous selection may be copied while this one loads.
  currentTemplateText = '';
  setCopyAvailable(false);
  copyBlocked = false;
  els.copyAlert.hidden = true;
  els.actionsRow.classList.remove('actions--blocked');
  els.manual.hidden = true;
  els.unavailable.hidden = true;
  els.pickerStatus.textContent = '';

  if (!file) {
    if (els.skeleton) els.skeleton.hidden = true;
    showUnavailable(template, country);
    return;
  }

  try {
    const text = await loadTemplate(file);
    if (request !== loadRequest) return;
    currentTemplateText = text;
    renderEditable();
    updateCompleteness();
    setCopyAvailable(true);
  } catch (_) {
    if (request !== loadRequest) return;
    if (els.skeleton) els.skeleton.hidden = true;
    els.preview.innerHTML = `<p class="preview-error">Could not load this template. Reload the page and try again.</p>`;
  }
}

// ─── Picker construction ───────────────────────────────────────────────────

function buildTemplatePicker() {
  registry.templates.forEach((template) => {
    const label = document.createElement('label');
    label.className = 'segmented__option';
    label.innerHTML = `
      <input type="radio" name="template" value="${escapeHtml(template.id)}" />
      <span>${escapeHtml(template.label)}</span>
    `;
    label.querySelector('input').addEventListener('change', () =>
      select({ templateId: template.id })
    );
    els.templateRow.appendChild(label);
  });
}

function buildCountryPicker() {
  const assetBase = resolveAssetBase();

  registry.countries.forEach((country, i) => {
    const btn = document.createElement('button');
    btn.className = 'thumb';
    btn.type = 'button';
    btn.dataset.country = country.id;
    btn.dataset.countryName = country.country;
    btn.style.setProperty('--i', i);
    btn.innerHTML = `
      <span class="thumb__logo-wrap">
        <img class="thumb__logo" src="${assetBase}/${escapeHtml(country.logo)}" alt="${escapeHtml(country.brand)}" />
      </span>
      <span class="thumb__meta"></span>
    `;
    btn.addEventListener('click', () => select({ countryId: country.id }));
    els.thumbRow.appendChild(btn);
  });
}

// ─── Copy ──────────────────────────────────────────────────────────────────

function showCopied() {
  els.copyBtn.dataset.state = 'copied';
  clearTimeout(showCopyError._t);
  clearTimeout(showCopied._t);
  showCopied._t = setTimeout(() => { els.copyBtn.dataset.state = 'idle'; }, 2200);
}

function showCopyError() {
  els.copyBtn.dataset.state = 'error';
  clearTimeout(showCopied._t);
  clearTimeout(showCopyError._t);
  showCopyError._t = setTimeout(() => { els.copyBtn.dataset.state = 'idle'; }, 2600);
}

function plainText() {
  return (els.preview.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
}

function execCommandCopyHtml(html) {
  const holder = document.createElement('div');
  holder.setAttribute('contenteditable', 'true');
  Object.assign(holder.style, { position: 'fixed', left: '-9999px', top: '0' });
  holder.innerHTML = html;
  document.body.appendChild(holder);
  const range = document.createRange();
  range.selectNodeContents(holder);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) {}
  sel.removeAllRanges();
  holder.remove();
  return ok;
}

function showManualFallback(html) {
  els.manualStage.innerHTML = html;
  els.manual.hidden = false;
}

async function copySignature() {
  if (!currentTemplateText) return;

  const data = readEditableValues();
  const [firstMissing] = emptyFields(data);
  if (firstMissing) {
    blockCopy(firstMissing);
    return;
  }
  // A box left over from an earlier attempt would hold outdated details.
  els.manual.hidden = true;

  const html  = render(currentTemplateText, data, fitSignature());
  const text  = plainText();

  if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html':  new Blob([html],  { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ]);
      showCopied();
      return;
    } catch (_) {}
  }

  if (execCommandCopyHtml(html)) { showCopied(); return; }
  showManualFallback(html);
}

// ─── Init ──────────────────────────────────────────────────────────────────

// Links in the preview open in a new tab, so a click never discards typed details.
function openPreviewLink(e) {
  const link = e.target.closest('a');
  if (!link) return;
  e.preventDefault();
  if (e.target.closest('.fz-wrap') || !/^https?:/.test(link.href)) return;
  window.open(link.href, '_blank', 'noopener');
}

async function init() {
  els.copyBtn.addEventListener('click', copySignature);
  els.preview.addEventListener('click', openPreviewLink);
  setCopyAvailable(false);

  try {
    registry = await loadRegistry();
  } catch (_) {
    if (els.skeleton) els.skeleton.hidden = true;
    els.preview.innerHTML = `<p class="preview-error">Could not load templates. Reload the page and try again.</p>`;
    return;
  }

  buildTemplatePicker();
  buildCountryPicker();

  await select({
    templateId: registry.defaultTemplate,
    countryId:  registry.defaultCountry,
  });
}

init();
