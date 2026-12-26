import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

// In-context embed shell. Served by the API (not the static SPA host) so the
// frame-ancestors policy can be built per project from its embedOrigins
// allowlist. The shell carries NO project data: keys load over the
// authenticated API from frame.js with the frame's own session token.
// A project with an empty allowlist gets frame-ancestors 'self' - effectively
// not embeddable anywhere external.
@Controller('embed')
export class EmbedController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('frame.js')
  frameJs(@Res() res: Response) {
    res
      .type('application/javascript')
      .setHeader('Cache-Control', 'no-cache')
      .send(FRAME_JS);
  }

  @Get('host.js')
  hostJs(@Res() res: Response) {
    res
      .type('application/javascript')
      .setHeader('Cache-Control', 'no-cache')
      .send(HOST_JS);
  }

  @Get('frame.css')
  frameCss(@Res() res: Response) {
    res.type('text/css').setHeader('Cache-Control', 'no-cache').send(FRAME_CSS);
  }

  @Get('overlay.js')
  overlayJs(@Res() res: Response) {
    res.type('application/javascript').setHeader('Cache-Control', 'no-store').send(OVERLAY_JS);
  }

  @Get('overlay.css')
  overlayCss(@Res() res: Response) {
    res.type('text/css').setHeader('Cache-Control', 'no-store').send(OVERLAY_CSS);
  }

  // Overlay shell: a small editor the host positions over the clicked element.
  // It is its own embed-origin frame, so saves come from this UI, never from a
  // host message.
  @Get('overlay/:projectId')
  async overlay(@Param('projectId') projectId: string, @Res() res: Response) {
    const project = await this.prisma.project
      .findUnique({ where: { id: projectId }, select: { id: true, embedOrigins: true } })
      .catch(() => null);
    if (!project) throw new NotFoundException('Not found');
    const ancestors = ["'self'", ...project.embedOrigins].join(' ');
    res
      .type('text/html')
      .setHeader(
        'Content-Security-Policy',
        `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors ${ancestors}`,
      )
      .setHeader('Cache-Control', 'no-store')
      .send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open-locale overlay</title>
<link rel="stylesheet" href="/embed/overlay.css">
<script src="/embed/overlay.js" defer data-project-id="${project.id}"></script>
</head><body><main id="root"><p class="muted">Loading...</p></main></body></html>`);
  }

  @Get('projects/:projectId')
  async shell(@Param('projectId') projectId: string, @Res() res: Response) {
    const project = await this.prisma.project
      .findUnique({ where: { id: projectId }, select: { id: true, embedOrigins: true } })
      .catch(() => null); // malformed ids are not valid uuids
    if (!project) throw new NotFoundException('Not found');
    const ancestors = ["'self'", ...project.embedOrigins].join(' ');
    res
      .type('text/html')
      .setHeader(
        'Content-Security-Policy',
        `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors ${ancestors}`,
      )
      .setHeader('Cache-Control', 'no-store')
      .send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open-locale in-context</title>
<link rel="stylesheet" href="/embed/frame.css">
<script src="/embed/frame.js" defer data-project-id="${project.id}"></script>
</head><body><main id="root"><p class="muted">Loading...</p></main></body></html>`);
  }
}

const OVERLAY_CSS = `body{font-family:system-ui,sans-serif;margin:0;padding:.4rem;color:#111827;background:#fff}
.muted{color:#6b7280;font-size:.8rem}
.error{color:#b91c1c;font-size:.85rem}
.key{font-family:ui-monospace,monospace;font-size:.8rem;background:#f3f4f6;padding:.1rem .3rem;border-radius:.2rem}
textarea{width:100%;box-sizing:border-box;min-height:4.5rem;font:inherit}
.row{display:flex;gap:.4rem;align-items:center;margin-top:.35rem;flex-wrap:wrap}
button{font:inherit;padding:.2rem .6rem}
.src{margin:.15rem 0 .35rem;color:#4b5563;font-size:.85rem;white-space:pre-wrap}
.keys{list-style:none;margin:.3rem 0;padding:0;max-height:12rem;overflow:auto}
.keys li{margin:0}
.ol-key{display:block;width:100%;text-align:left;background:#f9fafb;border:1px solid #e5e7eb;border-radius:.25rem;margin:.15rem 0;padding:.25rem .35rem;cursor:pointer}
.ol-key .val{display:block;color:#4b5563;font-size:.8rem;white-space:pre-wrap;overflow:hidden;text-overflow:ellipsis}
.ol-key.missing{opacity:.6;cursor:not-allowed}
`;

// Overlay editor. Reads the key and locale from its own query string, loads the
// saved value with the token the embed already stored, and saves only when the
// person clicks Save inside this frame. The parent origin is trusted only after
// its handshake and only while it stays in the project's current allowlist.
const OVERLAY_JS = `(() => {
  const root = document.getElementById('root');
  const TOKEN_KEY = 'ol_embed_token';
  const script = document.currentScript;
  const projectId = script && script.dataset ? script.dataset.projectId : '';
  const query = new URLSearchParams(location.search);
  let keyName = query.get('key') || '';
  let pageKeys = [];
  // Panel mode: the page's keys with their saved text for the current locale.
  let keyValues = new Map();
  let showList = false;
  let pendingContext = null;
  const locale = query.get('locale') || '';
  const branch = query.get('branch') || 'main';
  let token = localStorage.getItem(TOKEN_KEY) || null;
  let parentOrigin = null;
  let saved = { value: '', version: 0 };
  // The page's locale stays the anchor: the picker may move the edit to another
  // locale, and the host is told which one it got so it never paints wrong text.
  let pageLocale = locale;
  let currentLocale = locale;
  let locales = [];
  // The key's text in the project's base locale, shown above the field so a
  // translator sees what is being translated without leaving the page.
  let sourceLocale = '';
  let source = '';
  let keyId = '';
  let pending = false;
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const post = (msg) => { if (parentOrigin) window.parent.postMessage(Object.assign({ source: 'open-locale-embed' }, msg), parentOrigin); };
  const api = async (path, opts = {}) => {
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error(String(res.status)); e.status = res.status; e.body = body; throw e; }
    return body;
  };
  const localePicker = () => (locales.length > 1
    ? '<select id="l" aria-label="Target locale">' + locales.map((code) =>
        '<option value="' + esc(code) + '"' + (code === currentLocale ? ' selected' : '') + '>' + esc(code) + '</option>').join('') + '</select>'
    : '<span class="muted">' + esc(currentLocale) + '</span>');
  // A conflict keeps the typed draft: the frame shows what the server holds now
  // and lets the person overwrite with their own text or take the server's.
  const render = (message, extra) => {
    if (showList) { renderList(message); return; }
    const opts = extra || {};
    const draft = typeof opts.draft === 'string' ? opts.draft : saved.value;
    const latest = opts.latest || null;
    root.innerHTML =
      '<div class="row"><span class="key">' + esc(keyName) + '</span>' + localePicker() + '</div>' +
      (source && currentLocale !== sourceLocale ? '<p class="src" id="src">' + esc(source) + '</p>' : '') +
      (latest ? '<p class="error" id="latest">This translation changed elsewhere. Latest: ' +
        esc(latest.value || '(saved empty)') + '</p>' : '') +
      (message ? '<p class="error">' + esc(message) + '</p>' : '') +
      '<textarea id="v" autofocus aria-label="Translation for ' + esc(keyName) + '"></textarea>' +
      '<div class="row"><button id="s">Save</button><button id="c">Cancel</button>' +
      '<button id="e">Open in editor</button>' +
      (pageKeys.length > 1 ? '<button id="n">Next key</button><button id="list">All keys (' + pageKeys.length + ')</button>' : '') +
      '<span class="muted" id="st"></span><span class="muted" id="hint">Ctrl+Enter saves</span></div>' +
      (latest ? '<div class="row"><button id="o">Overwrite with mine</button><button id="k">Keep latest</button></div>' : '');
    document.getElementById('v').value = draft;
    document.getElementById('s').addEventListener('click', save);
    document.getElementById('c').addEventListener('click', () => post({ type: 'ol:overlay-closed', key: keyName }));
    if (latest) {
      document.getElementById('o').addEventListener('click', () => {
        saved = { value: latest.value, version: latest.version };
        save();
      });
      document.getElementById('k').addEventListener('click', () => {
        saved = { value: latest.value, version: latest.version };
        render('');
      });
    }
    const picker = document.getElementById('l');
    if (picker) picker.addEventListener('change', () => { currentLocale = picker.value; load(); });
    document.getElementById('e').addEventListener('click', () => post({ type: 'ol:overlay-open-editor', key: keyName }));
    const listButton = document.getElementById('list');
    if (listButton) {
      listButton.addEventListener('click', async () => {
        const ok = await loadKeyValues();
        if (!ok) { render('Could not load the keys for this page.'); return; }
        showList = true;
        render('');
      });
    }
    const next = document.getElementById('n');
    if (next) {
      next.addEventListener('click', () => {
        const at = pageKeys.indexOf(keyName);
        const following = pageKeys[(at + 1) % pageKeys.length] || '';
        if (!following || following === keyName) return;
        keyName = following;
        load();
      });
    }
    // The host gives the frame a fixed height; ask for more when the content
    // needs it, so a conflict banner never hides the buttons under the fold.
    const field = document.getElementById('v');
    if (field) {
      field.focus();
      // Same shortcut as the editor frame: save without reaching for the mouse.
      field.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          save();
        }
      });
    }
    requestAnimationFrame(() => {
      const height = Math.ceil(document.body.scrollHeight || 0);
      if (height > 0) post({ type: 'ol:overlay-resize', height });
    });
  };
  const loadKeyValues = async () => {
    try {
      const keys = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(branch));
      const next = new Map();
      for (const k of keys || []) {
        const row = (k.translations || []).find((t) => t.localeCode === currentLocale);
        next.set(k.name, row && typeof row.value === 'string' ? row.value : '');
      }
      keyValues = next;
      return true;
    } catch {
      return false;
    }
  };
  // Panel mode lists the page's keys with their saved text, so a translator
  // works through them inside the frame instead of reopening the overlay on
  // every element. It reads the same keys endpoint the single-key view uses.
  const renderList = (message) => {
    const rows = pageKeys.map((name) => {
      const known = keyValues.has(name);
      return '<li><button class="ol-key' + (known ? '' : ' missing') + '" data-key="' + esc(name) + '"' +
        (known ? '' : ' disabled') + '><span class="key">' + esc(name) + '</span><span class="val">' +
        (known ? esc(keyValues.get(name) || '(no saved text)') : 'key not found') + '</span></button></li>';
    }).join('');
    root.innerHTML =
      '<div class="row"><span class="muted">Keys on this page (' + pageKeys.length + ')</span>' + localePicker() + '</div>' +
      (message ? '<p class="error">' + esc(message) + '</p>' : '') +
      '<ul class="keys" id="kl">' + rows + '</ul>' +
      '<div class="row"><button id="back">Back to key</button><span class="muted" id="st"></span></div>';
    const picker = document.getElementById('l');
    if (picker) picker.addEventListener('change', async () => {
      currentLocale = picker.value;
      const ok = await loadKeyValues();
      render(ok ? '' : 'Could not load the saved text for this locale.');
    });
    document.getElementById('back').addEventListener('click', () => { showList = false; load(); });
    for (const button of root.querySelectorAll('.ol-key')) {
      button.addEventListener('click', () => {
        keyName = button.getAttribute('data-key') || '';
        showList = false;
        load();
      });
    }
    requestAnimationFrame(() => {
      const height = Math.ceil(document.body.scrollHeight || 0);
      if (height > 0) post({ type: 'ol:overlay-resize', height });
    });
  };
  const load = async () => {
    if (!token) { render('Sign in to the editor first, then reopen this overlay.'); return; }
    if (!keyName || !locale) { render('This overlay needs a key and a locale.'); return; }
    try {
      const keys = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(branch));
      const key = (keys || []).find((k) => k.name === keyName);
      if (!key) { render('This key no longer exists.'); return; }
      keyId = key.id;
      const row = (key.translations || []).find((t) => t.localeCode === currentLocale);
      const baseRow = sourceLocale && sourceLocale !== currentLocale
        ? (key.translations || []).find((t) => t.localeCode === sourceLocale)
        : null;
      source = baseRow && typeof baseRow.value === 'string' ? baseRow.value : '';
      saved = { value: row && typeof row.value === 'string' ? row.value : '', version: (row && row.version) || 0 };
      render('');
    } catch (e) {
      render(e.status === 401 ? 'Sign in to the editor first, then reopen this overlay.' : 'Could not load this translation.');
    }
  };
  const readLatest = async () => {
    try {
      const keys = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(branch));
      const key = (keys || []).find((k) => k.name === keyName);
      const row = key && (key.translations || []).find((t) => t.localeCode === currentLocale);
      return { value: row && typeof row.value === 'string' ? row.value : '', version: (row && row.version) || 0 };
    } catch {
      return null;
    }
  };
  const save = async () => {
    if (pending) return;
    const field = document.getElementById('v');
    const status = document.getElementById('st');
    const value = field.value;
    if (value === saved.value) { post({ type: 'ol:overlay-closed', key: keyName }); return; }
    pending = true;
    status.textContent = 'Saving...';
    try {
      const res = await api('/projects/' + projectId + '/keys/' + keyId + '/translations', {
        method: 'PUT', body: { locale: currentLocale, value, expectedVersion: saved.version },
      });
      saved = { value, version: res && res.version ? res.version : saved.version + 1 };
      post({ type: 'ol:overlay-saved', key: keyName, text: value, locale: currentLocale, version: saved.version });
      status.textContent = 'Saved';
    } catch (e) {
      status.textContent = '';
      if (e.status === 409) {
        const latest = await readLatest();
        if (latest) render('', { draft: value, latest });
        else render('This translation changed elsewhere. Reload to see the latest text.');
      }
      else if (e.status === 401 || e.status === 403) render('Your access changed. Sign in again before saving.');
      else render('Could not save. Nothing was written; try again.');
    } finally {
      pending = false;
    }
  };
  window.addEventListener('message', async (event) => {
    if (event.source !== window.parent) return;
    const d = event.data;
    if (typeof d !== 'object' || d === null || d.source !== 'open-locale-host') return;
    if (d.type === 'ol:overlay-context') {
      const keys = Array.isArray(d.keys) ? d.keys.filter((k) => typeof k === 'string' && k.length > 0 && k.length <= 500) : [];
      // It can arrive in the same turn as the hello, before the handshake has
      // named the parent origin; hold it until the origin is trusted.
      if (!parentOrigin) { pendingContext = { origin: event.origin, keys }; return; }
      if (event.origin !== parentOrigin) return;
      pageKeys = keys.slice(0, 200);
      if (pageKeys.length > 1) render('');
      return;
    }
    if (d.type !== 'ol:overlay-hello') return;
    try {
      const project = await api('/projects/' + projectId);
      const origins = project && Array.isArray(project.embedOrigins) ? project.embedOrigins : [];
      if (!origins.includes(event.origin)) { parentOrigin = null; render('This host page is not allowlisted for editing.'); return; }
      sourceLocale = project && typeof project.baseLocale === 'string' ? project.baseLocale : '';
      const codes = project && Array.isArray(project.locales)
        ? project.locales.map((l) => l && l.code).filter((c) => typeof c === 'string' && c)
        : [];
      locales = codes.includes(pageLocale) ? codes : [pageLocale].concat(codes.filter((c) => c !== pageLocale));
      parentOrigin = event.origin;
      if (pendingContext) {
        if (pendingContext.origin === parentOrigin) pageKeys = pendingContext.keys.slice(0, 200);
        pendingContext = null;
      }
      // The picker only exists once the project's locales are known, so redraw.
      // The picker and the source line need the project's locales and base
      // locale, which arrive here; reload so both are drawn with fresh values.
      if (locales.length > 1 || sourceLocale) load();
      post({ type: 'ol:overlay-ready', key: keyName, locale: currentLocale });
    } catch {
      parentOrigin = null;
      render('Could not verify this host page.');
    }
  });
  load();
})();
`;

const FRAME_CSS = `body{font-family:system-ui,sans-serif;margin:0;padding:.5rem;color:#111827}
.muted{color:#6b7280;font-size:.85rem}
.error{color:#b91c1c}
.scope-error{overflow-wrap:anywhere}
#retry-load[aria-disabled=true],#refresh-saved[aria-disabled=true]{opacity:.65;cursor:wait}
#frame-title:focus,#locked:focus,#key-filter:focus{outline:2px solid #1d4ed8;outline-offset:2px}
.locale-retry,.source-refresh,.discard-undo{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem .6rem}
.ok{color:#15803d}
.bar{display:flex;gap:.5rem;align-items:baseline;border-bottom:1px solid #e5e7eb;padding-bottom:.35rem;margin-bottom:.5rem}
ul{list-style:none;padding:0;margin:0}
.key-filter{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem .6rem;margin:.5rem 0}
.key-filter input{padding:.25rem .4rem;min-width:min(10rem,100%);max-width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:6px}
.key-filter button{padding:.25rem .4rem;border-radius:6px;border:1px solid #d1d5db;background:#fff;color:inherit}
.key-filter button[aria-pressed=true]{border-color:#1d4ed8;background:#dbeafe}
.draft-nav{display:flex;align-items:center;flex-wrap:wrap;gap:.35rem .6rem;margin:.5rem 0}
.draft-nav[hidden]{display:none}
#draft-nav-status{min-width:0;max-width:100%;overflow-wrap:anywhere}

li[hidden]{display:none}
li{display:flex;gap:.5rem;padding:.35rem .4rem;border-radius:6px;align-items:center;flex-wrap:wrap}
li.hl{background:#fef3c7;outline:2px solid #f59e0b}
.host-selection-label{display:none}
li.hl > .host-selection-label{display:block;flex:0 0 100%;font-size:.8rem;font-weight:600;color:#78350f}
.key-change-status{flex:0 0 100%;margin:0;font-size:.85rem}
#host-selection-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
li code{background:#f3f4f6;border-radius:4px;padding:.1rem .3rem;box-sizing:border-box;min-width:min(9.6rem,100%);max-width:100%;overflow-wrap:anywhere}
li textarea{flex:1;min-width:min(10rem,100%);box-sizing:border-box;padding:.3rem .45rem;font:inherit;border:1px solid #d1d5db;border-radius:6px;resize:vertical}
li button{padding:.3rem .6rem;font:inherit}
li .source-preview{flex:0 0 100%;min-width:0;box-sizing:border-box;padding:.25rem .45rem;border-inline-start:2px solid #d1d5db;background:#f9fafb}
li .source-preview summary{cursor:pointer;font-weight:600}
li .source-preview:not([open]) :is(.source-value,.use-source){display:none}
li .source-preview .use-source{margin-top:.25rem;font-size:.85rem}
li .source-value,li .saved-value{white-space:pre-wrap;overflow-wrap:anywhere;unicode-bidi:plaintext}
li .saved-preview{flex:0 0 100%;min-width:0;box-sizing:border-box;padding:.25rem .45rem;border-inline-start:2px solid #d1d5db;background:#f9fafb}
li .saved-preview summary{cursor:pointer;font-weight:600}
li .saved-preview:not([open]) .saved-value{display:none}
li .row-footer{display:flex;flex-basis:100%;flex-wrap:wrap;align-items:center;gap:.35rem .6rem}
li .row-footer:has(.st:empty):has(.discard[hidden]){display:none}
li .st:empty{display:none}
.conflict{background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:.4rem .5rem;width:100%;font-size:.85rem}
.conflict-title{margin:0 0 .15rem;font:inherit;font-weight:700}
.conflict-actions{display:flex;flex-wrap:wrap;gap:.35rem}
.conflict .cur{margin:.25rem 0 .45rem;padding:.25rem .4rem;background:#fff;border-radius:4px;white-space:pre-wrap;overflow-wrap:anywhere;unicode-bidi:plaintext}
form{display:flex;flex-direction:column;gap:.6rem;max-width:260px;margin-top:.5rem}
.signin-field{display:flex;flex-direction:column;gap:.18rem}
.signin-field label{font-size:.9rem;font-weight:600}
.signin-field input{min-width:0;box-sizing:border-box;padding:.35rem .45rem}
.discard-undo[hidden]{display:none}
.draft-copy{margin:.5rem 0}
.draft-copy-actions{display:flex;gap:.4rem;flex-wrap:wrap}
.draft-copy-panel{margin:.35rem 0;padding:.45rem;border:1px solid #d1d5db;border-radius:6px;background:#f9fafb}
.draft-copy-panel label{display:block;font-weight:600}
.draft-copy-panel p{margin:.25rem 0}
.draft-copy-status:not(:empty){font-weight:600;color:#713f12}
.draft-copy-panel textarea{display:block;box-sizing:border-box;width:100%;margin:.35rem 0;resize:vertical;font:inherit;font-family:monospace}

input,button{font:inherit}
`;

// Host-side companion snippet. A customer's page includes this and calls
// OpenLocaleEmbed.init({ iframe }); it runs the ping handshake, forwards
// clicks on elements annotated with data-ol-key as ol:highlight messages,
// and re-emits frame replies as CustomEvent('ol:embed'). Symmetric with the
// frame's rules: postMessage targetOrigin is ALWAYS the iframe's own origin
// (derived from iframe.src, never '*'), inbound replies are accepted only
// from that iframe's contentWindow AND that exact origin, and no credential
// ever appears in a message (the frame protocol sends none).
const HOST_JS = `(() => {
  const active = new WeakMap();
  const markOwners = new Set();
  let markerStyle = null;
  const syncMarkers = () => {
    if (!markOwners.size) { if (markerStyle) markerStyle.remove(); markerStyle = null; return; }
    if (!markerStyle || !markerStyle.isConnected) {
      markerStyle = document.createElement('style');
      markerStyle.id = 'ol-host-marks';
      markerStyle.textContent = '[data-ol-key]{outline:2px dashed #2563eb;outline-offset:2px;cursor:pointer}';
      document.head.appendChild(markerStyle);
    }
  };
  // A host may hand over its own text-to-key map. Nothing is fetched and no
  // project data reaches the page: the site supplies the pairs it already
  // renders, and only elements whose whole text matches exactly are marked.
  const readTextMap = (textMap) => {
    if (!textMap || typeof textMap !== 'object' || Array.isArray(textMap)) return null;
    const pairs = Object.entries(textMap);
    if (!pairs.length || pairs.length > 500) return null;
    const map = new Map();
    for (const [key, text] of pairs) {
      if (typeof key !== 'string' || typeof text !== 'string') return null;
      if (!key.length || key.length > 500 || !text.trim() || text.length > 500) return null;
      if (map.has(text)) return null;
      map.set(text, key);
    }
    return map;
  };
  const init = ({ iframe, markKeys: markOnInit, clickRoot = document, textMap = null, textRoot = document.body, discover, overlay }) => {
    if (!iframe || !iframe.contentWindow) throw new Error('OpenLocaleEmbed.init: an iframe element is required');
    const existing = active.get(iframe);
    if (existing) {
      if (typeof markOnInit === 'boolean') existing.markKeys(markOnInit);
      if (textMap !== null) existing.setTextMap(textMap);
      // A repeat init may switch behavior on. Options left out stay as they are.
      if (typeof discover === 'boolean' || typeof overlay === 'boolean') existing.configure({ discover, overlay });
      return existing;
    }
    let discoverOn = discover === true;
    let overlayOn = overlay === true;
    if (clickRoot !== false && clickRoot !== document &&
        (!(clickRoot instanceof Element) || clickRoot.ownerDocument !== document)) {
      throw new Error('OpenLocaleEmbed.init: clickRoot must be a host document element or false');
    }
    let keyMap = textMap === null ? null : readTextMap(textMap);
    if (textMap !== null && !keyMap) throw new Error('OpenLocaleEmbed.init: textMap must map at most 500 distinct texts to keys');
    if (!(textRoot instanceof Element) || textRoot.ownerDocument !== document) {
      throw new Error('OpenLocaleEmbed.init: textRoot must be a host document element');
    }
    const clickTarget = clickRoot === false ? null : clickRoot;
    const target = new URL(iframe.src, location.href).origin;
    let ready = false;
    let disposed = false;
    let timer = null;
    const send = (msg) => {
      if (!disposed && iframe.contentWindow) iframe.contentWindow.postMessage(Object.assign({ source: 'open-locale-host' }, msg), target);
    };
    const stopPings = () => { if (timer !== null) clearInterval(timer); timer = null; };
    let pendingReveal = null;
    let pendingHighlight = null;
    const onMessage = (event) => {
      const d = event.data;
      if (typeof d !== 'object' || d === null || d.source !== 'open-locale-embed' || typeof d.type !== 'string') return;
      // The placed overlay is its own frame. It may report a save or a close,
      // and nothing else it says reaches the host.
      if (overlayFrame && event.source && event.source === overlayFrame.contentWindow) {
        if (event.origin !== overlayOrigin.origin) return;
        if (d.type === 'ol:overlay-saved') {
          // The overlay may have moved to another key on the page, so prefer the
          // element that carries the saved key.
          let keyed = null;
          if (typeof d.key === 'string' && d.key) {
            if (overlayTarget && overlayTarget.isConnected && overlayTarget.getAttribute('data-ol-key') === d.key) {
              keyed = overlayTarget;
            } else if (clickTarget) {
              const marked = clickTarget.querySelectorAll('[data-ol-key]');
              for (let i = 0; i < marked.length; i++) {
                if (marked[i].getAttribute('data-ol-key') === d.key) { keyed = marked[i]; break; }
              }
            }
          }
          const el = keyed || overlayTarget;
          // A picker move inside the overlay saves a different locale. The page
          // shows one locale, so only that locale's text may reach it.
          const sameLocale = typeof d.locale === 'string' && d.locale === overlayKeyLocale;
          if (sameLocale && el && el.isConnected && typeof d.text === 'string' && d.text.length <= 2000) el.textContent = d.text;
          hideOverlay();
        }
        if (d.type === 'ol:overlay-closed') hideOverlay();
        if (d.type === 'ol:overlay-open-editor' && typeof d.key === 'string' && d.key) {
          // Hand the person to the full editor for the same key.
          highlightKey(d.key);
          if (iframe && typeof iframe.focus === 'function') iframe.focus();
          hideOverlay();
        }
        if (d.type === 'ol:overlay-resize' && overlayFrame && typeof d.height === 'number' && d.height > 0) {
          const wanted = Math.max(120, Math.min(420, Math.round(d.height)));
          overlayFrame.style.height = wanted + 'px';
          const rect = overlayFrame.getBoundingClientRect();
          if (rect.bottom > window.innerHeight - 8) {
            overlayFrame.style.top = Math.max(8, window.innerHeight - wanted - 8) + 'px';
          }
        }
        return;
      }
      if (event.source !== iframe.contentWindow) return;
      if (event.origin !== target) return;
      if (d.type === 'ol:pong') { ready = true; stopPings(); discoverText(); }
      if (d.type === 'ol:discovered') { applyDiscovered(d.matches); }
      if (d.type === 'ol:highlighted') {
        // The page can outlive a key: markup stays, the key is deleted. Say so on
        // the element instead of leaving the click with no visible effect.
        const el = pendingHighlight;
        pendingHighlight = null;
        if (!el || !el.isConnected) return;
        if (d.found) {
          if (el.hasAttribute('data-ol-missing')) el.removeAttribute('data-ol-missing');
          return;
        }
        el.setAttribute('data-ol-missing', 'true');
        try {
          el.dispatchEvent(new CustomEvent('ol-key-missing', { detail: { key: d.key }, bubbles: true }));
        } catch {}
      }
      if (d.type === 'ol:revealed') {
        const el = pendingReveal;
        pendingReveal = null;
        if (d.found && el && el.isConnected && typeof d.key === 'string' && d.key.length && d.key.length <= 500 &&
            el.textContent.trim().length <= 200 && !el.hasAttribute('data-ol-key')) {
          el.setAttribute('data-ol-key', d.key);
          syncMarkers();
          if (overlayOn) openOverlay(el, d.key);
        }
      }
      if (d.type === 'ol:paused' || d.type === 'ol:resumed') {
        const validReason = d.reason === 'locale-unavailable' || (d.type === 'ol:paused' && d.reason === 'branch-unavailable');
        if (!validReason || Object.keys(d).length !== 3) return;
        ready = d.type === 'ol:resumed';
        stopPings();
      }
      // Keep the window-wide event for existing callers. The iframe event
      // lets a page with several editors bind feedback to the right panel.
      iframe.dispatchEvent(new CustomEvent('ol:embed-frame', { detail: { ...d } }));
      window.dispatchEvent(new CustomEvent('ol:embed', { detail: d }));
    };
    // Bounded handshake: 10 pings at 500ms, with at most one loop per iframe.
    const startPings = () => {
      stopPings();
      ready = false;
      let n = 0;
      timer = setInterval(() => { if (ready || ++n > 10) stopPings(); else send({ type: 'ol:ping' }); }, 500);
    };
    const reconnect = () => {
      if (disposed || timer !== null || !iframe.contentWindow) return false;
      startPings();
      return true;
    };
    const highlightKey = (key) => {
      if (disposed || !iframe.contentWindow || typeof key !== 'string' || key.length === 0 || key.length > 500) return false;
      send({ type: 'ol:highlight', key });
      return true;
    };
    // In-place overlay: the host only positions an embed-origin frame over the
    // clicked element. The save happens inside that frame, never here.
    const overlayOrigin = new URL(iframe.src, location.href);
    const overlayProject = (overlayOrigin.pathname.match(/\\/embed\\/projects\\/([^/?#]+)/) || [])[1] || '';
    let overlayFrame = null;
    let overlayTarget = null;
    let overlayKeyLocale = '';
    let overlayReturnFocus = null;
    const hideOverlay = () => {
      const returnTo = overlayReturnFocus;
      if (overlayFrame) overlayFrame.remove();
      overlayFrame = null;
      overlayTarget = null;
      overlayReturnFocus = null;
      // Keyboard users land back on the text they were editing, not on body.
      if (returnTo && returnTo.isConnected && typeof returnTo.focus === 'function') returnTo.focus();
    };
    const openOverlay = (el, key) => {
      if (disposed || !overlayOn || !overlayProject || typeof key !== 'string' || !key) return false;
      hideOverlay();
      const rect = el.getBoundingClientRect();
      const width = Math.max(320, Math.min(rect.width || 320, Math.min(560, window.innerWidth - 24)));
      const height = 196;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const top = rect.bottom + height + 8 > window.innerHeight ? Math.max(8, rect.top - height - 8) : rect.bottom + 8;
      const params = new URLSearchParams({ key });
      const src = new URL(iframe.src, location.href);
      for (const name of ['locale', 'branch']) {
        const value = src.searchParams.get(name);
        if (value) params.set(name, value);
      }
      overlayKeyLocale = params.get('locale') || '';
      const frame = document.createElement('iframe');
      frame.id = 'ol-overlay';
      frame.title = 'Edit ' + key;
      frame.src = new URL('/embed/overlay/' + encodeURIComponent(overlayProject), src.origin).toString() + '?' + params;
      frame.style.cssText = 'position:fixed;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height +
        'px;border:1px solid #111827;border-radius:4px;background:#fff;z-index:2147483000;box-shadow:0 6px 24px rgba(0,0,0,.18)';
      const pageKeys = [];
      const seenKeys = new Set();
      if (clickTarget) {
        const marked = clickTarget.querySelectorAll('[data-ol-key]');
        for (let i = 0; i < marked.length && pageKeys.length < 200; i++) {
          const value = marked[i].getAttribute('data-ol-key');
          if (!value || seenKeys.has(value)) continue;
          seenKeys.add(value);
          pageKeys.push(value);
        }
      }
      frame.addEventListener('load', () => {
        try {
          frame.contentWindow.postMessage({ source: 'open-locale-host', type: 'ol:overlay-hello' }, src.origin);
          if (pageKeys.length > 1) {
            frame.contentWindow.postMessage({ source: 'open-locale-host', type: 'ol:overlay-context', keys: pageKeys }, src.origin);
          }
        } catch {}
      });
      overlayFrame = frame;
      overlayTarget = el;
      // The click target, not document.activeElement: a plain paragraph does not
      // take focus on click, so the return target must be the element itself.
      overlayReturnFocus = el;
      if (el && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      document.body.appendChild(frame);
      frame.focus?.();
      return true;
    };
    const onClick = (ev) => {
      // Host listeners see a retargeted event outside a shadow root. The
      // composed path exposes open components without searching past the scope.
      const path = ev.composedPath?.();
      if (!path) {
        const el = ev.target?.closest?.('[data-ol-key]');
        if (el && clickTarget.contains(el)) highlightKey(el.getAttribute('data-ol-key'));
        return;
      }
      const boundary = path.indexOf(clickTarget);
      if (boundary < 0) return;
      const marker = path.slice(0, boundary + 1).find(node => node instanceof Element && node.hasAttribute('data-ol-key'));
      if (marker) {
        const key = marker.getAttribute('data-ol-key');
        pendingHighlight = marker;
        if (!(overlayOn && openOverlay(marker, key))) highlightKey(key);
        return;
      }
      // No key on this element yet: let the frame say whether its text is a
      // saved translation. Read-only; the click never writes.
      if (!discoverOn) return;
      const clicked = path.find(node => node instanceof Element);
      const text = clicked && clicked.textContent ? clicked.textContent.trim() : '';
      if (!text || text.length > 200) return;
      pendingReveal = clicked;
      send({ type: 'ol:reveal', text });
    };
    // Multiple independent iframes can request the same presentational style.
    // Mark elements whose entire text is one mapped value. Skip anything that
    // already carries a key, embedded editors, and elements with child nodes.
    const markByText = (map) => {
      if (disposed || !map || !map.size) return 0;
      let marked = 0;
      const elements = textRoot.querySelectorAll('*');
      const limit = Math.min(elements.length, 5000);
      for (let i = 0; i < limit; i++) {
        const el = elements[i];
        if (el.hasAttribute('data-ol-key') || /^(SCRIPT|STYLE|TEXTAREA|IFRAME|NOSCRIPT)$/.test(el.tagName)) continue;
        if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) continue;
        const key = map.get(el.textContent.trim());
        if (!key) continue;
        el.setAttribute('data-ol-key', key);
        marked++;
      }
      if (marked) syncMarkers();
      return marked;
    };
    const applyTextMap = () => markByText(keyMap);
    const discoverText = () => {
      if (disposed || !discoverOn) return false;
      const seen = new Set();
      const elements = textRoot.querySelectorAll('*');
      const limit = Math.min(elements.length, 5000);
      for (let i = 0; i < limit && seen.size < 200; i++) {
        const el = elements[i];
        if (el.hasAttribute('data-ol-key') || /^(SCRIPT|STYLE|TEXTAREA|IFRAME|NOSCRIPT)$/.test(el.tagName)) continue;
        if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) continue;
        const text = el.textContent.trim();
        if (text && text.length <= 200) seen.add(text);
      }
      if (!seen.size) return false;
      send({ type: 'ol:discover', candidates: Array.from(seen) });
      return true;
    };
    const applyDiscovered = (matches) => {
      if (!Array.isArray(matches)) return 0;
      const map = new Map();
      for (const match of matches.slice(0, 200)) {
        if (!match || typeof match.key !== 'string' || !match.key.length || match.key.length > 500) continue;
        if (typeof match.text !== 'string' || !match.text.trim()) continue;
        map.set(match.text.trim(), match.key);
      }
      return markByText(map);
    };
    const markKeys = (on) => {
      if (disposed) return 0;
      if (on) markOwners.add(iframe); else markOwners.delete(iframe);
      syncMarkers();
      return on ? document.querySelectorAll('[data-ol-key]').length : 0;
    };
    const onKeyDown = (ev) => { if (ev.key === 'Escape') hideOverlay(); };
    const destroy = () => {
      if (disposed) return;
      disposed = true;
      hideOverlay();
      window.removeEventListener('keydown', onKeyDown);
      ready = false;
      stopPings();
      window.removeEventListener('message', onMessage);
      iframe.removeEventListener('load', startPings);
      clickTarget?.removeEventListener('click', onClick, true);
      active.delete(iframe);
      markOwners.delete(iframe);
      syncMarkers();
    };
    // A later map replaces the earlier one; an invalid map is refused whole.
    const setTextMap = (map) => {
      const parsed = readTextMap(map);
      if (!parsed) throw new Error('OpenLocaleEmbed.init: textMap must map at most 500 distinct texts to keys');
      keyMap = parsed;
      return applyTextMap();
    };
    const configure = ({ discover: nextDiscover, overlay: nextOverlay }) => {
      if (disposed) return false;
      if (typeof nextDiscover === 'boolean') discoverOn = nextDiscover;
      if (typeof nextOverlay === 'boolean') overlayOn = nextOverlay;
      if (overlayOn === false) hideOverlay();
      return { discover: discoverOn, overlay: overlayOn };
    };
    const handle = { send, highlightKey, reconnect, isReady: () => ready, markKeys, applyTextMap, setTextMap, discoverText, openOverlay, hideOverlay, configure, destroy };
    active.set(iframe, handle);
    window.addEventListener('message', onMessage);
    iframe.addEventListener('load', startPings);
    clickTarget?.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown);
    startPings(); // init may run after the iframe already loaded
    applyTextMap();
    if (markOnInit === true) markKeys(true);
    return handle;
  };
  window.OpenLocaleEmbed = { init };
})();
`;

// Protocol (mirrors docs/reviews/0030 and 0031): the frame answers only the
// direct parent window (event.source === window.parent), only when its origin
// is in the project's CURRENT allowlist - revalidated against the server on
// every inbound message, so origin removal silences an already-open frame -
// and only a strict message shape. Replies target the verified event.origin.
// Availability notices target the established parent only after live revalidation.
// Writes are NEVER triggered by host messages: saves happen only
// from the frame's own Save buttons, with the row's expected version, and the
// server re-checks membership and locale permission on every write. The token
// stays in this frame's localStorage and never appears in a payload.
const FRAME_JS = `(() => {
  const root = document.getElementById('root');
  const projectId = document.currentScript.getAttribute('data-project-id');
  const TOKEN_KEY = 'ol_embed_token';
  const qs = new URLSearchParams(location.search);
  const isEmbedded = window.parent !== window;
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || null,
    origins: [], keys: [], identities: {}, drafts: {}, project: null, withdrawn: null,
    // Established ONLY by a verified source+origin handshake (a protocol
    // message from window.parent on an allowlisted origin). document.referrer
    // is never used: it can be suppressed, and embedding trust must fail
    // closed until the handshake happens.
    parentOrigin: null,
    keyFilter: '',
    draftsOnly: false,
    missingOnly: false,
    lastTargetFocus: null,
    foldedSources: new Set(),
    lastDiscard: null,
    saving: new Set(),
    pausedKeys: new Set(),
    branchUnavailable: false,
    branch: qs.get('branch') || 'main',
    editLocale: qs.get('locale') || null,
  };
  let preparedDraftCopy = null;
  const esc = (s) => { const d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  const isTemporaryReadError = error => error instanceof TypeError || error.status === 429 || error.status >= 500;
  const api = async (path, opts = {}) => {
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error(String(res.status)); e.status = res.status; e.body = body; throw e; }
    return body;
  };
  const setTranslationValue = (field, value) => {
    field.defaultValue = value;
    field.value = value;
  };
  // A textarea displays CR and CRLF as LF. Do not rewrite existing line
  // endings when the person saves the visible value without changing it.
  const readTranslationValue = (field) => field.value === field.defaultValue.replace(/\\r\\n?/g, '\\n')
    ? field.defaultValue : field.value;
  const trackDraft = (keyId, field) => {
    const value = readTranslationValue(field);
    const dirty = value !== field.defaultValue;
    if (dirty) state.drafts[keyId] = value;
    else delete state.drafts[keyId];
    return dirty;
  };
  // Drafts survive trust changes: any text the user typed is kept in memory
  // and restored whenever the editing UI re-renders.
  const captureDrafts = () => {
    for (const li of root.querySelectorAll('li[data-key-id] textarea')) {
      const keyId = li.closest('li').getAttribute('data-key-id');
      trackDraft(keyId, li);
    }
  };
  const renderLogin = (msg) => {
    root.innerHTML = '<header class="bar"><strong>Open-locale</strong><span class="muted">in-context</span></header>' +
      (msg ? '<p class="error">' + esc(msg) + '</p>' : '') +
      '<p class="muted">Sign in as a project member to use the in-context editor.</p>' +
      '<form id="f"><div class="signin-field"><label for="e">Email</label>' +
      '<input id="e" type="email" required autocomplete="username"></div>' +
      '<div class="signin-field"><label for="p">Password</label>' +
      '<input id="p" type="password" required autocomplete="current-password"></div>' +
      '<button type="submit">Sign in</button></form>';
    document.getElementById('f').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const r = await api('/auth/login', { method: 'POST', body: { email: document.getElementById('e').value, password: document.getElementById('p').value } });
        state.token = r.accessToken;
        localStorage.setItem(TOKEN_KEY, state.token);
        state.withdrawn = null;
        await load();
      } catch { renderLogin('Sign-in failed.'); }
    });
  };
  const withdrawEditing = (reason) => {
    captureDrafts();
    state.withdrawn = reason;
    render();
  };
  const notifyParentAvailability = (type, reason) => {
    if (isEmbedded && state.parentOrigin && state.origins.includes(state.parentOrigin)) {
      window.parent.postMessage({ source: 'open-locale-embed', type, reason }, state.parentOrigin);
    }
  };
  const localePauseMessage = () => 'Locale ' + state.editLocale + ' is no longer in this project. ' +
    'Editing is paused; you can still select and copy unsaved text.';
  const canPrepareDraftCopy = () => (!isEmbedded || state.parentOrigin) &&
    (!state.withdrawn || state.withdrawn === localePauseMessage());
  const confirmEditLocale = project => {
    if (project.locales?.some(item => item.code === state.editLocale)) return true;
    const reason = localePauseMessage();
    if (state.withdrawn !== reason) {
      withdrawEditing(reason);
      if (!state.branchUnavailable) notifyParentAvailability('ol:paused', 'locale-unavailable');
    }
    return false;
  };
  // Revalidate trust from the server right now: fresh allowlist + membership.
  // Returns true when editing/host-answering is currently legitimate.
  const revalidate = async ({ allowPausedRetry = false } = {}) => {
    let fresh;
    try {
      fresh = await api('/projects/' + projectId);
    } catch (error) {
      // The explicit locale check may keep its retry control, never unlock.
      if (allowPausedRetry && state.withdrawn === localePauseMessage() && isTemporaryReadError(error)) return null;
      withdrawEditing('Your access changed. Editing is paused; your drafts are kept. Sign in again to check your access.');
      return false;
    }
    state.origins = fresh.embedOrigins || [];
    if (state.parentOrigin && !state.origins.includes(state.parentOrigin)) {
      withdrawEditing('This host page is no longer allowlisted. Editing is paused; your drafts are kept.');
      return false;
    }
    return confirmEditLocale(fresh);
  };
  const tFor = (k) => (k.translations || []).find((t) => t.localeCode === state.editLocale);
  // Page text can match the base locale too: a page rendered in a locale with no
  // saved translation still shows the source text, and that text names its key.
  const baseTextFor = (k) => {
    const row = (k.translations || []).find((t) => t.localeCode === state.project.baseLocale);
    return row && typeof row.value === 'string' ? row.value.trim() : '';
  };
  const identityForKey = key => {
    const saved = tFor(key);
    return saved ? { version: saved.version || 0, rowId: saved.rowId || null } : { version: 0, rowId: null };
  };
  const installKeySnapshot = keys => {
    const identities = {};
    for (const key of keys) identities[key.id] = identityForKey(key);
    state.keys = keys;
    state.identities = identities;
  };
  // A saved or explicitly adopted server value is the baseline for later
  // renders, including an intentionally empty value or a missing locale row.
  const rememberTranslation = (key, value, version, rowId) => {
    state.identities[key.id] = { version, rowId };
    const others = (key.translations || []).filter(t => t.localeCode !== state.editLocale);
    key.translations = value == null ? others : others.concat([{ localeCode: state.editLocale, value, version, rowId }]);
  };
  // Canonically equivalent input and saved text match without rewriting either.
  const searchText = value => value.normalize('NFC').toLowerCase();
  const activeQuery = () => searchText(state.keyFilter.trim());
  const matchesKeyText = (row, query) => {
    if (!query || searchText(row.querySelector('code').textContent).includes(query)) return true;
    const source = row.querySelector('.source-value[data-has-text="true"]');
    if (source && searchText(source.textContent).includes(query)) return true;
    // defaultValue is the confirmed baseline; value can contain a local draft.
    return !state.withdrawn && (!isEmbedded || state.parentOrigin) &&
      searchText(row.querySelector('textarea').defaultValue).includes(query);
  };
  const focusActiveFilter = () => {
    const fallback = state.missingOnly ? 'missing-filter' : state.draftsOnly ? 'draft-filter' : 'key-filter';
    document.getElementById(fallback)?.focus({ preventScroll: true });
  };
  const visibleDraftRows = () => [...root.querySelectorAll('li[data-key-id]:not([hidden])')]
    .filter(row => Object.hasOwn(state.drafts, row.dataset.keyId));
  const visibleDraftFields = (rows = visibleDraftRows()) => rows
    .map(row => row.querySelector('textarea'))
    .filter(field => field && !field.disabled && !field.readOnly);
  const refreshDraftNav = () => {
    const nav = document.getElementById('draft-nav');
    if (!nav) return;
    const total = Object.keys(state.drafts).length;
    const rows = total ? visibleDraftRows() : [];
    const fields = visibleDraftFields(rows);
    const hiddenCount = total - rows.length;
    const reveal = document.getElementById('show-all-drafts');
    const stepButtons = nav.querySelectorAll('#previous-draft, #next-draft');
    // Move focus only when its own button becomes hidden or unavailable.
    const active = document.activeElement;
    if (document.hasFocus() && nav.contains(active) &&
        (active === reveal ? hiddenCount === 0 : fields.length === 0)) focusActiveFilter();
    nav.hidden = total === 0;
    reveal.hidden = hiddenCount === 0;
    for (const button of stepButtons) button.disabled = fields.length === 0;
    const selected = fields.findIndex(field => field.closest('li').dataset.keyId === state.lastTargetFocus);
    const visiblePausedDraft = !fields.length && rows.some(row => row.querySelector('textarea').readOnly);
    const shownText = nav.hidden ? '' : fields.length === 0 ?
      (visiblePausedDraft ? 'Visible drafts are read-only.' : 'No unsaved drafts match the filters.') : selected === -1 ?
      fields.length + (fields.length === 1 ? ' visible draft.' : ' visible drafts.') :
      'Draft ' + (selected + 1) + ' of ' + fields.length + ': ' + fields[selected].closest('li').querySelector('code').textContent;
    const skipped = fields.length ? rows.length - fields.length : 0;
    const skippedText = skipped === 0 ? '' : ' ' + skipped +
      (skipped === 1 ? ' visible read-only draft is skipped.' : ' visible read-only drafts are skipped.');
    const hiddenText = hiddenCount && rows.length ? ' ' + hiddenCount +
      (hiddenCount === 1 ? ' draft hidden by filters.' : ' drafts hidden by filters.') : '';
    const text = shownText + (selected !== -1 && skipped ? '.' : '') + skippedText + hiddenText;
    const status = document.getElementById('draft-nav-status');
    if (status.textContent !== text) status.textContent = text;
  };
  const moveToDraft = step => {
    if (state.withdrawn || (isEmbedded && !state.parentOrigin)) return;
    const fields = visibleDraftFields();
    if (!fields.length) return;
    const selected = fields.findIndex(field => field.closest('li').dataset.keyId === state.lastTargetFocus);
    const next = selected === -1 ? (step > 0 ? 0 : fields.length - 1) : (selected + step + fields.length) % fields.length;
    fields[next].focus();
  };
  const visibleSourcePreviews = () => [...root.querySelectorAll('li[data-key-id]:not([hidden]) > .source-preview')];
  const refreshSourceToggle = () => {
    const button = document.getElementById('toggle-visible-sources');
    if (!button) return;
    const previews = visibleSourcePreviews();
    if (!previews.length && document.hasFocus() && document.activeElement === button) focusActiveFilter();
    button.disabled = previews.length === 0;
    const label = !previews.length || previews.some(preview => preview.open)
      ? 'Collapse visible sources' : 'Expand visible sources';
    if (button.textContent !== label) button.textContent = label;
  };
  const refreshVisibleCopyOption = () => {
    const button = document.getElementById('prepare-visible-draft-copy');
    if (!button) return;
    const count = visibleDraftRows().length;
    const show = count > 0 && count < Object.keys(state.drafts).length;
    if (!show && document.hasFocus() && document.activeElement === button) {
      const fallback = document.getElementById('prepare-draft-copy');
      (fallback?.hidden || fallback?.disabled ? document.getElementById('key-filter') : fallback)?.focus({ preventScroll: true });
    }
    button.hidden = !show;
  };
  const filterKeys = (note = '') => {
    const rows = root.querySelectorAll('li[data-key-id]');
    const status = document.getElementById('key-filter-status');
    if (!status) return;
    const query = activeQuery();
    const reset = document.getElementById('clear-filters');
    const resetHidden = !(query || state.draftsOnly || state.missingOnly);
    const resetHadFocus = document.activeElement === reset;
    reset.hidden = resetHidden;
    if (resetHidden && resetHadFocus) document.getElementById('key-filter').focus({ preventScroll: true });
    let visible = 0;
    let focusHidden = false;
    for (const row of rows) {
      const matchesText = matchesKeyText(row, query);
      const matchesDraft = !state.draftsOnly || Object.hasOwn(state.drafts, row.dataset.keyId);
      const matchesMissing = !state.missingOnly || row.dataset.missing === 'true';
      const hide = !matchesText || !matchesDraft || !matchesMissing;
      if (hide && row.contains(document.activeElement)) focusHidden = true;
      row.hidden = hide;
      if (!hide) visible++;
    }
    const empty = state.missingOnly
      ? (state.draftsOnly ? 'No missing translations with unsaved changes' : query ? 'No matching missing translations' : 'No missing translations')
      : state.draftsOnly ? (query ? 'No matching unsaved keys' : 'No unsaved changes') : 'No matching keys';
    const count = visible === 0 ? empty : visible + ' of ' + rows.length + ' keys';
    const label = note ? note + ' ' + count : count;
    if (status.textContent !== label) status.textContent = label;
    refreshDraftNav();
    refreshSourceToggle();
    refreshVisibleCopyOption();
    if (focusHidden) focusActiveFilter();
  };
  const refreshDraftFilter = (note = '') => {
    const button = document.getElementById('draft-filter');
    if (!button) return;
    const draftCount = Object.keys(state.drafts).length;
    const prepare = document.getElementById('prepare-draft-copy');
    if (prepare) {
      prepare.disabled = draftCount === 0;
      prepare.hidden = draftCount === 0 && document.getElementById('draft-copy-panel').hidden;
      const status = document.getElementById('draft-copy-status');
      if (status && preparedDraftCopy) {
        const { values, visibleOnly } = preparedDraftCopy;
        const changed = (!visibleOnly && draftCount !== values.size) || [...values].some(([id, text]) =>
          !Object.hasOwn(state.drafts, id) || state.drafts[id] !== text);
        const message = !changed ? '' : draftCount === 0
          ? 'No unsaved drafts remain. This copy contains earlier text.'
          : 'This copy is out of date. Prepare a new copy before using it.';
        if (status.textContent !== message) status.textContent = message;
      }
    }
    const text = 'Only unsaved (' + draftCount + ')';
    if (button.textContent !== text) button.textContent = text;
    button.setAttribute('aria-pressed', String(state.draftsOnly));
    if (state.draftsOnly || state.missingOnly) filterKeys(note);
    else { refreshDraftNav(); refreshVisibleCopyOption(); }
  };
  const canDiscard = row => row.isConnected && !state.withdrawn && (!isEmbedded || state.parentOrigin) &&
    !state.pausedKeys.has(row.dataset.keyId) &&
    !state.saving.has(row.dataset.keyId) && !row.querySelector('.conflict') && Object.hasOwn(state.drafts, row.dataset.keyId);
  const canUseSource = row => row.isConnected && !state.withdrawn && (!isEmbedded || state.parentOrigin) &&
    !state.pausedKeys.has(row.dataset.keyId) &&
    row.dataset.missing === 'true' && !state.saving.has(row.dataset.keyId) && !row.querySelector('.conflict') &&
    !Object.hasOwn(state.drafts, row.dataset.keyId) && row.querySelector('textarea').value === '' &&
    row.querySelector('.source-value')?.dataset.hasText === 'true';
  const setPreviewLanguage = (element, locale) => {
    if (locale && element.lang !== locale) element.lang = locale;
    else if (!locale && element.hasAttribute('lang')) element.removeAttribute('lang');
  };
  const refreshDraftActions = row => {
    row.querySelector('.discard').hidden = !canDiscard(row);
    const useSource = row.querySelector('.use-source');
    if (useSource) useSource.hidden = !canUseSource(row);
    const preview = row.querySelector('.saved-preview');
    if (!preview) return;
    const input = row.querySelector('textarea');
    const value = preview.querySelector('.saved-value');
    const hidden = !Object.hasOwn(state.drafts, row.dataset.keyId);
    if (hidden) {
      if (document.hasFocus() && preview.contains(document.activeElement)) input.focus({ preventScroll: true });
      preview.open = false;
      value.textContent = '';
      setPreviewLanguage(value, null);
    } else {
      const missing = row.dataset.missing === 'true';
      const hasText = !missing && input.defaultValue !== '';
      const message = missing ? 'No translation was loaded for this locale.' : input.defaultValue || 'Loaded translation is empty.';
      setPreviewLanguage(value, hasText ? state.editLocale : null);
      if (value.textContent !== message) value.textContent = message;
      value.classList.toggle('muted', !hasText);
    }
    preview.hidden = hidden;
  };
  const refreshUndoDiscard = () => {
    const panel = document.getElementById('discard-undo');
    if (!panel) return;
    panel.hidden = !state.lastDiscard;
    panel.querySelector('span').textContent = state.lastDiscard ? 'Draft discarded for ' + state.lastDiscard.keyName + '.' : '';
  };
  const clearUndoDiscard = (keyId) => {
    if (state.lastDiscard?.keyId !== keyId) return;
    state.lastDiscard = null;
    refreshUndoDiscard();
  };
  const clearKeyFilters = (note) => {
    state.keyFilter = '';
    state.draftsOnly = false;
    state.missingOnly = false;
    document.getElementById('key-filter').value = '';
    document.getElementById('missing-filter').setAttribute('aria-pressed', 'false');
    refreshDraftFilter();
    filterKeys(note);
  };
  const sourceFor = key => (key.translations || []).find(row => row.localeCode === state.project.baseLocale);
  const displaySource = (element, source) => {
    const hasText = Boolean(source && source.value !== '');
    element.dir = 'auto';
    element.dataset.hasText = String(hasText);
    setPreviewLanguage(element, hasText ? source.localeCode : null);
    element.classList.toggle('muted', !hasText);
    element.textContent = !source ? 'No saved source text.' : source.value === '' ? 'Saved source is empty.' : source.value;
  };
  const showKeyPause = row => {
    const input = row.querySelector('textarea');
    if (!input.disabled) input.readOnly = true;
    for (const button of row.querySelectorAll('.save, .conflict button')) button.disabled = true;
    let notice = row.querySelector('.key-change-status');
    if (!notice) {
      notice = document.createElement('p');
      notice.className = 'error key-change-status';
      notice.id = 'key-change-' + row.dataset.keyId;
      notice.textContent = 'Key changed or was removed. Copy any unsaved draft before reloading.';
      row.appendChild(notice);
    }
    input.setAttribute('aria-describedby', notice.id);
  };
  const pauseChangedKeys = byId => {
    const changed = state.keys.filter(key => byId.get(key.id)?.name !== key.name);
    for (const key of changed) {
      state.pausedKeys.add(key.id);
      const row = root.querySelector('li[data-key-id="' + CSS.escape(key.id) + '"]');
      if (row) {
        showKeyPause(row);
        refreshDraftActions(row);
      }
    }
    if (changed.length) refreshDraftNav();
    return changed.length > 0;
  };
  const branchPauseMessage = () => 'Branch "' + scopeLabel(state.branch) +
    '" is no longer available. Editing is paused. Copy unsaved drafts before reopening the editor.';
  const markBranchUnavailable = () => {
    state.branchUnavailable = true;
    pauseChangedKeys(new Map());
    const alert = document.getElementById('branch-unavailable');
    alert.hidden = false;
    alert.textContent = branchPauseMessage();
    for (const id of ['refresh-source', 'refresh-saved', 'source-refresh-status', 'saved-refresh-status', 'edit-shortcut']) {
      const control = document.getElementById(id);
      if (control) control.hidden = true;
    }
    // The detecting refresh just revalidated this established parent.
    // Report availability only, never a branch name, keys, or draft text.
    notifyParentAvailability('ol:paused', 'branch-unavailable');
  };
  const readRefreshKeys = async control => {
    let keys;
    try {
      keys = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(state.branch));
    } catch (error) {
      if (error.status !== 404) throw error;
      // Distinguish a missing branch from a project/permission loss.
      if (control.isConnected && !state.withdrawn && !state.branchUnavailable && await revalidate() &&
          control.isConnected && !state.withdrawn && !state.branchUnavailable) markBranchUnavailable();
      return null;
    }
    if (!control.isConnected || state.withdrawn || state.branchUnavailable || !(await revalidate()) ||
        !control.isConnected || state.withdrawn || state.branchUnavailable) return null;
    if (!Array.isArray(keys)) throw new TypeError('Invalid key list');
    return keys;
  };
  const createKeyRow = (key, { showSource, disabled, localePaused }) => {
    const t = tFor(key);
    const draft = state.drafts[key.id];
    const li = document.createElement('li');
    li.dataset.keyId = key.id;
    li.dataset.missing = String(!t);
    li.innerHTML = (isEmbedded ? '<span class="host-selection-label">Selected from host page</span>' : '') +
      '<code></code><textarea rows="2" dir="auto"></textarea><button type="button" class="save">Save</button><div class="row-footer"><span class="muted st" role="status"></span><button type="button" class="discard" hidden>Discard draft</button></div>';
    li.querySelector('code').textContent = key.name;
    if (showSource) {
      const preview = document.createElement('details');
      preview.className = 'source-preview';
      preview.open = !state.foldedSources.has(key.id);
      preview.addEventListener('toggle', () => {
        if (!preview.isConnected || state.foldedSources.has(key.id) === !preview.open) return;
        if (preview.open) state.foldedSources.delete(key.id);
        else state.foldedSources.add(key.id);
        refreshSourceToggle();
      });
      const label = document.createElement('summary');
      label.className = 'muted';
      label.textContent = 'Source (' + state.project.baseLocale + ')';
      const value = document.createElement('div');
      value.className = 'source-value';
      displaySource(value, sourceFor(key));
      const useSource = document.createElement('button');
      useSource.type = 'button';
      useSource.className = 'use-source';
      useSource.hidden = true;
      useSource.textContent = 'Use source as draft';
      useSource.setAttribute('aria-label', 'Use source as draft for ' + key.name + ' (' + state.editLocale + ')');
      useSource.addEventListener('click', () => {
        if (!preview.open || !canUseSource(li)) return;
        const source = sourceFor(key);
        if (!source?.value) return;
        const target = li.querySelector('textarea');
        clearUndoDiscard(key.id);
        target.value = source.value;
        trackDraft(key.id, target);
        refreshDraftActions(li);
        refreshDraftFilter();
        const message = li.querySelector('.st');
        message.className = 'muted st';
        message.textContent = 'Source copied into draft. Not saved.';
        target.focus({ preventScroll: true });
      });
      preview.append(label, value, useSource);
      li.prepend(preview);
    }
    if (!disabled) {
      const savedPreview = document.createElement('details');
      savedPreview.className = 'saved-preview';
      savedPreview.hidden = true;
      savedPreview.innerHTML = '<summary>Loaded saved translation</summary><div class="saved-value" dir="auto"></div>';
      li.appendChild(savedPreview);
    }
    const input = li.querySelector('textarea');
    const save = li.querySelector('.save');
    const rowLabel = key.name + ' (' + state.editLocale + ')';
    input.setAttribute('aria-label', 'Translation for ' + rowLabel);
    save.setAttribute('aria-label', 'Save ' + rowLabel);
    if (!disabled) {
      input.setAttribute('aria-describedby', 'edit-shortcut');
      input.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter Control+Shift+Enter Meta+Shift+Enter');
      save.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
    }
    const discard = li.querySelector('.discard');
    discard.setAttribute('aria-label', 'Discard draft for ' + rowLabel);
    const status = li.querySelector('.st');
    // Keep the confirmed baseline separate from a draft rendered into the field.
    setTranslationValue(input, t ? t.value : '');
    if (draft !== undefined) input.value = draft;
    // Let the editor recover their own draft without editing or saving it.
    // An access or origin pause still disables the translation fields.
    input.readOnly = localePaused && draft !== undefined;
    input.disabled = Boolean(disabled) && !input.readOnly;
    save.disabled = Boolean(disabled) || state.saving.has(key.id);
    const dirty = trackDraft(key.id, input);
    status.textContent = state.saving.has(key.id) ? 'Saving...' : dirty ? 'Unsaved changes' : '';
    input.addEventListener('focus', () => {
      state.lastTargetFocus = key.id;
      refreshDraftNav();
    });
    input.addEventListener('input', () => {
      clearUndoDiscard(key.id);
      const changed = trackDraft(key.id, input);
      refreshDraftActions(li);
      refreshDraftFilter();
      if (state.saving.has(key.id) || li.querySelector('.conflict') || status.classList.contains('error')) return;
      const label = changed ? 'Unsaved changes' : '';
      if (status.textContent !== label) status.textContent = label;
      status.className = 'muted st';
    });
    input.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || event.key !== 'Enter' ||
          event.ctrlKey === event.metaKey || event.altKey || input.disabled || input.readOnly) return;
      event.preventDefault();
      if (event.repeat || li.hidden || save.disabled || readTranslationValue(input) === input.defaultValue || li.querySelector('.conflict')) return;
      void saveRow(li, undefined, input, event.shiftKey);
    });
    discard.addEventListener('click', () => {
      if (!canDiscard(li)) return;
      state.lastDiscard = { keyId: key.id, keyName: key.name, baseline: input.defaultValue, value: state.drafts[key.id] };
      refreshUndoDiscard();
      setTranslationValue(input, input.defaultValue);
      trackDraft(key.id, input);
      refreshDraftActions(li);
      refreshDraftFilter();
      status.textContent = 'Draft discarded';
      status.className = 'muted st';
      if (li.hidden) document.getElementById('draft-filter')?.focus({ preventScroll: true });
      else input.focus({ preventScroll: true });
    });
    save.addEventListener('click', () => saveRow(li));
    if (state.pausedKeys.has(key.id)) showKeyPause(li);
    return li;
  };
  const render = () => {
    preparedDraftCopy = null;
    const locked = isEmbedded && !state.parentOrigin && !state.withdrawn;
    const disabled = state.withdrawn || locked;
    const showSource = !disabled && state.editLocale !== state.project.baseLocale;
    const localePaused = state.withdrawn === localePauseMessage();
    const connectionText = state.parentOrigin && !state.withdrawn ? 'Connected to host ' + state.parentOrigin :
      'Waiting for the host page. This frame answers only allowlisted origins; saves happen only here, never from host messages.';
    root.innerHTML = '<header class="bar"><strong id="frame-title" tabindex="-1">Open-locale</strong><span class="muted">in-context - ' + esc(state.project.name) +
      ' (' + esc(state.branch) + ', editing <code>' + esc(state.editLocale) + '</code>)</span></header>' +
      (state.withdrawn ? '<p class="error" role="alert" id="withdrawn">' + esc(state.withdrawn) + '</p>' : '') +
      (localePaused ? '<div class="locale-retry"><button id="check-locale" type="button">Check locale again</button>' +
        '<div class="muted" role="status" id="locale-check-status"></div></div>' :
        '<div class="ok" role="status" id="locale-recovery-status"></div>') +
      (locked ? '<p class="error" id="locked" tabindex="-1">Editing is locked until the host page connects over the allowlisted-origin handshake.</p>' : '') +
      (localePaused ? '' : '<p class="muted" id="conn">' + esc(connectionText) + '</p>') +
      '<p class="error" id="branch-unavailable" role="alert"' + (state.branchUnavailable && !state.withdrawn ?
        '>' + esc(branchPauseMessage()) : ' hidden>') + '</p>' +
      (showSource && state.keys.length && !state.branchUnavailable ? '<div class="source-refresh"><button type="button" id="refresh-source">Refresh source text</button>' +
        '<div class="muted" role="status" id="source-refresh-status"></div></div>' : '') +
      (!disabled && !state.branchUnavailable ? '<div class="source-refresh"><button type="button" id="refresh-saved">' +
        (state.keys.length ? 'Refresh saved translations' : 'Check for keys') + '</button>' +
        '<div class="muted" role="status" id="saved-refresh-status"></div></div>' : '') +
      (canPrepareDraftCopy() && state.keys.length ? '<div class="draft-copy">' +
        '<div class="draft-copy-actions"><button type="button" id="prepare-draft-copy" aria-controls="draft-copy-panel" aria-expanded="false" hidden>Prepare draft copy</button>' +
        '<button type="button" id="prepare-visible-draft-copy" aria-controls="draft-copy-panel" aria-expanded="false" hidden>Prepare visible drafts only</button></div>' +
        '<div class="draft-copy-panel" id="draft-copy-panel" hidden></div></div>' : '') +
      (state.keys.length ? '<div class="key-filter"><label for="key-filter">' +
        (disabled ? 'Find a key' : showSource ? 'Find a key, source text, or saved translation' : 'Find a key or saved translation') + '</label>' +
        '<input id="key-filter" type="search" dir="auto" maxlength="200" aria-describedby="key-filter-status">' +
        '<button id="draft-filter" type="button" aria-pressed="false"></button>' +
        '<button id="missing-filter" type="button" aria-pressed="false">Only missing</button>' +
        '<button id="clear-filters" type="button" hidden>Clear filters</button>' +
        '<span class="muted" id="key-filter-status" role="status"></span></div>' : '') +
      (showSource && state.keys.length ? '<div class="source-refresh"><button type="button" id="toggle-visible-sources">Collapse visible sources</button></div>' : '') +
      (canPrepareDraftCopy() && state.keys.length ? '<div class="draft-nav" id="draft-nav" role="group" aria-label="' +
        (localePaused ? 'Read-only draft recovery' : 'Visible draft navigation') + '" hidden>' +
        (localePaused ? '' : '<button type="button" id="previous-draft">Previous draft</button><button type="button" id="next-draft">Next draft</button>') +
        '<button type="button" id="show-all-drafts" hidden>Show all drafts</button>' +
        '<span class="muted" id="draft-nav-status" role="status"></span></div>' : '') +
      (!disabled ? '<div class="discard-undo" id="discard-undo" hidden><span class="muted" role="status"></span>' +
        '<button id="undo-discard" type="button">Undo discard</button></div>' : '') +
      (!disabled && state.keys.length && !state.branchUnavailable ? '<p class="muted" id="edit-shortcut">Save a draft: Ctrl+Enter or Command+Enter. Add Shift to go to the next visible draft.</p>' : '') +
      (isEmbedded && !disabled && state.keys.length ? '<div id="host-selection-status" role="status"></div>' : '') +
      '<ul></ul>' + (state.keys.length ? '' : '<p class="muted">No keys on this branch.</p>');
    const sourceToggle = document.getElementById('toggle-visible-sources');
    sourceToggle?.addEventListener('click', () => {
      if (!sourceToggle.isConnected || sourceToggle.disabled || state.withdrawn || (isEmbedded && !state.parentOrigin)) return;
      const previews = visibleSourcePreviews();
      const open = !previews.some(preview => preview.open);
      for (const preview of previews) {
        const keyId = preview.closest('li').dataset.keyId;
        if (open) state.foldedSources.delete(keyId);
        else state.foldedSources.add(keyId);
        preview.open = open;
      }
      refreshSourceToggle();
    });
    document.getElementById('previous-draft')?.addEventListener('click', () => moveToDraft(-1));
    document.getElementById('next-draft')?.addEventListener('click', () => moveToDraft(1));
    const revealDrafts = document.getElementById('show-all-drafts');
    revealDrafts?.addEventListener('click', () => {
      if (!revealDrafts.isConnected || revealDrafts.hidden || !canPrepareDraftCopy()) return;
      state.keyFilter = '';
      state.missingOnly = false;
      state.draftsOnly = true;
      document.getElementById('key-filter').value = '';
      document.getElementById('missing-filter').setAttribute('aria-pressed', 'false');
      refreshDraftFilter('Showing all unsaved drafts.');
      focusActiveFilter();
    });
    const prepare = document.getElementById('prepare-draft-copy');
    const prepareVisible = document.getElementById('prepare-visible-draft-copy');
    const openDraftCopy = (trigger, visibleOnly) => {
      if (!trigger.isConnected || trigger.disabled || trigger.hidden || !canPrepareDraftCopy()) return;
      const visibleIds = visibleOnly ? new Set(visibleDraftRows().map(row => row.dataset.keyId)) : null;
      const draftKeys = state.keys.filter(key => Object.hasOwn(state.drafts, key.id) && (!visibleIds || visibleIds.has(key.id)));
      if (!draftKeys.length) return;
      const values = new Map(draftKeys.map(key => [key.id, state.drafts[key.id]]));
      preparedDraftCopy = { values, visibleOnly };
      const drafts = draftKeys.map(key => ({ key: key.name, text: values.get(key.id) }));
      const panel = document.getElementById('draft-copy-panel');
      panel.innerHTML = '<label for="draft-copy-text">Local draft copy</label>' +
        '<p class="muted" id="draft-copy-hint">Copy the selected text if it matches the drafts you need. ' +
        'Nothing was saved or sent. A pending save may still finish. Not an import file.</p>' +
        '<p id="draft-copy-status" class="draft-copy-status" role="status"></p>' +
        '<textarea id="draft-copy-text" aria-describedby="draft-copy-hint draft-copy-status" rows="6" readonly spellcheck="false"></textarea>' +
        '<button type="button" id="close-draft-copy">Close draft copy</button>';
      panel.querySelector('label').textContent = (visibleOnly ? 'Visible draft copy (' : 'Local draft copy (') +
        drafts.length + (drafts.length === 1 ? ' draft)' : ' drafts)');
      if (visibleOnly) panel.querySelector('#draft-copy-hint').prepend('Includes only drafts visible when prepared. ');
      const text = panel.querySelector('textarea');
      text.value = JSON.stringify({ kind: 'open-locale-in-context-draft-copy', version: 1,
        branch: state.branch, locale: state.editLocale, drafts }, null, 2);
      panel.hidden = false;
      prepare.setAttribute('aria-expanded', String(!visibleOnly));
      prepareVisible.setAttribute('aria-expanded', String(visibleOnly));
      panel.querySelector('#close-draft-copy').addEventListener('click', () => {
        preparedDraftCopy = null;
        panel.replaceChildren();
        panel.hidden = true;
        prepare.setAttribute('aria-expanded', 'false');
        prepareVisible.setAttribute('aria-expanded', 'false');
        refreshDraftFilter();
        const fallback = prepare.disabled ? document.getElementById('key-filter') : prepare;
        (trigger.hidden || trigger.disabled ? fallback : trigger)?.focus({ preventScroll: true });
      });
      text.focus({ preventScroll: true });
      text.select();
    };
    prepare?.addEventListener('click', () => openDraftCopy(prepare, false));
    prepareVisible?.addEventListener('click', () => openDraftCopy(prepareVisible, true));
    const checkLocale = document.getElementById('check-locale');
    if (checkLocale) checkLocale.addEventListener('click', async () => {
      const status = document.getElementById('locale-check-status');
      checkLocale.disabled = true;
      status.textContent = 'Checking locale…';
      try {
        const available = await revalidate({ allowPausedRetry: true });
        if (!checkLocale.isConnected || state.withdrawn !== localePauseMessage()) return;
        if (available === null) {
          status.textContent = 'Could not check the locale right now. Try again. No drafts were saved.';
          return;
        }
        if (!available) {
          status.textContent = 'The locale is still unavailable. No drafts were saved.';
          return;
        }
        state.withdrawn = null;
        render();
        document.getElementById('locale-recovery-status').textContent = 'Editing is available again. No drafts were saved.';
        if (!state.branchUnavailable) notifyParentAvailability('ol:resumed', 'locale-unavailable');
        document.getElementById('key-filter')?.focus();
      } finally {
        if (checkLocale.isConnected) checkLocale.disabled = false;
      }
    });
    const refreshSource = document.getElementById('refresh-source');
    if (refreshSource) refreshSource.addEventListener('click', async () => {
      if (!refreshSource.isConnected || refreshSource.disabled || state.withdrawn || state.branchUnavailable) return;
      const status = document.getElementById('source-refresh-status');
      refreshSource.disabled = true;
      status.textContent = 'Refreshing source text…';
      try {
        if (!(await revalidate()) || !refreshSource.isConnected) return;
        const keys = await readRefreshKeys(refreshSource);
        if (!keys) return;
        const byId = new Map(keys.map(key => [key.id, key]));
        if (pauseChangedKeys(byId)) {
          status.textContent = 'Loaded keys changed. Showing the previous source text. Editing is paused on affected rows.';
          return;
        }
        const previews = new Map([...root.querySelectorAll('li[data-key-id]')].map(row =>
          [row.dataset.keyId, row]));
        for (const key of state.keys) {
          if (state.pausedKeys.has(key.id)) continue;
          const source = sourceFor(byId.get(key.id));
          const other = (key.translations || []).filter(row => row.localeCode !== state.project.baseLocale);
          key.translations = source ? other.concat([source]) : other;
          const row = previews.get(key.id);
          if (row) {
            displaySource(row.querySelector('.source-value'), source);
            refreshDraftActions(row);
          }
        }
        if (state.keyFilter.trim()) filterKeys();
        status.textContent = byId.size > state.keys.length
          ? 'New keys are available. Refreshed source for loaded keys only. Copy any unsaved drafts before reloading.'
          : 'Source text refreshed. No translations were saved.';
      } catch {
        if (refreshSource.isConnected) status.textContent = 'Could not refresh source text. Showing the previous source text.';
      } finally {
        if (refreshSource.isConnected) refreshSource.disabled = false;
      }
    });
    const refreshSaved = document.getElementById('refresh-saved');
    if (refreshSaved) refreshSaved.addEventListener('click', async () => {
      if (!refreshSaved.isConnected || refreshSaved.disabled || refreshSaved.getAttribute('aria-disabled') === 'true' ||
          state.withdrawn || state.branchUnavailable || (isEmbedded && !state.parentOrigin)) return;
      const status = document.getElementById('saved-refresh-status');
      const hadFocus = document.activeElement === refreshSaved;
      const wasEmpty = state.keys.length === 0;
      const startingIdentities = new Map(state.keys.map(key => [key.id, state.identities[key.id]]));
      if (wasEmpty) refreshSaved.setAttribute('aria-disabled', 'true');
      else refreshSaved.disabled = true;
      status.textContent = wasEmpty ? 'Checking for keys…' : 'Checking saved translations…';
      try {
        if (!(await revalidate()) || !refreshSaved.isConnected) return;
        const keys = await readRefreshKeys(refreshSaved);
        if (!keys) return;
        if (wasEmpty) {
          if (!keys.length) {
            status.textContent = 'This branch is still empty. No translations were saved.';
            return;
          }
          const restoreFocus = document.hasFocus() && document.activeElement === refreshSaved;
          installKeySnapshot(keys);
          render();
          document.getElementById('saved-refresh-status').textContent = 'Loaded ' + keys.length +
            (keys.length === 1 ? ' key.' : ' keys.') + ' No translations were saved.';
          if (restoreFocus) focusEditorStart();
          return;
        }
        const byId = new Map(keys.map(key => [key.id, key]));
        if (pauseChangedKeys(byId)) {
          status.textContent = 'Loaded keys changed. Showing the previous translations. Editing is paused on affected rows.';
          return;
        }
        const rows = new Map([...root.querySelectorAll('li[data-key-id]')].map(row => [row.dataset.keyId, row]));
        let kept = 0;
        for (const key of state.keys) {
          const row = rows.get(key.id);
          const field = row?.querySelector('textarea');
          // A completed save or Use latest replaces the identity object even
          // when its text is equal. An older refresh must not override it.
          if (!field || state.pausedKeys.has(key.id) || state.saving.has(key.id) || state.identities[key.id] !== startingIdentities.get(key.id) ||
              Object.hasOwn(state.drafts, key.id) || row.querySelector('.conflict') || readTranslationValue(field) !== field.defaultValue) {
            kept++;
            continue;
          }
          const saved = tFor(byId.get(key.id));
          const value = saved?.value ?? '';
          const version = saved?.version ?? 0;
          const rowId = saved?.rowId ?? null;
          const baseline = state.identities[key.id];
          if (value !== field.defaultValue || version !== baseline?.version || rowId !== baseline?.rowId || row.dataset.missing !== String(!saved)) {
            if (value !== field.defaultValue) setTranslationValue(field, value);
            rememberTranslation(key, saved?.value ?? null, version, rowId);
            row.dataset.missing = String(!saved);
            clearUndoDiscard(key.id);
            const rowStatus = row.querySelector('.st');
            rowStatus.textContent = '';
            rowStatus.className = 'muted st';
            refreshDraftActions(row);
          }
        }
        const count = state.keys.length - kept;
        const existing = new Map(state.keys.map(key => [key.id, key]));
        const added = keys.filter(key => !existing.has(key.id));
        if (added.length) {
          // Add only new rows. Old DOM, draft baselines, conflicts, and pending saves stay in place.
          const additions = new Map(added.map(key => [key.id, createKeyRow(key, { showSource, disabled, localePaused })]));
          const list = root.querySelector('ul');
          let next = null;
          for (let i = keys.length - 1; i >= 0; i--) {
            const key = keys[i];
            const newRow = additions.get(key.id);
            if (newRow) {
              state.identities[key.id] = identityForKey(key);
              list.insertBefore(newRow, next);
              refreshDraftActions(newRow);
            }
            next = newRow || rows.get(key.id);
          }
          state.keys = keys.map(key => existing.get(key.id) || key);
        }
        filterKeys();
        status.textContent = (count === 0 ? 'No loaded keys were refreshed.' : 'Refreshed ' + count + (count === 1 ? ' loaded key.' : ' loaded keys.')) +
          (added.length ? ' Loaded ' + added.length + (added.length === 1 ? ' new key.' : ' new keys.') : '') +
          (kept ? ' Left ' + kept + (kept === 1 ? ' row' : ' rows') + ' with local work unchanged.' : '') +
          ' No translations were saved.';
      } catch {
        if (refreshSaved.isConnected) status.textContent = wasEmpty ? 'Could not check for keys. Try again.' :
          'Could not refresh saved translations. Showing the previous translations.';
      } finally {
        if (refreshSaved.isConnected) {
          refreshSaved.removeAttribute('aria-disabled');
          refreshSaved.disabled = false;
          if (!wasEmpty && hadFocus && document.hasFocus() && document.activeElement === document.body) refreshSaved.focus({ preventScroll: true });
        }
      }
    });
    const undoDiscard = document.getElementById('undo-discard');
    if (undoDiscard) undoDiscard.addEventListener('click', () => {
      const previous = state.lastDiscard;
      if (!previous || !undoDiscard.isConnected || state.withdrawn || (isEmbedded && !state.parentOrigin)) return;
      const row = root.querySelector('li[data-key-id="' + CSS.escape(previous.keyId) + '"]');
      const input = row?.querySelector('textarea');
      if (!input || input.disabled || input.readOnly || input.defaultValue !== previous.baseline ||
          state.saving.has(previous.keyId) || Object.hasOwn(state.drafts, previous.keyId)) {
        clearUndoDiscard(previous.keyId);
        return;
      }
      input.value = previous.value;
      trackDraft(previous.keyId, input);
      clearUndoDiscard(previous.keyId);
      row.querySelector('.st').textContent = 'Draft restored. Not saved.';
      refreshDraftActions(row);
      refreshDraftFilter();
      if (row.hidden) clearKeyFilters('Filter cleared to show the restored draft.');
      input.focus();
    });
    const rows = document.createDocumentFragment();
    for (const key of state.keys) rows.appendChild(createKeyRow(key, { showSource, disabled, localePaused }));
    root.querySelector('ul').appendChild(rows);
    for (const row of root.querySelectorAll('li[data-key-id]')) refreshDraftActions(row);
    refreshUndoDiscard();
    const filter = document.getElementById('key-filter');
    if (filter) {
      filter.value = state.keyFilter;
      filter.disabled = locked;
      filter.addEventListener('input', () => { state.keyFilter = filter.value; filterKeys(); });
      const reset = document.getElementById('clear-filters');
      reset.disabled = locked;
      reset.addEventListener('click', () => {
        if (!reset.isConnected || reset.disabled || reset.hidden) return;
        clearKeyFilters('Filters cleared.');
        filter.focus({ preventScroll: true });
      });
      const drafts = document.getElementById('draft-filter');
      drafts.disabled = locked;
      drafts.addEventListener('click', () => {
        state.draftsOnly = !state.draftsOnly;
        refreshDraftFilter();
        if (!state.draftsOnly) filterKeys();
      });
      const missing = document.getElementById('missing-filter');
      missing.disabled = locked;
      missing.setAttribute('aria-pressed', String(state.missingOnly));
      missing.addEventListener('click', () => {
        state.missingOnly = !state.missingOnly;
        missing.setAttribute('aria-pressed', String(state.missingOnly));
        filterKeys();
      });
      refreshDraftFilter();
      if (!state.draftsOnly && !state.missingOnly) filterKeys();
    }
  };
  const saveRow = async (li, forceIdentity, keyboardField, advanceDraft = false) => {
    if (state.withdrawn || !li.isConnected) return;
    if (isEmbedded && !state.parentOrigin) return; // locked: no handshake yet
    const keyId = li.getAttribute('data-key-id');
    if (state.saving.has(keyId) || state.pausedKeys.has(keyId)) return;
    const liveRow = () => root.querySelector('li[data-key-id="' + CSS.escape(keyId) + '"]');
    const key = state.keys.find((k) => k.id === keyId);
    const input = li.querySelector('textarea');
    const value = readTranslationValue(input);
    const st = li.querySelector('.st');
    clearUndoDiscard(keyId);
    state.saving.add(keyId);
    const saveButton = li.querySelector('.save');
    const saveHadFocus = document.activeElement === saveButton;
    saveButton.disabled = true;
    refreshDraftActions(li);
    st.textContent = 'Saving...'; st.className = 'muted st';
    const old = li.querySelector('.conflict');
    if (old) old.remove();
    // Writes revalidate trust at save time too, not only on host messages:
    // a withdrawn origin or lost membership must not accept ongoing writes.
    try {
      if (!(await revalidate()) || state.pausedKeys.has(keyId)) return;
      const identity = forceIdentity || state.identities[keyId] || { version: 0, rowId: null };
      const saved = await api('/projects/' + projectId + '/keys/' + keyId + '/translations', {
        method: 'PUT',
        body: { locale: state.editLocale, value, expectedVersion: identity.version, ...(identity.rowId ? { expectedRowId: identity.rowId } : {}) },
      });
      rememberTranslation(key, saved.value, saved.version, saved.rowId);
      const current = liveRow();
      if (current) {
        const wasMissing = current.dataset.missing === 'true';
        current.dataset.missing = 'false';
        const currentInput = current.querySelector('textarea');
        const currentStatus = current.querySelector('.st');
        currentInput.defaultValue = saved.value;
        const newer = trackDraft(keyId, currentInput);
        const canAdvance = advanceDraft && !newer && !state.withdrawn && !state.pausedKeys.has(keyId) &&
          !current.hidden && keyboardField === currentInput && document.hasFocus() && document.activeElement === currentInput;
        currentStatus.textContent = newer ? 'Earlier text saved. Newer edits are not saved.' : 'Saved';
        currentStatus.className = newer ? 'muted st' : 'ok st';
        // When a slow save fills a missing row, do not hide the text the
        // editor typed while it was in flight. Preserve their other filters.
        const keepNewerVisible = newer && wasMissing && state.missingOnly && !current.hidden;
        if (keepNewerVisible) {
          state.missingOnly = false;
          document.getElementById('missing-filter').setAttribute('aria-pressed', 'false');
        }
        const wasVisible = !current.hidden;
        const searchStopsMatching = wasVisible && !matchesKeyText(current, activeQuery());
        const clearSearchForDraft = newer && searchStopsMatching;
        if (clearSearchForDraft) {
          state.keyFilter = '';
          document.getElementById('key-filter').value = '';
        }
        refreshDraftFilter();
        if (clearSearchForDraft && keepNewerVisible) filterKeys('Search and Only missing were cleared to keep your newer draft visible.');
        else if (clearSearchForDraft) filterKeys('Search was cleared to keep your newer draft visible.');
        else if (keepNewerVisible) filterKeys('Only missing was turned off to keep your newer draft visible.');
        else if (activeQuery()) filterKeys(searchStopsMatching ? 'Saved. Search no longer matches this key.' : '');
        if (canAdvance) {
          const remaining = visibleDraftFields().filter(field => !state.saving.has(field.closest('li').dataset.keyId));
          const next = remaining.find(field => current.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING) || remaining[0];
          next?.focus();
        }
        // Disabling the focused Save button may move focus to the document
        // body. Restore a useful focus point only if this save hid its row,
        // not when someone has already moved on to another control.
        if (saveHadFocus && current === li && wasVisible && current.hidden && document.hasFocus() &&
            document.activeElement === document.body) {
          focusActiveFilter();
        }
      }
    } catch (e) {
      if (e.status === 409) {
        // Re-read the current server value so the conflict UI shows truth,
        // not the value from the error body alone.
        let current = e.body && e.body.currentValue, currentVersion = e.body && e.body.currentVersion, currentRowId = e.body && e.body.currentRowId;
        try {
          const fresh = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(state.branch));
          const fk = fresh.find((x) => x.id === keyId);
          const ft = fk && (fk.translations || []).find((t) => t.localeCode === state.editLocale);
          if (ft) { current = ft.value; currentVersion = ft.version; currentRowId = ft.rowId; }
          else { current = null; currentVersion = 0; currentRowId = null; }
        } catch { /* keep error-body values */ }
        if (state.pausedKeys.has(keyId)) return;
        st.textContent = '';
        const box = document.createElement('div');
        box.className = 'conflict';
        box.innerHTML = '<h2 class="conflict-title" tabindex="-1">Translation conflict</h2>' +
          '<div>This translation changed on the server. Current value:</div><div class="cur" dir="auto"></div>' +
          '<div class="conflict-actions"><button type="button" class="use-latest">Use latest</button>' +
          '<button type="button" class="overwrite">Overwrite with my text</button>' +
          '<button type="button" class="keep-draft">Keep editing draft</button></div>';
        const currentText = box.querySelector('.cur');
        setPreviewLanguage(currentText, current ? state.editLocale : null);
        currentText.textContent = current == null ? '(no text available)' : current === '' ? '(saved empty)' : current;
        const useLatest = box.querySelector('.use-latest');
        useLatest.addEventListener('click', () => {
          if (!box.isConnected || state.withdrawn || state.pausedKeys.has(keyId) || (isEmbedded && !state.parentOrigin)) return;
          const hadFocus = document.activeElement === useLatest;
          setTranslationValue(input, current || '');
          rememberTranslation(key, current, currentVersion || 0, currentRowId || null);
          li.dataset.missing = String(current == null);
          delete state.drafts[keyId];
          const searchStopsMatching = !li.hidden && !matchesKeyText(li, activeQuery());
          refreshDraftFilter();
          if (activeQuery()) filterKeys(searchStopsMatching ? 'Loaded latest. Search no longer matches this key.' : '');
          box.remove();
          refreshDraftActions(li);
          st.textContent = 'Loaded latest. No changes saved.'; st.className = 'muted st';
          // When a filter just hid the row, filterKeys has already moved focus.
          if (hadFocus && !li.hidden) input.focus({ preventScroll: true });
        });
        const keepDraft = box.querySelector('.keep-draft');
        keepDraft.addEventListener('click', () => {
          if (!box.isConnected || state.withdrawn || state.pausedKeys.has(keyId) || (isEmbedded && !state.parentOrigin)) return;
          const hadFocus = document.activeElement === keepDraft;
          // Closing the comparison does not adopt the newer server identity.
          const dirty = trackDraft(keyId, input);
          box.remove();
          st.textContent = dirty ? 'Draft kept. Nothing was saved. Saving may still show a conflict.' : 'Conflict closed. Nothing was saved.';
          st.className = 'muted st';
          refreshDraftActions(li);
          refreshDraftFilter();
          if (hadFocus) {
            if (li.hidden) focusActiveFilter();
            else input.focus({ preventScroll: true });
          }
        });
        // Overwrite re-runs saveRow, which revalidates trust and permissions
        // again before any write is attempted.
        box.querySelector('.overwrite').addEventListener('click', () => { saveRow(li, { version: currentVersion || 0, rowId: currentRowId || null }); });
        li.appendChild(box);
        // Announce the conflict to the editor who triggered the save, unless
        // they moved to another control or typed something newer in the field.
        const focusWasOnSave = saveHadFocus && (document.activeElement === document.body || document.activeElement === saveButton);
        const focusStayedOnDraft = keyboardField && keyboardField === document.activeElement && readTranslationValue(input) === value;
        if (li.isConnected && !li.hidden && !state.withdrawn && document.hasFocus() && (focusWasOnSave || focusStayedOnDraft)) {
          box.querySelector('.conflict-title').focus();
        }
      } else if (e.status === 403) {
        st.textContent = 'No write access for ' + state.editLocale; st.className = 'error st';
      } else {
        st.textContent = 'Save failed (' + e.message + ')'; st.className = 'error st';
      }
    } finally {
      state.saving.delete(keyId);
      const current = liveRow();
      if (current) {
        const currentInput = current.querySelector('textarea');
        current.querySelector('.save').disabled = currentInput.disabled || currentInput.readOnly;
        refreshDraftActions(current);
        const status = current.querySelector('.st');
        if (status.textContent === 'Saving...') status.textContent = state.withdrawn || state.pausedKeys.has(keyId)
          ? (Object.hasOwn(state.drafts, keyId) ? 'Unsaved changes' : '') : 'Check the latest value before saving again.';
      }
    }
  };
  const renderScopeError = (message) => {
    state.project = null;
    state.keys = [];
    root.innerHTML = '<header class="bar"><strong>Open-locale</strong><span class="muted">in-context</span></header>' +
      '<p class="error scope-error" role="alert"></p>';
    root.querySelector('.scope-error').textContent = message;
  };
  const focusEditorStart = () => (root.querySelector('#locked') || root.querySelector('#key-filter:not(:disabled)') ||
    root.querySelector('#frame-title'))?.focus();
  const renderLoadRetry = restoreFocus => {
    renderScopeError('The editor could not load right now. Your session has not been cleared.');
    const controls = document.createElement('div');
    controls.className = 'locale-retry';
    controls.innerHTML = '<button type="button" id="retry-load">Retry loading editor</button>' +
      '<span id="retry-load-status" class="muted" role="status"></span>';
    root.appendChild(controls);
    const button = controls.querySelector('button');
    if (restoreFocus) button.focus();
    button.addEventListener('click', () => {
      if (!button.isConnected || button.getAttribute('aria-disabled') === 'true') return;
      // Keep focus anchored while pending; another activation is still ignored.
      button.setAttribute('aria-disabled', 'true');
      controls.querySelector('[role="status"]').textContent = 'Retrying…';
      void load(button);
    });
  };
  const scopeLabel = value => value.length > 80 ? value.slice(0, 80) + '…' : value;
  const load = async retryButton => {
    const retryHasFocus = () => retryButton && document.hasFocus() && document.activeElement === retryButton;
    try {
      const project = await api('/projects/' + projectId);
      const repeated = ['branch', 'locale'].filter(name => qs.getAll(name).length > 1);
      if (repeated.length) {
        const names = repeated.map(name => '"' + name + '"').join(' and ');
        renderScopeError('The iframe URL repeats ' + names + '. Keep one value for each setting and reload the page.');
        return;
      }
      const locale = state.editLocale || project.baseLocale;
      if (!project.locales?.some(item => item.code === locale)) {
        // Never show a blank or fallback editor for a misconfigured locale.
        renderScopeError('Locale "' + scopeLabel(locale) + '" is not part of this project. ' +
          'Update the locale in the iframe URL and reload the page.');
        return;
      }
      let keys;
      try {
        keys = await api('/projects/' + projectId + '/keys?branch=' + encodeURIComponent(state.branch));
      } catch (e) {
        if (e.status !== 404) throw e;
        // The project resolved but the selected branch's keys did not.
        // Do not retry on main or turn a scope error into a sign-in loop.
        renderScopeError('Could not load branch "' + scopeLabel(state.branch) + '". ' +
          'Check the branch in the iframe URL and reload the page.');
        return;
      }
      state.editLocale = locale;
      state.project = project;
      state.origins = project.embedOrigins || [];
      installKeySnapshot(keys);
      const restoreFocus = retryHasFocus();
      render();
      if (restoreFocus) focusEditorStart();
    } catch (e) {
      if (isTemporaryReadError(e)) {
        renderLoadRetry(retryHasFocus());
        return;
      }
      state.token = null; localStorage.removeItem(TOKEN_KEY);
      renderLogin('Could not load the project. Sign in as a project member.');
    }
  };
  const isHostMessage = (d) => {
    if (typeof d !== 'object' || d === null) return false;
    const keys = Object.keys(d);
    if (d.source !== 'open-locale-host') return false;
    if (d.type === 'ol:ping') return keys.length === 2;
    if (d.type === 'ol:highlight') return typeof d.key === 'string' && d.key.length > 0 && d.key.length <= 500 && keys.length === 3;
    if (d.type === 'ol:reveal') return typeof d.text === 'string' && d.text.trim().length > 0 && d.text.length <= 200 && keys.length === 3;
    if (d.type === 'ol:discover') {
      const candidates = d.candidates;
      return keys.length === 3 && Array.isArray(candidates) && candidates.length > 0 && candidates.length <= 200 &&
        candidates.every((t) => typeof t === 'string' && t.length > 0 && t.length <= 200);
    }
    return false;
  };
  // Shared by key clicks and text reveals so both land on the same row.
  const selectKey = (key) => {
    const li = key && document.querySelector('li[data-key-id="' + CSS.escape(key.id) + '"]');
    if (!li) return false;
    if (li.hidden) clearKeyFilters('Filter cleared to show the selected key.');
    for (const highlighted of root.querySelectorAll('li.hl')) highlighted.classList.remove('hl');
    li.classList.add('hl');
    const status = document.getElementById('host-selection-status');
    const announcement = 'Selected from host page: ' + key.name;
    if (status && status.textContent !== announcement) status.textContent = announcement;
    li.scrollIntoView({ block: 'nearest' });
    return true;
  };
  let highlightSequence = 0;
  let displayedHighlight = 0;
  window.addEventListener('message', async (event) => {
    if (!state.project) return; // unauthenticated frames expose nothing
    if (event.source !== window.parent) return; // the direct embedder only
    if (!isHostMessage(event.data)) return;
    const selection = event.data.type === 'ol:highlight' ? ++highlightSequence : null;
    // Live revalidation on every inbound message: a removed origin silences
    // the open frame AND pauses its editing UI; lost membership pauses too.
    let fresh;
    try {
      fresh = await api('/projects/' + projectId);
      state.origins = fresh.embedOrigins || [];
    } catch {
      withdrawEditing('Your access changed. Editing is paused; your drafts are kept. Sign in again to check your access.');
      return;
    }
    if (!state.origins.includes(event.origin)) {
      const reason = 'This host page is no longer allowlisted. Editing is paused; your drafts are kept.';
      if (state.withdrawn !== reason) withdrawEditing(reason);
      return;
    }
    if (!confirmEditLocale(fresh)) return;
    // Verified source+origin handshake: THIS is what establishes the parent
    // origin and unlocks editing (fail-closed until now).
    if (!state.parentOrigin) {
      const restoreFocus = document.hasFocus() && document.activeElement.id === 'locked';
      state.parentOrigin = event.origin;
      render();
      if (restoreFocus) focusEditorStart();
    }
    if (state.withdrawn) {
      const resumedLocale = state.withdrawn === localePauseMessage();
      state.withdrawn = null;
      render(); // trust restored: re-enable with drafts intact
      if (resumedLocale && !state.branchUnavailable) notifyParentAvailability('ol:resumed', 'locale-unavailable');
    }
    if (state.branchUnavailable) return; // do not report stale rows as a ready branch
    const reply = (msg) => event.source.postMessage(Object.assign({ source: 'open-locale-embed' }, msg), event.origin);
    const conn = document.getElementById('conn');
    if (conn) conn.textContent = 'Connected to host ' + event.origin;
    if (event.data.type === 'ol:ping') {
      reply({ type: 'ol:pong', keys: state.keys.length, branch: state.branch, locale: state.editLocale });
    } else if (event.data.type === 'ol:highlight') {
      const key = state.keys.find((k) => k.name === event.data.key);
      // Report each match as before, but an older completed read must not
      // undo a newer selection that the editor already displayed.
      if (key && selection > displayedHighlight) {
        displayedHighlight = selection;
        selectKey(key);
      }
      reply({ type: 'ol:highlighted', key: event.data.key, found: !!key });
    } else if (event.data.type === 'ol:reveal') {
      // A click on page text that carries no key yet: answer with the key whose
      // saved value matches exactly, and select it like a keyed click.
      const text = event.data.text.trim();
      const key = state.keys.find((k) => {
        const saved = tFor(k);
        return saved && typeof saved.value === 'string' && saved.value.trim() === text;
      }) || state.keys.find((k) => baseTextFor(k) === text);
      if (key) selectKey(key);
      reply({ type: 'ol:revealed', text, key: key ? key.name : null, found: !!key });
    } else if (event.data.type === 'ol:discover') {
      const wanted = new Set(event.data.candidates.map((t) => t.trim()).filter(Boolean));
      const matches = [];
      const matched = new Set();
      for (const key of state.keys) {
        if (matches.length >= 200) break;
        const saved = tFor(key);
        const value = saved && typeof saved.value === 'string' ? saved.value.trim() : '';
        if (value && wanted.has(value)) { matches.push({ key: key.name, text: value }); matched.add(key.name); }
      }
      // A page rendered in a locale with no saved translation shows the base
      // text; match that too, after every current-locale match has been taken.
      for (const key of state.keys) {
        if (matches.length >= 200) break;
        if (matched.has(key.name)) continue;
        const value = baseTextFor(key);
        if (value && wanted.has(value)) matches.push({ key: key.name, text: value, fromBase: true });
      }
      reply({ type: 'ol:discovered', matches });
    }
  });
  if (state.token) load(); else renderLogin();
})();
`;


