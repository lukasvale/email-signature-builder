# Email Signature Builder

A tiny **static, single-page web app** that lets employees generate a correct,
on-brand HTML email signature and copy it into their mail client. No login, no
backend, no database — everything runs in the browser.

Flow: open the URL → pick a template and country → type your details into the
live preview → click **Copy signature** → paste into Outlook / Gmail / Apple Mail.

## Project layout

```
/                       app source (index.html, main.js, styles.css, config.js)
/templates/             one .html file per signature template (tokenized)
/templates/index.json   registry the pickers read: countries, templates, defaults
/assets/                source copies of the images (the live ones are on the image host)
/docs/RULES.md          the HTML-email ruleset + new-template checklist
/.github/workflows/     Pages build + deploy workflow
```

There is **no build step** — the repo is published as-is.

## Run locally

ES modules and `fetch()` don't work from `file://`, so serve over a local
web server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(Any static server works, e.g. `npx serve`.)

> The preview loads images from the image host, so a new image shows as broken
> (you'll see the `alt` text) until it is uploaded there. See the path rule below.

## One-time setup (GitHub Pages)

1. Create a GitHub repo and push this project to the `main` branch.
2. In the repo: **Settings → Pages → Build and deployment → Source = GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/deploy.yml` builds and
   publishes automatically. The live URL appears in **Settings → Pages** and on
   the Actions run summary (typically `https://ORG.github.io/REPO/`).

## Relative vs. absolute paths (important)

- **The app** references its own files with **relative** paths (`./styles.css`,
  `./templates/...`) so it runs unchanged from a Pages subpath, a domain root,
  or Azure later.
- **Signature templates** reference images with **absolute `https://` URLs**,
  because the signature travels into recipients' inboxes where relative paths
  would break. Templates write image paths as `{{assetBase}}/your-image.png`.

`{{assetBase}}` is the folder holding the image files, set once in
[`config.js`](config.js) as `ASSET_BASE_URL`. It is currently:

```
https://assets.geradovana.lt/files/uploaded/rte/Signatures
```

Upload new images there, under the same file names as in `/assets/`. Sent emails
keep pointing at those files, so don't rename or delete them.

If `ASSET_BASE_URL` is left **blank**, images load from the `/assets/` folder
next to the app. Don't copy real signatures that way from `localhost`.

## Templates and countries

A **template** is a design (Christmas, Classic). Each template has one HTML file
per **country** (`ld` Latvia, `gd` Lithuania, `sp` Poland). Both pickers are
built from [`templates/index.json`](templates/index.json):

- `defaultTemplate` / `defaultCountry`: what is selected when the page opens.
- `countries`: the logo cards, with placeholder text for the editable fields.
- `templates`: the template options. `files` maps a country id to an HTML file.
  A country with no file shows as **Coming soon**.

### Add a country version to a template

1. Put the badge in `/assets/`, for example `summer-ld.png`, and upload it to
   the image host.
2. Copy the same template's Lithuanian file to a new file for that country.
   Change the image, its `alt` text, the link, and take the company text and
   disclaimer from that country's classic template.
3. In `index.json`, add the country id and file name to the template's `files`.

### Add a new template

1. Create one tokenized HTML file per country in `/templates/`, following
   **every rule** in [`docs/RULES.md`](docs/RULES.md).
2. Add an entry to `templates` in `index.json`:
   ```json
   { "id": "summer", "label": "Summer", "files": { "gd": "summer-gd.html" } }
   ```
3. To make it the one selected on open, set `defaultTemplate` to its `id`. After
   a season ends, set it back to `classic`.

## How to add / replace images

Drop PNG files into `/assets/` and upload them to the image host. For a changed
image, a new file name is safest, so older emails keep the old picture.
Requirements:

- **PNG, transparent background, exported at 2× display size.**
- No SVG, no base64.

Expected dimensions for the LD assets (replace the generated placeholders):

| File                     | Export size (2×) | Displayed at |
|--------------------------|------------------|--------------|
| `ld-logo.png`            | 240 × 240 px     | 120 × 120 px |
| `social-facebook.png`    | 48 × 48 px       | 24 × 24 px   |
| `social-instagram.png`   | 48 × 48 px       | 24 × 24 px   |
| `social-linkedin.png`    | 48 × 48 px       | 24 × 24 px   |

> The PNGs currently in `/assets/` are **plain orange placeholders**. The
> designer must replace them with the real transparent 2× exports at the sizes
> above. Also replace the three `https://example.com/REPLACE` social URLs in
> `templates/ld-default.html` with the real Facebook / Instagram / LinkedIn pages.

## The Copy button

Every field in the preview is required. While one is empty, the button copies
nothing, shakes, shows a "Nothing was copied" alert, marks the empty fields
red, and moves the cursor to the first of them. The preview text can't be selected by hand (only the typed
fields can), so this check can't be skipped with Ctrl+C.

When all fields are filled, it places the rendered signature on the clipboard as **`text/html`** (with a
`text/plain` fallback) using the async Clipboard API + `ClipboardItem`, so it
pastes as a *formatted* signature — not visible HTML source. If the browser
lacks `ClipboardItem`, it falls back to a hidden contenteditable + `execCommand`,
and finally to a select-all-and-copy box.

Inline hint shown in the app:
*"Paste into Outlook → File → Options → Mail → Signatures (or your mail client's
signature settings)."*

## Cross-client test checklist before shipping any template

Test-send to one real account in **each** of: Outlook desktop (Windows),
Outlook Mac, Outlook on the web, Gmail, Apple Mail — and visually verify. Full
checklist in [`docs/RULES.md`](docs/RULES.md).

## Publish on Tilda

```bash
node tools/build-tilda.mjs
```

This writes `dist/tilda.html`, one snippet holding the whole app. On Tilda:

1. Add the **T123 Embed HTML code** block (Block Library → Other).
2. Open the block's code editor, replace what is there with the full contents of
   `dist/tilda.html`, and click **Save and close**.
3. Publish the page. The editor and preview show the code as text only.

Rebuild and paste again after any change to the app or the templates.

Images are **not** inside the snippet. They load from the image folder in
`config.js`. To build against another folder, use
`--assets=https://your-host/path` (the files must be reachable at
`<that URL>/<file>`).

## Host on your own server

```bash
node tools/build-package.mjs
```

This writes `dist/signature-builder.zip`: one `index.html`, copies of the images
in `assets`, and a `README.txt` with the hosting steps. Emails load images from
the image folder in `config.js`.

## Portability to Azure later

The app is host-agnostic. Moving to Azure Static Web Apps requires changing
**only** the deploy workflow — no application code changes.
