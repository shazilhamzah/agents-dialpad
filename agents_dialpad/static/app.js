'use strict';

/* ===================== helpers ===================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = Markdown.escapeHtml;
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(
  (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || ''
);
function fmtKey(spec) {
  const tUtil = window.TerminalUtil || (typeof TerminalUtil !== 'undefined' ? TerminalUtil : null);
  return tUtil ? tUtil.formatShortcut(spec, IS_MAC) : spec;
}
function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function withViewTransition(fn) {
  if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
    try {
      return document.startViewTransition(() => fn());
    } catch {
      /* fallback */
    }
  }
  return fn();
}
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
function toast(msg, opts = {}) {
  let t = $('#toast');
  if (!t) {   // it lived inside a dialog that has since been removed
    t = document.createElement('div');
    t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
  }
  // Over an open modal <dialog>, only content inside the dialog is visible, so move the toast there.
  const dlgs = $$('dialog[open]');
  const host = dlgs.length ? dlgs[dlgs.length - 1] : document.body;
  if (t.parentNode !== host) host.appendChild(t);
  clearTimeout(toast.t);
  const actionLabel = opts && opts.actionLabel;
  const onAction = opts && typeof opts.onAction === 'function' ? opts.onAction : null;
  if (actionLabel && onAction) {
    t.classList.add('has-action');
    t.innerHTML = `<span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-action">${esc(actionLabel)}</button>`;
    const actBtn = $('.toast-action', t);
    if (actBtn) {
      actBtn.onclick = () => {
        clearTimeout(toast.t);
        t.classList.remove('show', 'has-action');
        onAction();
      };
    }
  } else {
    t.classList.remove('has-action');
    t.textContent = msg;
  }
  t.classList.add('show');
  const duration = (opts && typeof opts.duration === 'number') ? opts.duration : (actionLabel ? 6000 : 3200);
  toast.t = setTimeout(() => {
    t.classList.remove('show', 'has-action');
  }, duration);
}

function readCachedJSON(key, fallback) {
  try {
    const raw = LS.get(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeCachedJSON(key, value) {
  try {
    LS.set(key, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

function scheduleDelayedSkeleton(el, htmlFn, delayMs = 300, stillLoading = null) {
  let cancelled = false;
  let shown = false;
  const timer = setTimeout(() => {
    if (cancelled || !el || !el.isConnected) return;
    if (stillLoading && !stillLoading()) return;
    shown = true;
    el.setAttribute('aria-busy', 'true');
    el.innerHTML = typeof htmlFn === 'function' ? htmlFn() : String(htmlFn || '');
  }, delayMs);
  return () => {
    cancelled = true;
    clearTimeout(timer);
    if (el && shown) el.removeAttribute('aria-busy');
  };
}

/* One icon family: 24px grid, 1.75 stroke, round caps. Decorative, so hidden from screen readers. */
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  upload: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  term: '<path d="m4 17 6-6-6-6M12 19h8"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  chevRight: '<path d="m9 18 6-6-6-6"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v.01M14 21h.01M17 21h4v-4"/>',
  pin: '<path d="M12 17v5M9 10.76V6h6v4.76l2 2.24v2H7v-2z"/><path d="M9 6V3h6v3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  diff: '<path d="M12 3v14M5 10h14M5 21h14"/>',
  clip: '<path d="m21 12-8.5 8.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.66 5.66l-9 9a2 2 0 0 1-2.83-2.83L15 7"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 3M14 13.12c0 2.38 0 6.38-1 8.88M2 12a10 10 0 0 1 18-6M2 16a14.66 14.66 0 0 1 3-4M22 12A10 10 0 0 0 12 2a10 10 0 0 0-6.88 2.77M17 13.5a6 6 0 0 0-5-5.5M19 17.5a14 14 0 0 0 .5-3.5M6 21a10 10 0 0 1-.5-3.5c0-1.78.33-3.5 1-5"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"/>',
  folderPlus: '<path d="M12 10v6M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 17v-4h1.5a1.5 1.5 0 0 1 0 3H9"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  sidebar: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  outline: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  network: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-3a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[n]}</svg>`;

const MODE_TEXT = { readonly: 'read-only', edit: 'can edit', ask: 'ask before commands', full: 'full access' };
const pendingApprovals = new Set();

/* ===================== token + API ===================== */
let token = LS.get('ag_token');
{
  const m = location.hash.match(/token=([^&]+)/);       // arrives in the URL fragment, never in a query string
  if (m) {
    token = decodeURIComponent(m[1]); LS.set('ag_token', token);
    history.replaceState(null, '', location.pathname + location.search);
  }
}
class AuthError extends Error {}
/* Reads (GET) get a time limit, so a stopped server fails fast instead of hanging; writes may run long (quick
   commands) and live streams bring their own signal. Any network failure becomes a plain-language error:
   Tailscale off, no signal, or the cloud machine is stopped. */
const API_TIMEOUT_MS = 30000;
function unreachableError() {
  const cloud = state.info && state.info.cloud;
  return new Error(cloud
    ? `Can't reach ${cloud.name}. Check that Tailscale is on and the cloud machine is started.`
    : "Can't reach Dialpad. Check your connection and that Tailscale is on.");
}
async function netFetch(url, opts = {}) {
  if (opts.signal || (opts.method && opts.method !== 'GET')) {
    try { return await fetch(url, opts); } catch (e) { if (e.name === 'AbortError') throw e; throw unreachableError(); }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } catch (e) {
    throw unreachableError();
  } finally {
    clearTimeout(timer);
  }
}
async function api(path, opts = {}) {
  const unlock = sessionStorage.getItem('ag_unlock');
  const headers = {
    Authorization: 'Bearer ' + token,
    ...(unlock ? { 'X-Unlock': unlock } : {}),
    ...(opts.headers || {}),
    ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const r = await netFetch('/api' + path, { ...opts, headers });
  if (r.status === 401) throw new AuthError();
  if (r.status === 423) {
    await promptUnlock();
    const newUnlock = sessionStorage.getItem('ag_unlock');
    const retryHeaders = {
      ...headers,
      ...(newUnlock ? { 'X-Unlock': newUnlock } : {}),
    };
    const r2 = await netFetch('/api' + path, { ...opts, headers: retryHeaders });
    if (r2.status === 401) throw new AuthError();
    if (!r2.ok) {
      let msg = r2.statusText;
      try { msg = (await r2.json()).detail || msg; } catch { /* not json */ }
      throw new Error(msg);
    }
    return r2;
  }
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).detail || msg; } catch { /* not json */ }
    throw new Error(msg);
  }
  return r;
}
const getJSON = async (p, o) => (await api(p, o)).json();
async function uploadFile(chatId, file) {
  const unlock = sessionStorage.getItem('ag_unlock');
  const headers = {
    Authorization: 'Bearer ' + token,
    ...(unlock ? { 'X-Unlock': unlock } : {}),
    'Content-Type': file.type || 'application/octet-stream',
  };
  const r = await fetch('/api/chats/' + encodeURIComponent(chatId) + '/uploads?name=' + encodeURIComponent(file.name), {
    method: 'PUT',
    headers,
    body: file,
  });
  if (r.status === 401) throw new AuthError();
  if (r.status === 423) {
    await promptUnlock();
    const newUnlock = sessionStorage.getItem('ag_unlock');
    if (newUnlock) headers['X-Unlock'] = newUnlock;
    const r2 = await fetch('/api/chats/' + encodeURIComponent(chatId) + '/uploads?name=' + encodeURIComponent(file.name), {
      method: 'PUT',
      headers,
      body: file,
    });
    if (r2.status === 401) throw new AuthError();
    if (!r2.ok) {
      let msg = r2.statusText;
      try { msg = (await r2.json()).detail || msg; } catch { /* not json */ }
      throw new Error(msg);
    }
    return r2.json();
  }
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).detail || msg; } catch { /* not json */ }
    throw new Error(msg);
  }
  return r.json();
}
const postJSON = async (p, b, o = {}) => (await api(p, { ...o, method: 'POST', body: JSON.stringify(b) })).json();
/* Idempotency keys for anything that creates a record (a chat, a message, a folder, a device): one key is made when
   the user starts the action and is sent with every retry of it, so a request whose answer got lost is never done
   twice. The button stays disabled while the request runs. */
function newIdemKey() {
  const tUtil = window.TerminalUtil || (typeof TerminalUtil !== 'undefined' ? TerminalUtil : null);
  return tUtil ? tUtil.makeIdempotencyKey() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
const idemHeaders = (key) => ({ headers: { 'Idempotency-Key': key } });
function setBusy(btn, on) {
  if (!btn) return;
  btn.disabled = on;
  if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
}
function forgetToken() { LS.del('ag_token'); token = null; }

/* ===================== state ===================== */
function loadCollapsedSet(key) {
  try {
    const raw = LS.get(key);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch { return new Set(); }
}
function saveCollapsedSet(key, set) {
  try { LS.set(key, JSON.stringify([...set])); } catch { /* ignore */ }
}
function folderKey(project, folder) {
  return JSON.stringify([project, folder]);
}

const state = {
  chatCache: new Map(),   // chat id -> last full chat seen this session (stale-while-revalidate)
  chats: [],
  folders: {},
  collapsedProjects: loadCollapsedSet('ag_collapsed_projects'),
  collapsedFolders: loadCollapsedSet('ag_collapsed_folders'),
  sig: '',
  loadingChatId: null,
  info: null,
  drafts: {},
  openTools: new Set(),
  expandedApprovals: new Set(),
  query: '',
  quick: {},
  lockEnabled: false,
  lockIdleMinutes: 5,
  lockChecked: false,
  fileDirs: {},
  termHistory: {},
  termFavorites: [],
  termViewer: null,
  subagentsViewer: null,
};
let cur = null;           // the open chat view (see createChatView)

/* ===================== sheets, menu, confirm ===================== */
function updateSheetOpen() {
  if (document.querySelector('dialog[open]')) {
    document.body.classList.add('sheet-open');
  } else {
    document.body.classList.remove('sheet-open');
  }
}

let swReloadPending = false;
let swReloadedForUpdate = false;
function maybeReloadForSwUpdate() {
  if (!swReloadPending || swReloadedForUpdate) return;
  if (document.querySelector('dialog[open]') || (cur && cur.live)) return;
  swReloadedForUpdate = true;
  location.reload();
}

let ignorePopstate = 0;

window.addEventListener('popstate', () => {
  if (ignorePopstate > 0) {
    ignorePopstate--;
    return;
  }
  const dlgs = $$('dialog[open]');
  if (dlgs.length) {
    const top = dlgs[dlgs.length - 1];
    top._closedByPopstate = true;
    top.close();
  }
});

function openSheet(html, label) {
  $$('dialog.sheet:not([open])').forEach((d) => d.remove());   // a closed sheet whose 'close' event is still pending
  const originElement = document.activeElement;
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  if (label) dlg.setAttribute('aria-label', label);
  dlg.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="sheet-body">${html}</div>`;
  document.body.appendChild(dlg);
  try {
    history.pushState({ sheet: true }, '');
    dlg._pushedHistory = true;
  } catch {}
  dlg.addEventListener('close', () => {
    dlg.remove();
    updateSheetOpen();
    if (!dlg._closedByPopstate && dlg._pushedHistory && history.state && history.state.sheet) {
      ignorePopstate++;
      try { history.back(); } catch { ignorePopstate = Math.max(0, ignorePopstate - 1); }
    }
    if (originElement && originElement.focus) {
      try { originElement.focus(); } catch {}
    }
    maybeReloadForSwUpdate();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();   // tap the scrim, or any Close/Done/Cancel button
  });
  const gest = window.Gestures || (typeof Gestures !== 'undefined' ? Gestures : null);
  let y0 = null;
  let t0 = 0;
  let lastY = 0;
  let lastT = 0;
  let instVel = 0;
  // Open, drag, snap back and dismiss all run on one spring, so a grab mid-animation picks the sheet up where it
  // is and a flick keeps its speed. On phones the sheet also rides above the keyboard (--keyboard-h).
  let closing = false;
  const onPhone = () => !!(window.matchMedia && window.matchMedia('(max-width: 599px)').matches);
  const setY = (y) => {
    if (y <= 0.5) { dlg.style.transform = ''; return; }
    dlg.style.transform = onPhone()
      ? `translateY(calc(${y.toFixed(1)}px - var(--keyboard-h, 0px)))`
      : `translateY(${y.toFixed(1)}px)`;
  };
  const sheetSpring = (gest && gest.createSpring)
    ? gest.createSpring(0, {
        stiffness: 380,
        damping: 32,
        onUpdate: (y) => {
          if (y0 === null) setY(y);
        },
        onRest: () => {
          if (y0 !== null) return;
          dlg.style.transition = '';   // hand the keyboard offset back to the CSS transition
          if (closing) { closing = false; dlg.close(); } else dlg.style.transform = '';
        },
      })
    : null;

  dlg.addEventListener('close', () => {
    if (sheetSpring) sheetSpring.stop();
  });

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button, input, select, textarea, a, .actions')) return;
    const rect = dlg.getBoundingClientRect();
    const isGrab = e.target.closest('.grab');
    const isHeader = e.target.closest('h2, .lede') || (e.clientY - rect.top <= 64);
    if (!isGrab && !isHeader) return;

    const curOffset = sheetSpring ? sheetSpring.getState().value : 0;
    if (sheetSpring) sheetSpring.stop();
    closing = false;
    y0 = e.clientY - curOffset;
    t0 = performance.now();
    lastY = e.clientY;
    lastT = t0;
    instVel = 0;
    dlg.setPointerCapture(e.pointerId);
    dlg.style.animation = 'none';
    dlg.style.transition = 'none';
  };

  const onPointerMove = (e) => {
    if (y0 === null) return;
    const now = performance.now();
    const segDt = Math.max(1, now - lastT);
    instVel = (e.clientY - lastY) / segDt;
    lastY = e.clientY;
    lastT = now;
    const dy = Math.max(0, e.clientY - y0);
    if (sheetSpring) sheetSpring.snap(dy);
    setY(dy);
  };

  const onPointerEnd = (e) => {
    if (y0 === null) return;
    const dy = Math.max(0, e.clientY - y0);
    const dt = Math.max(1, performance.now() - t0);
    const avgVel = dy / dt;
    const velocity = Math.max(avgVel, instVel);
    y0 = null;
    if (!sheetSpring) dlg.style.transition = '';   // with a spring, the CSS transition stays off until it rests
    const dismiss = dy > 90 || (velocity >= 0.45 && dy > 18);
    if (!sheetSpring) {
      if (dismiss) dlg.close(); else dlg.style.transform = '';
    } else if (dismiss) {
      closing = true;   // slide the rest of the way out at the finger's speed, then close
      sheetSpring.setTarget(dlg.getBoundingClientRect().height + 24, Math.max(velocity, 0.8) * 1000);
    } else {
      sheetSpring.setTarget(0, instVel * 1000);
    }
  };

  dlg.addEventListener('pointerdown', onPointerDown);
  dlg.addEventListener('pointermove', onPointerMove);
  dlg.addEventListener('pointerup', onPointerEnd);
  dlg.addEventListener('pointercancel', onPointerEnd);
  dlg.showModal();
  updateSheetOpen();
  if (sheetSpring && onPhone()) {
    dlg.style.transition = 'none';   // the spring sets every frame; a CSS transition would lag behind it
    sheetSpring.snap(dlg.getBoundingClientRect().height || 400);   // start below the screen edge (no CSS keyframes)
    sheetSpring.setTarget(0);
  }
  return dlg;
}

function openViewer(label) {
  $$('dialog.viewer:not([open])').forEach((d) => d.remove());
  const originElement = document.activeElement;
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer';
  if (label) dlg.setAttribute('aria-label', label);
  dlg.innerHTML = '<div class="viewer-body"></div>';
  document.body.appendChild(dlg);
  try {
    history.pushState({ sheet: true }, '');
    dlg._pushedHistory = true;
  } catch {}

  dlg.addEventListener('close', () => {
    dlg.remove();
    updateSheetOpen();
    if (!dlg._closedByPopstate && dlg._pushedHistory && history.state && history.state.sheet) {
      ignorePopstate++;
      try { history.back(); } catch { ignorePopstate = Math.max(0, ignorePopstate - 1); }
    }
    if (originElement && originElement.focus) {
      try { originElement.focus(); } catch {}
    }
    maybeReloadForSwUpdate();
  });

  // Swipe from the left edge (first 24 px) to go back / dismiss
  const gest = window.Gestures || (typeof Gestures !== 'undefined' ? Gestures : null);
  let startX = null;
  let startY = null;
  let isEdgeSwipe = false;
  let lastX = 0;
  let lastT = 0;
  let instVel = 0;
  let closing = false;
  const onPhone = () => !!(window.matchMedia && window.matchMedia('(max-width: 599px)').matches);
  const viewerSpring = (gest && gest.createSpring)
    ? gest.createSpring(0, {
        stiffness: 380,
        damping: 32,
        onUpdate: (x) => {
          if (!isEdgeSwipe) dlg.style.transform = x > 0.5 ? `translateX(${x.toFixed(1)}px)` : '';
        },
        onRest: () => {
          if (isEdgeSwipe) return;
          if (closing) { closing = false; dlg.close(); } else dlg.style.transform = '';
        },
      })
    : null;

  dlg.addEventListener('close', () => {
    if (viewerSpring) viewerSpring.stop();
  });

  dlg.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const rect = dlg.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (relX <= 24) {
      const curX = viewerSpring ? viewerSpring.getState().value : 0;
      if (viewerSpring) viewerSpring.stop();
      closing = false;
      startX = e.clientX - curX;
      startY = e.clientY;
      lastX = e.clientX;
      lastT = performance.now();
      instVel = 0;
      isEdgeSwipe = true;
      dlg.style.transition = 'none';
    }
  });

  dlg.addEventListener('pointermove', (e) => {
    if (!isEdgeSwipe || startX === null) return;
    const now = performance.now();
    instVel = (e.clientX - lastX) / Math.max(1, now - lastT);
    lastX = e.clientX;
    lastT = now;
    const dx = e.clientX - startX;
    const dy = Math.abs(e.clientY - startY);
    if (dy > Math.max(20, dx * 1.5)) {
      isEdgeSwipe = false;
      if (viewerSpring) viewerSpring.setTarget(0);
      else dlg.style.transform = '';
      return;
    }
    if (dx > 0) {
      if (viewerSpring) viewerSpring.snap(dx);
      dlg.style.transform = `translateX(${dx}px)`;
    }
  });

  const onEdgeEnd = (e) => {
    if (!isEdgeSwipe || startX === null) return;
    const dx = e.clientX - startX;
    isEdgeSwipe = false;
    startX = null;
    startY = null;
    dlg.style.transition = '';
    const dismiss = dx > 80 || (instVel >= 0.45 && dx > 18);
    if (!viewerSpring) {
      if (dismiss) dlg.close(); else dlg.style.transform = '';
    } else if (dismiss) {
      closing = true;
      viewerSpring.setTarget(dlg.getBoundingClientRect().width + 24, Math.max(instVel, 0.8) * 1000);
    } else {
      viewerSpring.setTarget(0, instVel * 1000);
    }
  };

  dlg.addEventListener('pointerup', onEdgeEnd);
  dlg.addEventListener('pointercancel', onEdgeEnd);

  dlg.showModal();
  updateSheetOpen();
  if (viewerSpring && onPhone()) {
    viewerSpring.snap(window.innerWidth);   // slide in from the right on a spring (no CSS keyframes)
    viewerSpring.setTarget(0);
  }
  return dlg;
}

function confirmSheet({ title, body, confirm, danger }) {
  return new Promise((resolve) => {
    const dlg = openSheet(`<h2>${esc(title)}</h2><p class="lede">${esc(body)}</p>
      <div class="actions"><button class="btn secondary" type="button" data-r="0">Cancel</button>
      <button class="btn ${danger ? 'danger' : ''}" type="button" data-r="1">${esc(confirm)}</button></div>`, title);
    let answer = false;
    dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { answer = b.dataset.r === '1'; dlg.close(); } });
    dlg.addEventListener('close', () => resolve(answer));
  });
}

let menuAnchor = null;
let menuCleanupPtr = null;
let openSubOrigin = null;
let lastMenuPtr = { x: 0, y: 0 };
function closeSubmenu() {
  const sm = $('#submenu');
  if (sm) sm.remove();
  openSubOrigin = null;
  const m = $('#menu');
  if (m) $$('button[aria-expanded="true"]', m).forEach((b) => b.setAttribute('aria-expanded', 'false'));
}
function closeMenu() {
  closeSubmenu();
  if (menuCleanupPtr) {
    menuCleanupPtr();
    menuCleanupPtr = null;
  }
  const m = $('#menu'); if (!m) return;
  if (menuAnchor) menuAnchor.setAttribute('aria-expanded', 'false');
  menuAnchor = null;
  m.remove(); document.removeEventListener('pointerdown', onOutside, true);
}
function onOutside(e) {
  if (!e.target.closest('#menu') && !e.target.closest('#submenu') && !(menuAnchor && menuAnchor.contains(e.target))) {
    closeMenu();
  }
}
function openSubmenu(triggerBtn, parentMenu, spec) {
  closeSubmenu();
  const cfg = typeof spec === 'function' ? spec() : spec;
  if (!cfg) return;
  const sub = document.createElement('div');
  sub.id = 'submenu';
  sub.className = 'submenu';
  sub.setAttribute('role', 'menu');

  const items = cfg.items || [];
  const isPlain = !!cfg.plain;
  const rowsHtml = items.map((it, i) => isPlain
    ? `<button type="button" role="menuitem" class="submenu-opt submenu-plain" data-sub-i="${i}" style="--depth:${it.depth || 0}">
        ${it.icon ? icon(it.icon) : ''}
        <span class="submenu-label">${esc(it.label)}</span>
      </button>`
    : `<button type="button" role="menuitemcheckbox" aria-checked="${it.checked ? 'true' : 'false'}" class="submenu-opt${it.checked ? ' is-checked' : ''}" data-sub-i="${i}" style="--depth:${it.depth || 0}">
        <span class="sub-box${it.checked ? ' is-checked' : ''}" aria-hidden="true">${it.checked ? icon('check') : ''}</span>
        <span class="submenu-label">${esc(it.label)}</span>
      </button>`).join('');
  const footerHtml = cfg.footer
    ? `<div class="submenu-sep"></div><button type="button" role="menuitem" class="submenu-footer" data-sub-footer>${icon(cfg.footer.icon || 'plus')}<span>${esc(cfg.footer.label)}</span></button>`
    : '';
  sub.innerHTML = `<button type="button" class="submenu-back" hidden>${icon('back')}<span>${esc(cfg.label || 'Back')}</span></button>${rowsHtml}${footerHtml}`;
  (triggerBtn.closest('dialog[open]') || document.body).appendChild(sub);

  const mRect = parentMenu.getBoundingClientRect();
  const bRect = triggerBtn.getBoundingClientRect();
  const sRect = sub.getBoundingClientRect();
  const gap = 6;
  const fitsRight = mRect.right + gap + sRect.width <= window.innerWidth - 8;
  const fitsLeft = mRect.left - gap - sRect.width >= 8;

  if (fitsRight) {
    sub.style.left = (mRect.right + gap) + 'px';
    sub.style.top = Math.max(8, Math.min(bRect.top - 6, window.innerHeight - sRect.height - 8)) + 'px';
  } else if (fitsLeft) {
    sub.style.left = (mRect.left - sRect.width - gap) + 'px';
    sub.style.top = Math.max(8, Math.min(bRect.top - 6, window.innerHeight - sRect.height - 8)) + 'px';
  } else {
    $('.submenu-back', sub).hidden = false;
    const w = Math.min(window.innerWidth - 16, Math.max(mRect.width, 232));
    sub.style.width = w + 'px';
    sub.style.left = Math.max(8, Math.min(mRect.left, window.innerWidth - w - 8)) + 'px';
    const nextRect = sub.getBoundingClientRect();
    sub.style.top = Math.max(8, Math.min(mRect.top, window.innerHeight - nextRect.height - 8)) + 'px';
  }

  openSubOrigin = {
    x: lastMenuPtr.x || (bRect.left + bRect.width * 0.5),
    y: lastMenuPtr.y || (bRect.top + bRect.height * 0.5),
  };
  triggerBtn.setAttribute('aria-expanded', 'true');
  sub.addEventListener('click', (e) => {
    const back = e.target.closest('.submenu-back');
    if (back) {
      closeSubmenu();
      triggerBtn.focus();
      return;
    }
    const opt = e.target.closest('[data-sub-i]');
    if (opt) {
      closeMenu();
      items[+opt.dataset.subI].run();
      return;
    }
    const ftr = e.target.closest('[data-sub-footer]');
    if (ftr && cfg.footer) {
      closeMenu();
      cfg.footer.run();
    }
  });
  sub.addEventListener('keydown', (e) => {
    const btns = [...sub.querySelectorAll('button:not([hidden])')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
    else if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); closeSubmenu(); triggerBtn.focus(); }
    else if (e.key === 'Tab') closeMenu();
  });
  return sub;
}
function openMenu(anchor, items) {
  closeMenu();
  menuAnchor = anchor;
  const menu = document.createElement('div');
  menu.id = 'menu'; menu.className = 'menu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = items.map((it, i) => {
    const kbd = it.shortcut ? `<kbd class="kbd-hint">${esc(fmtKey(it.shortcut))}</kbd>` : '';
    const arrow = it.submenu ? `<span class="menu-arrow">${icon('chevRight')}</span>` : '';
    const subAttr = it.submenu ? ' aria-haspopup="menu" aria-expanded="false"' : '';
    return `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}"${subAttr}>${icon(it.icon)}<span>${esc(it.label)}</span>${kbd}${arrow}</button>`;
  }).join('');
  const bar = anchor.closest('.bar');
  if (bar) {
    bar.appendChild(menu);
  } else {
    // Inside a modal <dialog> (file viewers), the page behind is inert and drawn under the dialog's top
    // layer, so a menu attached to <body> would be invisible and untappable. Attach it to the dialog.
    (anchor.closest('dialog[open]') || document.body).appendChild(menu);
    const rect = anchor.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
    menu.style.left = 'auto';
    menu.style.top = (rect.bottom + 4) + 'px';
    const mRect = menu.getBoundingClientRect();
    if (mRect.bottom > window.innerHeight - 8) {
      menu.style.top = Math.max(8, rect.top - mRect.height - 4) + 'px';
    }
  }
  anchor.setAttribute('aria-expanded', 'true');
  const btns = [...menu.querySelectorAll('button')]; btns[0].focus();
  const gest = window.Gestures || (typeof Gestures !== 'undefined' ? Gestures : null);
  let hoverTimer = null;
  const onDocPtrMove = (e) => {
    lastMenuPtr = { x: e.clientX, y: e.clientY };
  };
  document.addEventListener('pointermove', onDocPtrMove, { passive: true });
  menuCleanupPtr = () => {
    clearTimeout(hoverTimer);
    document.removeEventListener('pointermove', onDocPtrMove);
  };

  function handleMenuHover(b, item, pt) {
    if (item && item.submenu) {
      hoverTimer = setTimeout(() => {
        if ($('#menu') === menu) openSubmenu(b, menu, item.submenu);
      }, 80);
    } else {
      hoverTimer = setTimeout(() => closeSubmenu(), 120);
    }
    void pt;
  }

  menu.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const b = e.target.closest('[data-i]');
    if (!b) return;
    clearTimeout(hoverTimer);
    const item = items[+b.dataset.i];
    const activeSub = $('#submenu');
    const pt = { x: e.clientX, y: e.clientY };
    if (activeSub && gest && gest.pointInSafeTriangle && openSubOrigin && gest.pointInSafeTriangle(pt, openSubOrigin, activeSub.getBoundingClientRect(), 10)) {
      hoverTimer = setTimeout(() => {
        const subNow = $('#submenu');
        if ($('#menu') !== menu) return;
        if (subNow && lastMenuPtr && lastMenuPtr.x >= subNow.getBoundingClientRect().left - 10 && lastMenuPtr.x <= subNow.getBoundingClientRect().right + 10) {
          return;
        }
        if (item && item.submenu) openSubmenu(b, menu, item.submenu);
        else closeSubmenu();
      }, 280);
      return;
    }
    handleMenuHover(b, item, pt);
  });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const item = items[+b.dataset.i];
    if (item && item.submenu) {
      if (b.getAttribute('aria-expanded') === 'true') closeSubmenu();
      else {
        const sub = openSubmenu(b, menu, item.submenu);
        sub?.querySelector('button:not([hidden])')?.focus();
      }
      return;
    }
    closeMenu();
    item.run();
  });
  menu.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    else if (e.key === 'ArrowRight') {
      const item = i >= 0 ? items[i] : null;
      if (item && item.submenu) {
        e.preventDefault();
        const sub = openSubmenu(btns[i], menu, item.submenu);
        sub?.querySelector('button:not([hidden])')?.focus();
      }
    }
    else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); anchor.focus(); }
    else if (e.key === 'Tab') closeMenu();
  });
  setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
}

/* ===================== small formatters ===================== */
function timeAgo(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}
function resetsIn(iso) {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  if (!iso || Number.isNaN(s)) return '';
  if (s <= 0) return 'Resets now';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return 'Resets in ' + (d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`);
}
async function copyText(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fall back */ }
  if (!ok) {
    try {
      const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove();
    } catch { ok = false; }
  }
  if (ok && btn) {
    const orig = btn.textContent;
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = orig; }, 1500);
  }
  return ok;
}

/* ===================== login ===================== */
function showLogin(msg) {
  teardownChat();
  app.innerHTML = `<form class="login" id="login">
      <h1><img class="login-logo" src="/logo-lockup.svg" alt="Dialpad"></h1>
      <p>Paste the access token printed when the gateway starts, or open the full link it printed.</p>
      <label for="tok">Access token</label>
      <input id="tok" name="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required>
      <div class="err" role="alert">${esc(msg || '')}</div>
      <button class="btn" type="submit">Connect</button>
    </form>`;
  $('#login').onsubmit = (e) => { e.preventDefault(); token = $('#tok').value.trim(); LS.set('ag_token', token); route(); };
  $('#tok').focus();
}

/* ===================== shell + chat list ===================== */
function toggleSidebar(collapse) {
  const shell = $('.shell'); if (!shell) return;
  const next = typeof collapse === 'boolean' ? collapse : shell.dataset.sideCollapsed !== 'true';
  shell.dataset.sideCollapsed = next ? 'true' : 'false';
  try {
    if (next) localStorage.setItem('ag_side_collapsed', '1');
    else localStorage.removeItem('ag_side_collapsed');
  } catch {}
}

function mountShell() {
  if ($('.shell')) return;
  const savedCollapsed = localStorage.getItem('ag_side_collapsed') === '1';
  app.innerHTML = `<div class="shell" data-view="list" data-running="false" data-side-collapsed="${savedCollapsed ? 'true' : 'false'}">
    <aside class="side" aria-label="Chats">
      <header class="bar">
        <div class="titles"><h1 class="brand"><img src="/logo-mark.svg" alt="" width="24" height="24"><span>Dialpad</span></h1><button class="cloud-chip" id="cloud-chip" type="button" hidden></button></div>
        <button class="icon-btn" id="btn-sched" type="button" aria-label="Schedules" style="display:none">${icon('clock')}</button>
        <button class="icon-btn" id="btn-limits" type="button" aria-label="Usage limits">${icon('gauge')}</button>
        <button class="icon-btn" id="btn-side-more" type="button" aria-label="More" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
        <button class="icon-btn" id="btn-new" type="button" aria-label="New chat">${icon('plus')}</button>
        <button class="icon-btn side-hide-btn" id="btn-side-hide" type="button" aria-label="Collapse sidebar" title="Collapse sidebar (${esc(fmtKey('Mod+B'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+B' : 'Control+B'}">${icon('sidebar')}</button>
      </header>
      <div class="search">${icon('search')}<label class="sr" for="q">Search chats</label><input id="q" type="search" placeholder="Search chats" autocomplete="off" enterkeyhint="search"></div>
      <div class="offline-banner" id="offline-banner"${navigator.onLine === false ? '' : ' hidden'}>Offline — showing saved chats</div>
      <nav class="chats" id="chat-list" aria-label="Chat list"></nav>
    </aside>
    <main class="pane" id="pane"></main>
  </div>`;
  ensureLockOverlay();
  $('#btn-sched').onclick = openSchedules;
  $('#btn-limits').onclick = openLimits;
  $('#btn-side-more').onclick = (e) => { if ($('#menu')) return closeMenu(); openMenu(e.currentTarget, sideMenuItems()); };
  $('#btn-new').onclick = () => openNewChat();
  $('#btn-side-hide').onclick = () => toggleSidebar(true);
  bindSidebarEvents();
  const qInput = $('#q');
  let qTimer = null;
  qInput.oninput = () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(async () => {
      state.query = qInput.value.trim();
      if (!state.query) {
        renderList();
      } else {
        try {
          const d = await getJSON('/chats?q=' + encodeURIComponent(state.query));
          renderSearchResults(d.chats);
        } catch (e) { handleErr(e); }
      }
    }, 250);
  };
  renderList();
  loadInfo().then((info) => {
    if ($('#btn-sched')) $('#btn-sched').style.display = (info && info.has_schedules) ? '' : 'none';
    renderCloudChip(info);
    renderList();
    updateHeader();
  }).catch(() => {});   // agent + model names for the list and header
}

function b64urlToUint8(str) {
  const pad = '='.repeat((4 - str.length % 4) % 4);
  const base64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function enablePush() {
  if (!pushSupported()) {
    if (/iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches) {
      toast('On iPhone, add Dialpad to your Home Screen first, then open it from there.');
    } else {
      toast("This browser can't receive notifications.");
    }
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    toast('Notifications are blocked in your browser settings.');
    return;
  }
  let keyData;
  try {
    keyData = await getJSON('/push/key');
  } catch (e) {
    return handleErr(e);
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64urlToUint8(keyData.publicKey),
    });
    const label = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || 'device').slice(0, 40);
    await api('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription: sub.toJSON(), label }),
    });
    LS.set('ag_push', '1');
    toast('Notifications on');
  } catch (err) {
    handleErr(err);
  }
}

async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api('/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
  } catch {
    /* ignore */
  }
  LS.del('ag_push');
  toast('Notifications off');
}

async function sendTestPush() {
  try {
    const r = await getJSON('/push/test', { method: 'POST' });
    toast(r.sent > 0 ? 'Test notification sent' : 'No devices subscribed');
  } catch (e) {
    handleErr(e);
  }
}

function isEnterToSend() {
  const saved = LS.get('ag_enter_to_send');
  if (saved === '1') return true;
  if (saved === '0') return false;
  return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
}

/* Shown under the message box, in this platform's key names (⌘↵ on Mac, Ctrl+Enter elsewhere). */
function composerHintText(enterToSend) {
  if (!IS_MAC) return enterToSend ? 'Enter to send, Shift+Enter for new line' : 'Ctrl+Enter to send';
  return enterToSend
    ? `${fmtKey('Enter')} to send, ${fmtKey('Shift+Enter')} for new line`
    : `${fmtKey('Mod+Enter')} to send`;
}
function updateComposerEnterHint() {
  const enter = isEnterToSend();
  const inp = $('#input');
  if (inp) inp.setAttribute('enterkeyhint', enter ? 'send' : 'enter');
  const hint = $('#composer-hint');
  if (hint) hint.textContent = composerHintText(enter);
}

function sideMenuItems() {
  const hasPush = LS.get('ag_push') === '1';
  const enterOn = isEnterToSend();
  const items = [];
  if (!state.info || state.info.allow_open_folder !== false) {
    items.push({ icon: 'folderPlus', label: 'Open folder…', run: openFolderFromSidebar });
  }
  items.push(
    { icon: 'qr', label: 'Pair a device', run: openPair },
    { icon: 'phone', label: 'Devices', run: openDevices },
    { icon: 'lock', label: 'App lock', run: openAppLock },
    {
      icon: 'up',
      label: `Enter sends: ${enterOn ? 'On' : 'Off'}`,
      run: () => {
        LS.set('ag_enter_to_send', enterOn ? '0' : '1');
        updateComposerEnterHint();
        toast(`Enter to send ${enterOn ? 'off' : 'on'}`);
      },
    },
  );
  if (hasPush) {
    items.push({ icon: 'bell', label: 'Turn off notifications', run: disablePush });
    items.push({ icon: 'bell', label: 'Send a test notification', run: sendTestPush });
  } else {
    items.push({ icon: 'bell', label: 'Turn on notifications', run: enablePush });
  }
  if (state.info && state.info.file_viewer !== false && state.info.projects && state.info.projects.length) {
    items.push({ icon: 'folder', label: 'Files', run: openProjectFilesPicker });
  }
  items.push({ icon: 'search', label: 'Command menu…', shortcut: 'Mod+K', run: () => openCommandMenu() });
  if (!state.info || state.info.terminals !== false) {
    items.push({ icon: 'term', label: 'Terminals', shortcut: 'Mod+Shift+T', run: () => openTerminals() });
  }
  items.push({ icon: 'network', label: 'Subagents map', shortcut: 'Mod+Shift+M', run: () => openSubagentsMap() });
  if (state.info && state.info.has_schedules) {
    items.push({ icon: 'clock', label: 'Schedules', run: openSchedules });
  }
  if (state.info && state.info.cloud) {
    items.push({ icon: 'cloud', label: 'Cloud machine', run: openCloud });
  }
  return items;
}

function openFolderFromSidebar() {
  const startPath = (cur && cur.chat && cur.chat.project_path) || '';
  openFolderPicker({
    initialPath: startPath,
    onSelect: (res) => {
      toast(`Opened ${res.project}`);
      openNewChat({ project: res.project });
    },
  });
}

function openProjectFilesPicker() {
  const projs = (state.info && state.info.projects) || [];
  const paths = (state.info && state.info.project_paths) || {};
  const canOpen = !state.info || state.info.allow_open_folder !== false;
  if (!projs.length && !canOpen) return toast('No projects configured');
  if (projs.length === 1 && !canOpen) return openFiles('', projs[0]);
  const rows = projs.map((p) => {
    const sub = paths[p] ? `<span class="file-row-meta">${esc(paths[p])}</span>` : '';
    return `<button type="button" class="file-row proj-pick-row" data-project="${esc(p)}">${icon('folder')}<div class="file-row-info"><span class="file-row-name">${esc(p)}</span>${sub}</div>${icon('chev')}</button>`;
  }).join('');
  const openBtnHtml = canOpen
    ? `<button type="button" class="btn secondary" id="btn-files-open-folder">${icon('folderPlus')} Open another folder…</button>`
    : '';
  const dlg = openSheet(`<h2>Project files</h2><p class="lede">Choose a project to browse.</p><div class="files-list">${rows || '<div class="files-empty">No projects yet</div>'}</div><div class="actions">${openBtnHtml}<button type="button" class="btn secondary" data-close>Cancel</button></div>`, 'Project files');
  $$('.proj-pick-row', dlg).forEach((b) => {
    b.onclick = () => {
      const p = b.dataset.project;
      dlg.close();
      openFiles('', p);
    };
  });
  const openAnother = $('#btn-files-open-folder', dlg);
  if (openAnother) {
    openAnother.onclick = () => {
      dlg.close();
      openFolderPicker({
        onSelect: (res) => openFiles('', res.project),
      });
    };
  }
  $('[data-close]', dlg).onclick = () => dlg.close();
}

/* ===================== cloud machine ===================== */
/* Shown only when the server runs on a cloud VM (the server detects it; on a laptop info.cloud is null). */
function renderCloudChip(info) {
  const chip = $('#cloud-chip');
  if (!chip) return;
  const c = info && info.cloud;
  chip.hidden = !c;
  if (!c) return;
  chip.innerHTML = `${icon('cloud')}<span>Cloud</span>`;
  chip.title = `Running on ${c.name} (${c.location})`;
  chip.setAttribute('aria-label', `Running on cloud machine ${c.name}. Open cloud controls`);
  chip.onclick = openCloud;
}

function openCloud() {
  const c = state.info && state.info.cloud;
  if (!c) return;
  const provider = c.provider === 'azure' ? 'Azure' : c.provider;
  const idle = c.idle_minutes ? `<p class="note">It also deallocates itself after ${esc(String(c.idle_minutes))} minutes with nothing running.</p>` : '';
  const action = c.can_deallocate
    ? `<button class="btn danger" type="button" id="btn-cloud-dealloc" style="width:100%">Deallocate now</button>`
    : `<p class="note">This VM has no managed identity allowed to deallocate it, so stop it from the ${esc(provider)} portal.</p>`;
  const dlg = openSheet(`<h2>Cloud machine</h2>
    <p class="lede">Dialpad is running on a ${esc(provider)} virtual machine, not on your computer.</p>
    <dl class="cloud-facts">
      <dt>Machine</dt><dd>${esc(c.name)}</dd>
      <dt>Region</dt><dd>${esc(c.location)}</dd>
      <dt>Size</dt><dd>${esc(c.size)}</dd>
    </dl>
    <p class="note">Deallocating stops compute billing. Your files, chats and logins stay on the disk. Start it again from the ${esc(provider)} portal or mobile app; Dialpad comes back by itself about a minute later.</p>
    ${idle}
    ${action}
    <div class="actions"><button class="btn secondary" type="button" data-close>Close</button></div>`, 'Cloud machine');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const btn = $('#btn-cloud-dealloc', dlg);
  if (!btn) return;
  btn.onclick = async () => {
    const ok = await confirmSheet({
      title: `Deallocate ${c.name}?`,
      body: 'Any reply that is still running is stopped. Dialpad goes offline until you start the machine again.',
      confirm: 'Deallocate',
      danger: true,
    });
    if (!ok) return;
    try {
      await postJSON('/cloud/deallocate', {});
    } catch (e) { return handleErr(e); }
    openSheet(`<h2>Shutting down</h2>
      <p class="lede">${esc(c.name)} is deallocating. Dialpad will stop answering in a moment.</p>
      <p class="note">To work again, start the machine from the ${esc(provider)} portal or mobile app, wait about a minute, then reopen Dialpad.</p>`, 'Shutting down');
  };
}
function sheetSpinnerHtml(msg = 'Loading…') {
  return `<p class="lede"><span class="spin" aria-hidden="true"></span> ${esc(msg)}</p>`;
}

function showSheetError(container, err, retryFn) {
  if (err instanceof AuthError) handleErr(err);
  container.innerHTML = `<div class="errbox">${icon('warn')}<div><span>${esc((err && err.message) || 'Could not load')}</span><div class="err-actions"><button class="btn secondary sm btn-sheet-retry" type="button">Retry</button></div></div></div>`;
  const retryBtn = $('.btn-sheet-retry', container);
  if (retryBtn && retryFn) retryBtn.onclick = retryFn;
}

async function openDevices() {
  const dlg = openSheet(`
    <h2>Devices</h2>
    <p class="lede">Each paired phone or tablet has its own token.</p>
    <div id="dev-sheet-body">${sheetSpinnerHtml()}</div>
    <div class="actions"><button class="btn secondary" type="button" data-close>Close</button></div>
  `, 'Devices');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const bodyEl = $('#dev-sheet-body', dlg);

  async function loadDevices() {
    bodyEl.innerHTML = sheetSpinnerHtml();
    let data;
    try {
      data = await getJSON('/devices');
    } catch (e) {
      return showSheetError(bodyEl, e, loadDevices);
    }
    if (!dlg.open) return;
    const isOwner = (data.me === 'owner');
    bodyEl.innerHTML = `
      <div class="devices-list" id="dev-list"></div>
      ${isOwner ? '<button class="btn" type="button" id="btn-add-dev" style="width:100%; margin-top:12px;">Add a device</button>' : '<p class="note">Devices can only be added or revoked from the computer.</p>'}
    `;

    function renderDevList(devs) {
      const listEl = $('#dev-list', dlg);
      if (!devs.length) {
        listEl.innerHTML = '<p class="note">No devices paired yet.</p>';
        return;
      }
      listEl.innerHTML = devs.map(d => {
        const isThis = (d.id === data.me);
        const seen = d.last_seen ? `Last used ${timeAgo(d.last_seen)}` : 'Never used';
        return `
          <div class="device-row">
            <div class="device-info">
              <span class="device-name">${esc(d.name)}${isThis ? ' <span class="this-tag">(This device)</span>' : ''}</span>
              <span class="device-seen">${esc(seen)}</span>
            </div>
            ${isOwner ? `<button class="btn secondary danger btn-sm" type="button" data-revoke="${esc(d.id)}" data-name="${esc(d.name)}">Revoke</button>` : ''}
          </div>
        `;
      }).join('');

      if (isOwner) {
        $$('[data-revoke]', listEl).forEach(btn => {
          btn.onclick = async () => {
            const name = btn.dataset.name;
            const id = btn.dataset.revoke;
            const ok = await confirmSheet({
              title: 'Revoke device?',
              body: `Revoke ${name}? It will be signed out immediately.`,
              confirm: 'Revoke',
              danger: true,
            });
            if (!ok) return;
            try {
              await api(`/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
              toast('Device revoked');
              data.devices = data.devices.filter(x => x.id !== id);
              renderDevList(data.devices);
            } catch (err) {
              handleErr(err);
            }
          };
        });
      }
    }

    renderDevList(data.devices);

    if (isOwner) {
      $('#btn-add-dev', dlg).onclick = () => {
        dlg.close();
        const nameDlg = openSheet(`<form id="f-dev"><h2>Add a device</h2>
          <label for="d-name">Device name</label>
          <input id="d-name" type="text" maxlength="40" placeholder="My phone" required>
          <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="d-go">Create code</button></div></form>`, 'Add a device');
        const createKey = newIdemKey();
        $('#f-dev', nameDlg).onsubmit = async (e) => {
          e.preventDefault();
          const name = $('#d-name', nameDlg).value.trim();
          if (!name) return;
          const go = $('#d-go', nameDlg);
          if (go.disabled) return;
          setBusy(go, true);
          try {
            const res = await getJSON('/devices', { method: 'POST', body: JSON.stringify({ name }), ...idemHeaders(createKey) });
            nameDlg.close();
            openSheet(`
              <h2>Pair device</h2>
              <p class="lede">Scan with your phone's camera to connect <b>${esc(res.device.name)}</b>. Anyone who scans this code can use your agents, so don't share it.</p>
              <div class="qr"><img src="${esc(res.qr)}" alt="QR code to pair" width="240" height="240"></div>
              <p class="note"><a href="${esc(res.url)}" target="_blank" rel="noopener">Open link directly</a></p>
              <div class="actions"><button class="btn" type="button" data-close>Done</button></div>
            `, 'Pair device');
          } catch (err) {
            setBusy(go, false);
            handleErr(err);
          }
        };
      };
    }
  }
  loadDevices();
}

async function openPair() {
  const dlg = openSheet(`<h2>Pair a device</h2>
    <div id="pair-body">${sheetSpinnerHtml()}</div>
    <div class="actions"><button class="btn secondary" type="button" id="pair-copy" hidden>Copy link</button><button class="btn" type="button" data-close>Done</button></div>`, 'Pair a device');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const bodyEl = $('#pair-body', dlg);
  const copyBtn = $('#pair-copy', dlg);

  async function loadPair() {
    bodyEl.innerHTML = sheetSpinnerHtml();
    copyBtn.hidden = true;
    let data;
    try { data = await getJSON('/pair'); } catch (e) { return showSheetError(bodyEl, e, loadPair); }
    if (!dlg.open) return;
    bodyEl.innerHTML = `
      <p class="lede">Scan with your phone's camera. Anyone who scans this code can use your agents, so don't share it.</p>
      <div class="qr"><img src="${esc(data.qr)}" alt="QR code that opens Dialpad on another device" width="240" height="240"></div>
      ${!data.remote ? '<p class="note">Phone access isn\'t published yet, so this code only works on this computer. Run <code>tailscale serve --bg --https=8443 8787</code> on the computer (see docs/remote-access.md).</p>' : ''}
    `;
    copyBtn.hidden = false;
    copyBtn.onclick = async () => { if (await copyText(data.url, copyBtn)) toast('Link copied'); };
  }
  loadPair();
}

/* ===================== app lock ===================== */
function bufferToBase64url(buffer) {
  const bytes = new Uint8Array(buffer);
  let str = '';
  for (const char of bytes) str += String.fromCharCode(char);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function base64urlToBuffer(base64url) {
  let b64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function ensureLockOverlay() {
  if ($('#lock-overlay')) return;
  const overlay = document.createElement('dialog');
  overlay.id = 'lock-overlay';
  overlay.className = 'lock-overlay';
  overlay.setAttribute('aria-label', 'App locked');
  overlay.addEventListener('cancel', (e) => e.preventDefault());
  overlay.innerHTML = `
    <div class="lock-card">
      <div class="lock-badge">
        <img src="/logo-mark.svg" alt="" class="lock-icon" width="52" height="52">
      </div>
      <h2>Locked</h2>
      <p class="lock-msg" id="lock-msg">Unlock to continue.</p>
      <button id="btn-unlock" class="btn primary" type="button">
        ${icon('fingerprint')}<span>Unlock</span>
      </button>
      <button id="btn-lock-logout" class="btn secondary" type="button" style="width:100%;margin-top:4px;">Sign out</button>
    </div>
  `;
  document.body.appendChild(overlay);
  $('#btn-lock-logout', overlay).onclick = () => {
    try { localStorage.removeItem('ag_lock_enabled'); } catch {}
    forgetToken();
    document.body.classList.remove('is-locked');
    if (overlay.open) overlay.close();
    if (unlockResolve) {
      unlockResolve(null);
      activeUnlockPromise = null;
    }
    showLogin();
  };
}

let activeUnlockPromise = null;
let unlockResolve = null;

async function fetchUnlockOptions() {
  const optsRes = await fetch('/api/lock/unlock/options', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (optsRes.status === 401) throw new AuthError();
  if (optsRes.status === 429) {
    throw new Error('Too many failed attempts. Try again later.');
  }
  if (optsRes.status === 400) {
    const errObj = await optsRes.json().catch(() => ({}));
    const err = new Error(errObj.detail || 'No passkeys registered for this identity');
    err.noCreds = true;
    throw err;
  }
  if (!optsRes.ok) {
    let err = optsRes.statusText;
    try { err = (await optsRes.json()).detail || err; } catch {}
    throw new Error(err);
  }
  const data = await optsRes.json();
  const chalId = data.challenge_id;
  const opts = data.options || data;
  opts.challenge = base64urlToBuffer(opts.challenge);
  if (opts.allowCredentials) {
    opts.allowCredentials.forEach(c => c.id = base64urlToBuffer(c.id));
  }
  return { chalId, opts };
}

function promptUnlock() {
  if (activeUnlockPromise) return activeUnlockPromise;
  ensureLockOverlay();
  const overlay = $('#lock-overlay');
  document.body.classList.add('is-locked');
  if (!overlay.open) {
    try { overlay.showModal(); } catch {}
  }
  const btn = $('#btn-unlock');
  const msg = $('#lock-msg');

  let prefetchPromise = fetchUnlockOptions().catch((err) => {
    if (err && err.noCreds) {
      try { localStorage.removeItem('ag_lock_enabled'); } catch {}
      state.lockEnabled = false;
      document.body.classList.remove('is-locked');
      if (overlay.open) overlay.close();
      if (unlockResolve) {
        unlockResolve(null);
        activeUnlockPromise = null;
      }
    }
    return null;
  });

  try {
    if (window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) {
      btn.focus({ focusVisible: false });
    }
  } catch {}

  activeUnlockPromise = new Promise((resolve) => {
    unlockResolve = resolve;

    async function doUnlock() {
      if (!window.isSecureContext || !navigator.credentials || !navigator.credentials.get) {
        toast('WebAuthn passkeys require HTTPS or localhost.');
        return;
      }
      try {
        btn.disabled = true;
        btn.innerHTML = `<span class="spin"></span><span>Waiting for passkey…</span>`;
        if (msg) msg.textContent = 'Touch your fingerprint sensor, Face ID, or PIN…';

        let prep = null;
        if (prefetchPromise) {
          prep = await prefetchPromise;
          prefetchPromise = null;
        }
        if (!prep) {
          prep = await fetchUnlockOptions();
        }

        const assertion = await navigator.credentials.get({ publicKey: prep.opts });
        const assertionJSON = {
          id: assertion.id,
          rawId: bufferToBase64url(assertion.rawId),
          type: assertion.type,
          response: {
            authenticatorData: bufferToBase64url(assertion.response.authenticatorData),
            clientDataJSON: bufferToBase64url(assertion.response.clientDataJSON),
            signature: bufferToBase64url(assertion.response.signature),
            userHandle: assertion.response.userHandle ? bufferToBase64url(assertion.response.userHandle) : null,
          },
        };

        const verRes = await fetch('/api/lock/unlock/verify', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ challenge_id: prep.chalId, credential: assertionJSON }),
        });
        if (!verRes.ok) {
          let err = verRes.statusText;
          try { err = (await verRes.json()).detail || err; } catch {}
          throw new Error(err);
        }
        const verData = await verRes.json();
        if (verData.unlock) {
          sessionStorage.setItem('ag_unlock', verData.unlock);
          document.body.classList.remove('is-locked');
          if (overlay.open) overlay.close();
          resolve(verData.unlock);
          activeUnlockPromise = null;
          unlockResolve = null;
        }
      } catch (e) {
        if (e instanceof AuthError) {
          forgetToken();
          document.body.classList.remove('is-locked');
          if (overlay.open) overlay.close();
          showLogin('That token was rejected. Paste the current one.');
          resolve(null);
          activeUnlockPromise = null;
          unlockResolve = null;
          return;
        }
        if (e.name !== 'NotAllowedError') {
          toast(e.message || 'Unlock failed');
        }
        prefetchPromise = fetchUnlockOptions().catch(() => null);
      } finally {
        btn.disabled = false;
        btn.innerHTML = `${icon('fingerprint')}<span>Unlock</span>`;
        if (msg) msg.textContent = 'Unlock to continue.';
      }
    }
    btn.onclick = () => doUnlock();
  });
  return activeUnlockPromise;
}

async function openAppLock() {
  const dlg = openSheet(`<h2>App lock</h2><div id="applock-body">${sheetSpinnerHtml()}</div><div class="actions"><button class="btn secondary" type="button" data-close>Close</button></div>`, 'App lock');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const bodyEl = $('#applock-body', dlg);

  let status;
  try {
    status = await getJSON('/lock/status');
    state.lockEnabled = !!status.enabled;
    state.lockIdleMinutes = status.idle_minutes || 5;
    if (state.lockEnabled) {
      try { localStorage.setItem('ag_lock_enabled', '1'); } catch {}
    } else {
      try { localStorage.removeItem('ag_lock_enabled'); } catch {}
    }
  } catch (e) {
    if (dlg.open) showSheetError(bodyEl, e, () => { dlg.close(); openAppLock(); });
    return;
  }
  if (!dlg.open) return;

  if (!status.available) {
    bodyEl.innerHTML = `
      <p class="lede">App lock needs the lock extra.</p>
      <p>Install it on your computer:</p>
      <pre style="background:var(--surface-2);padding:10px;border-radius:8px;font-size:0.875rem;overflow-x:auto"><code>uv tool install --upgrade 'agents-dialpad[lock]'</code></pre>
    `;
    return;
  }
  dlg.close();

  if (status.secure_context_hint || !window.isSecureContext) {
    const dlg = openSheet(`
      <h2>App lock</h2>
      <p class="lede">App lock needs the HTTPS address (Tailscale). Open the app from there.</p>
      <div class="actions"><button class="btn" type="button" data-close>Done</button></div>
    `, 'App lock');
    $('[data-close]', dlg).onclick = () => dlg.close();
    return;
  }

  if (!status.enabled) {
    const dlg = openSheet(`
      <h2>App lock</h2>
      <p class="lede">Protect this device with Face ID, Touch ID or fingerprint. When turned on, the app locks after ${status.idle_minutes} minutes idle.</p>
      <div class="actions">
        <button class="btn secondary" type="button" data-close>Cancel</button>
        <button class="btn primary" id="btn-lock-turn-on" type="button">Turn on</button>
      </div>
    `, 'App lock');
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('#btn-lock-turn-on', dlg).onclick = async () => {
      try {
        const turnBtn = $('#btn-lock-turn-on', dlg);
        turnBtn.disabled = true;
        turnBtn.textContent = 'Registering...';
        const optData = await postJSON('/lock/register/options', {
          name: /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'Apple Device' : /Android/.test(navigator.userAgent) ? 'Android Device' : 'Passkey',
        });
        const chalId = optData.challenge_id;
        const opts = optData.options || optData;
        opts.challenge = base64urlToBuffer(opts.challenge);
        opts.user.id = base64urlToBuffer(opts.user.id);
        if (opts.excludeCredentials) {
          opts.excludeCredentials.forEach(c => c.id = base64urlToBuffer(c.id));
        }

        const cred = await navigator.credentials.create({ publicKey: opts });
        const credJSON = {
          id: cred.id,
          rawId: bufferToBase64url(cred.rawId),
          type: cred.type,
          response: {
            attestationObject: bufferToBase64url(cred.response.attestationObject),
            clientDataJSON: bufferToBase64url(cred.response.clientDataJSON),
          },
        };

        const verData = await postJSON('/lock/register/verify', {
          challenge_id: chalId,
          credential: credJSON,
        });
        if (verData.unlock) {
          sessionStorage.setItem('ag_unlock', verData.unlock);
        }
        state.lockEnabled = true;
        toast('App lock turned on');
        dlg.close();
        openAppLock();
      } catch (err) {
        if (err.name !== 'NotAllowedError') {
          toast(err.message || 'Registration failed');
        }
        dlg.close();
      }
    };
    return;
  }

  // Lock is enabled
  const credsHtml = (status.credentials || []).map(c => `
    <div class="lock-cred-item">
      <div class="lock-cred-info">
        <span class="lock-cred-name">${esc(c.name || 'Passkey')}</span>
        <span class="lock-cred-meta">Added ${timeAgo(c.created)}</span>
      </div>
      <button class="btn secondary sm" data-remove-cred="${esc(c.id)}" type="button">Remove</button>
    </div>
  `).join('');

  const manageDlg = openSheet(`
    <h2>App lock</h2>
    <p class="lede">App lock is on. Locks after ${status.idle_minutes} minutes idle.</p>
    <div class="lock-creds-list">${credsHtml}</div>
    <div class="actions" style="margin-top:16px;">
      <button class="btn secondary" id="btn-lock-add" type="button">Add passkey</button>
      <button class="btn" type="button" data-close>Done</button>
    </div>
  `, 'App lock');
  $('[data-close]', manageDlg).onclick = () => manageDlg.close();

  $('#btn-lock-add', manageDlg).onclick = async () => {
    try {
      const addBtn = $('#btn-lock-add', manageDlg);
      addBtn.disabled = true;
      addBtn.textContent = 'Registering...';
      const optData = await postJSON('/lock/register/options', {
        name: /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'Apple Device' : /Android/.test(navigator.userAgent) ? 'Android Device' : 'Passkey',
      });
      const chalId = optData.challenge_id;
      const opts = optData.options || optData;
      opts.challenge = base64urlToBuffer(opts.challenge);
      opts.user.id = base64urlToBuffer(opts.user.id);
      if (opts.excludeCredentials) {
        opts.excludeCredentials.forEach(c => c.id = base64urlToBuffer(c.id));
      }

      const cred = await navigator.credentials.create({ publicKey: opts });
      const credJSON = {
        id: cred.id,
        rawId: bufferToBase64url(cred.rawId),
        type: cred.type,
        response: {
          attestationObject: bufferToBase64url(cred.response.attestationObject),
          clientDataJSON: bufferToBase64url(cred.response.clientDataJSON),
        },
      };

      const verData = await postJSON('/lock/register/verify', {
        challenge_id: chalId,
        credential: credJSON,
      });
      if (verData.unlock) {
        sessionStorage.setItem('ag_unlock', verData.unlock);
      }
      toast('Passkey added');
      manageDlg.close();
      openAppLock();
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        toast(err.message || 'Registration failed');
      }
      manageDlg.close();
    }
  };

  $$('[data-remove-cred]', manageDlg).forEach(btn => {
    btn.onclick = async () => {
      const cid = btn.dataset.removeCred;
      if (!confirm('Remove this passkey?')) return;
      try {
        await api('/lock/credentials/' + encodeURIComponent(cid), { method: 'DELETE' });
        toast('Passkey removed');
        manageDlg.close();
        openAppLock();
      } catch (err) {
        toast(err.message || 'Failed to remove passkey');
      }
    };
  });
}

function toggleProjectCollapsed(project) {
  if (state.collapsedProjects.has(project)) state.collapsedProjects.delete(project);
  else state.collapsedProjects.add(project);
  saveCollapsedSet('ag_collapsed_projects', state.collapsedProjects);
  renderList();
}

function toggleFolderCollapsed(project, folder) {
  const k = folderKey(project, folder);
  if (state.collapsedFolders.has(k)) state.collapsedFolders.delete(k);
  else state.collapsedFolders.add(k);
  saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
  renderList();
}

function expandFolderAncestors(project, folderPath) {
  state.collapsedProjects.delete(project);
  saveCollapsedSet('ag_collapsed_projects', state.collapsedProjects);
  if (!folderPath) return;
  const parts = folderPath.split('/').filter(Boolean);
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    state.collapsedFolders.delete(folderKey(project, acc));
  }
  saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
}

function moveToSubmenuConfig(chat) {
  const proj = (chat.project && chat.project.trim()) || '';
  const { groupChatsByProject, flattenFolderTree } = window.RenderUtil || (typeof RenderUtil !== 'undefined' ? RenderUtil : {});
  let flatFolders = [];
  if (proj && groupChatsByProject && flattenFolderTree) {
    const projChats = state.chats.filter((c) => !c.pinned && ((c.project && c.project.trim()) || 'General') === proj);
    const grouped = groupChatsByProject(projChats, { [proj]: state.folders[proj] || [] });
    const pg = grouped.projects.find((p) => p.project === proj);
    if (pg) flatFolders = flattenFolderTree(pg.folders);
  }
  const curFolder = chat.folder || '';
  return {
    label: 'Move to',
    items: [
      {
        label: 'No folder (project root)',
        checked: !curFolder,
        depth: 0,
        run: () => moveChatFolderApi(chat.id, ''),
      },
      ...flatFolders.map((f) => ({
        label: f.name,
        checked: curFolder === f.path,
        depth: f.depth,
        run: () => {
          expandFolderAncestors(proj, f.path);
          moveChatFolderApi(chat.id, f.path);
        },
      })),
    ],
    footer: proj ? {
      icon: 'folderPlus',
      label: 'New folder',
      run: () => openCreateFolder(proj, '', (newPath) => {
        expandFolderAncestors(proj, newPath);
        return moveChatFolderApi(chat.id, newPath);
      }),
    } : null,
  };
}

function bindSidebarEvents() {
  const list = $('#chat-list');
  if (!list || list.dataset.bound) return;
  list.dataset.bound = '1';

  let draggedChat = null;

  list.addEventListener('click', (e) => {
    const toggleProj = e.target.closest('[data-toggle-project]');
    if (toggleProj) {
      e.preventDefault();
      toggleProjectCollapsed(toggleProj.dataset.toggleProject);
      return;
    }
    const newFolderBtn = e.target.closest('[data-new-folder]');
    if (newFolderBtn) {
      e.preventDefault();
      e.stopPropagation();
      openCreateFolder(newFolderBtn.dataset.newFolder, newFolderBtn.dataset.parentFolder || '');
      return;
    }
    const toggleFolderBtn = e.target.closest('[data-toggle-folder]');
    if (toggleFolderBtn) {
      e.preventDefault();
      toggleFolderCollapsed(toggleFolderBtn.dataset.toggleFolderProj, toggleFolderBtn.dataset.toggleFolder);
      return;
    }
    const folderMenuBtn = e.target.closest('[data-folder-menu]');
    if (folderMenuBtn) {
      e.preventDefault();
      e.stopPropagation();
      if ($('#menu') && menuAnchor === folderMenuBtn) return closeMenu();
      const proj = folderMenuBtn.dataset.folderMenuProj;
      const folder = folderMenuBtn.dataset.folderMenu;
      openMenu(folderMenuBtn, [
        { icon: 'folderPlus', label: 'New subfolder', run: () => openCreateFolder(proj, folder) },
        { icon: 'plus', label: 'New chat in folder', run: () => openNewChat({ project: proj, folder }) },
        { icon: 'edit', label: 'Rename folder', run: () => openRenameFolder(proj, folder) },
        { icon: 'trash', label: 'Delete folder', danger: true, run: () => deleteFolder(proj, folder) },
      ]);
      return;
    }
    const chatMenuBtn = e.target.closest('[data-chat-menu]');
    if (chatMenuBtn) {
      e.preventDefault();
      e.stopPropagation();
      if ($('#menu') && menuAnchor === chatMenuBtn) return closeMenu();
      const chat = state.chats.find((c) => c.id === chatMenuBtn.dataset.chatMenu);
      if (!chat) return;
      openMenu(chatMenuBtn, [
        { icon: 'folder', label: 'Move to', submenu: () => moveToSubmenuConfig(chat) },
        { icon: 'edit', label: 'Rename', run: () => renameChat(chat) },
        { icon: 'pin', label: chat.pinned ? 'Unpin' : 'Pin', run: () => togglePin(chat) },
        { icon: 'trash', label: 'Delete chat', danger: true, run: () => deleteChat(chat) },
      ]);
    }
  });

  list.addEventListener('dragstart', (e) => {
    const item = e.target.closest('[data-chat-id]');
    if (!item) return;
    draggedChat = {
      id: item.dataset.chatId,
      project: item.dataset.project,
      folder: item.dataset.folder || '',
    };
    item.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedChat.id);
    }
  });

  list.addEventListener('dragend', () => {
    draggedChat = null;
    $$('.is-dragging', list).forEach((el) => el.classList.remove('is-dragging'));
    $$('.is-drop-target', list).forEach((el) => el.classList.remove('is-drop-target'));
  });

  list.addEventListener('dragover', (e) => {
    if (!draggedChat) return;
    const dropEl = e.target.closest('[data-drop-project]');
    if (!dropEl) return;
    const targetProj = dropEl.dataset.dropProject;
    const targetFolder = dropEl.dataset.dropFolder || '';
    if (targetProj !== draggedChat.project || targetFolder === draggedChat.folder) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    $$('.is-drop-target', list).forEach((el) => {
      if (el !== dropEl) el.classList.remove('is-drop-target');
    });
    dropEl.classList.add('is-drop-target');
  });

  list.addEventListener('dragleave', (e) => {
    const dropEl = e.target.closest('[data-drop-project]');
    if (!dropEl) return;
    if (!dropEl.contains(e.relatedTarget)) {
      dropEl.classList.remove('is-drop-target');
    }
  });

  list.addEventListener('drop', (e) => {
    const dropEl = e.target.closest('[data-drop-project]');
    $$('.is-drop-target', list).forEach((el) => el.classList.remove('is-drop-target'));
    if (!draggedChat || !dropEl) return;
    const targetProj = dropEl.dataset.dropProject;
    const targetFolder = dropEl.dataset.dropFolder || '';
    if (targetProj !== draggedChat.project || targetFolder === draggedChat.folder) return;
    e.preventDefault();
    const chatId = draggedChat.id;
    draggedChat = null;
    state.collapsedProjects.delete(targetProj);
    saveCollapsedSet('ag_collapsed_projects', state.collapsedProjects);
    if (targetFolder) {
      state.collapsedFolders.delete(folderKey(targetProj, targetFolder));
      saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
    }
    moveChatFolderApi(chatId, targetFolder);
  });
}

function renderList() {
  const list = $('#chat-list'); if (!list) return;
  if (state.query) return;
  const hasFolders = state.folders && Object.values(state.folders).some((fs) => Array.isArray(fs) && fs.length);
  if (!state.chats.length && !hasFolders) {
    if (!state.listLoaded) {
      // Chat rows built from the real row markup with gray blocks for the text, shown only after 300 ms.
      if (!state.listSkeletonScheduled) {
        state.listSkeletonScheduled = true;
        scheduleDelayedSkeleton(list, () => `<div class="is-skeleton" aria-hidden="true">${'<div class="chat-item"><span class="chat-row"><span class="t"><span class="skel-block skel-line" style="width:62%"></span><span class="skel-block skel-line skel-sub" style="width:38%"></span></span></span></div>'.repeat(5)}</div>`,
          300, () => !state.listLoaded && !state.chats.length && !state.query);
      }
      return;
    }
    list.removeAttribute('aria-busy');
    list.innerHTML = `<div class="empty">
      ${icon('chat')}
      <p><b>No chats yet</b></p>
      <p class="empty-sub">Conversations with local agents will appear here.</p>
      <button class="btn primary phone-only" id="empty-new" type="button">Start a chat</button>
    </div>`;
    const btn = $('#empty-new');
    if (btn) btn.onclick = () => openNewChat();
    return;
  }
  const activeId = (cur && cur.chat.id) || state.loadingChatId;
  const chatRow = (c, showProject = false, depth = 0) => `
    <div class="chat-item${depth > 0 ? ' in-folder' : ''}${c.id === activeId ? ' is-active' : ''}" data-chat-id="${esc(c.id)}" data-project="${esc((c.project && c.project.trim()) || 'General')}" data-folder="${esc(c.folder || '')}" draggable="true" style="--depth:${depth}">
      <a class="chat-row" href="#/c/${c.id}"${c.id === activeId ? ' aria-current="page"' : ''}>
        <span class="t"><span class="title">${esc(c.title)}</span>
        <span class="meta">${esc(providerLabel(c.provider))}${showProject && c.project ? ` · ${esc(c.project)}` : ''}${showProject && c.folder ? ` / ${esc(c.folder)}` : ''} · ${esc(timeAgo(c.updated))}</span></span>
        ${c.pinned ? `<span class="pin-badge" aria-hidden="true">${icon('pin')}</span>` : ''}
        ${c.running ? '<span class="dot" role="img" aria-label="Running"></span>' : ''}
      </a>
      <button class="icon-btn row-more" type="button" aria-label="Chat options" aria-haspopup="menu" aria-expanded="false" data-chat-menu="${esc(c.id)}">${icon('more')}</button>
    </div>`;

  const renderFolderNode = (proj, node, depth = 0) => {
    const isFolderCollapsed = state.collapsedFolders.has(folderKey(proj, node.path));
    let out = `<div class="folder-section${isFolderCollapsed ? ' is-collapsed' : ''}" data-project="${esc(proj)}" data-folder="${esc(node.path)}" style="--depth:${depth}">
      <div class="folder-header" data-drop-project="${esc(proj)}" data-drop-folder="${esc(node.path)}">
        <button class="folder-toggle" type="button" aria-expanded="${!isFolderCollapsed}" data-toggle-folder-proj="${esc(proj)}" data-toggle-folder="${esc(node.path)}">
          <span class="sec-chev">${icon('chev')}</span>
          <span class="folder-ico">${icon('folder')}</span>
          <span class="sec-name">${esc(node.name)}</span>
          <span class="sec-count">${node.totalCount}</span>
        </button>
        <button class="icon-btn sec-action folder-add-sub" type="button" aria-label="New subfolder in ${esc(node.name)}" title="New subfolder" data-new-folder="${esc(proj)}" data-parent-folder="${esc(node.path)}">${icon('folderPlus')}</button>
        <button class="icon-btn sec-action" type="button" aria-label="Folder options for ${esc(node.name)}" aria-haspopup="menu" aria-expanded="false" data-folder-menu-proj="${esc(proj)}" data-folder-menu="${esc(node.path)}">${icon('more')}</button>
      </div>`;
    if (!isFolderCollapsed) {
      out += '<div class="folder-body">';
      for (const child of node.folders) {
        out += renderFolderNode(proj, child, depth + 1);
      }
      out += node.chats.map((c) => chatRow(c, false, depth + 1)).join('');
      if (!node.folders.length && !node.chats.length) {
        out += `<div class="folder-empty" style="--depth:${depth}">Empty folder</div>`;
      }
      out += '</div>';
    }
    out += '</div>';
    return out;
  };

  const { groupChatsByProject } = window.RenderUtil || (typeof RenderUtil !== 'undefined' ? RenderUtil : {});
  const grouped = groupChatsByProject
    ? groupChatsByProject(state.chats, state.folders)
    : { pinned: state.chats.filter((c) => c.pinned), projects: [] };

  let html = '';
  if (grouped.pinned.length) {
    html += `<div class="chat-sec-label">${icon('pin')}<span>Pinned</span></div>` + grouped.pinned.map((c) => chatRow(c, true, 0)).join('');
  }
  for (const pg of grouped.projects) {
    const proj = pg.project;
    const projPath = (state.info && state.info.project_paths && state.info.project_paths[proj]) || '';
    const isProjCollapsed = state.collapsedProjects.has(proj);
    html += `<div class="proj-section${isProjCollapsed ? ' is-collapsed' : ''}" data-project="${esc(proj)}">
      <div class="proj-header" data-drop-project="${esc(proj)}" data-drop-folder="">
        <button class="proj-toggle" type="button" aria-expanded="${!isProjCollapsed}" data-toggle-project="${esc(proj)}"${projPath ? ` title="${esc(projPath)}"` : ''}>
          <span class="sec-chev">${icon('chev')}</span>
          <span class="sec-name">${esc(proj)}</span>
          <span class="sec-count">${pg.totalCount}</span>
        </button>
        <button class="icon-btn sec-action" type="button" aria-label="New folder in ${esc(proj)}" title="New folder" data-new-folder="${esc(proj)}">${icon('folderPlus')}</button>
      </div>`;
    if (!isProjCollapsed) {
      html += '<div class="proj-body">';
      for (const fg of pg.folders) {
        html += renderFolderNode(proj, fg, 0);
      }
      html += pg.rootChats.map((c) => chatRow(c, false, 0)).join('');
      html += '</div>';
    }
    html += '</div>';
  }
  list.removeAttribute('aria-busy');
  list.innerHTML = html;
}

function renderSearchResults(results) {
  const list = $('#chat-list'); if (!list) return;
  if (!results.length) {
    list.innerHTML = `<div class="empty"><p class="note">No chats match “${esc(state.query)}”.</p></div>`;
    return;
  }
  const activeId = (cur && cur.chat.id) || state.loadingChatId;
  list.innerHTML = results.map((c) => `
    <div class="chat-item${c.id === activeId ? ' is-active' : ''}">
      <a class="chat-row" href="#/c/${c.id}"${c.id === activeId ? ' aria-current="page"' : ''}>
        <span class="t"><span class="title">${esc(c.title)}</span>
        ${c.snippet ? `<span class="snip">${esc(c.snippet)}</span>` : ''}
        <span class="meta">${esc(providerLabel(c.provider))} · ${esc(c.project)}${c.folder ? ` / ${esc(c.folder)}` : ''} · ${esc(timeAgo(c.updated))}</span></span>
        ${c.pinned ? `<span class="pin-badge" aria-hidden="true">${icon('pin')}</span>` : ''}
        ${c.running ? '<span class="dot" role="img" aria-label="Running"></span>' : ''}
      </a>
    </div>`).join('');
}

async function refreshList() {
  if (!$('.shell') || state.query) return;
  try {
    const d = await getJSON('/chats');
    if (state.pendingMutations > 0) return;   // an optimistic edit is in flight; its own refresh follows
    if (pendingChatDeletes.size) d.chats = d.chats.filter((c) => !pendingChatDeletes.has(c.id));   // deleted, Undo still open
    state.listLoaded = true;
    const folders = d.folders || {};
    const runningId = cur && cur.live ? cur.chat.id : null;
    const { chatListSignature } = window.RenderUtil || (typeof RenderUtil !== 'undefined' ? RenderUtil : {});
    const sig = chatListSignature ? chatListSignature(d.chats, runningId, folders) : JSON.stringify(d);
    if (sig !== state.sig) {
      state.sig = sig;
      state.chats = d.chats;
      state.folders = folders;
      try {
        const summary = d.chats.map((c) => ({
          id: c.id,
          title: c.title,
          updated: c.updated,
          project: c.project,
          folder: c.folder || '',
          provider: c.provider,
          pinned: !!c.pinned,
          running: !!c.running,
        }));
        localStorage.setItem('ag_cached_chats', JSON.stringify(summary));
        localStorage.setItem('ag_cached_folders', JSON.stringify(folders));
      } catch {}
      renderList();
      if (!cur) showEmptyPane();
    } else if (!state.chats.length) {
      renderList();
    }
  } catch (e) {
    state.listLoaded = true;
    if (!state.chats.length) renderList();
    if (e instanceof AuthError) { forgetToken(); showLogin('That token was rejected. Paste the current one.'); }
  }
}
setInterval(() => {
  if (document.hidden) return;
  if (document.body.classList.contains('sheet-open') || document.querySelector('dialog[open]')) return;
  const shell = $('.shell');
  if (window.innerWidth < 760 && shell && shell.dataset.view === 'chat') return;
  refreshList();
}, 8000);

async function loadInfo() { state.info = await getJSON('/info'); return state.info; }
const providerLabel = (name) => { const p = state.info && state.info.providers.find((x) => x.name === name); return p ? p.label : name; };
const modelLabel = (provider, id) => {
  const p = state.info && state.info.providers.find((x) => x.name === provider);
  const m = p && p.models.find((x) => x.id === id);
  return m ? m.label : (id || 'Default');
};
const modelOptions = (p, selected) => (p ? p.models : []).map((m) =>
  `<option value="${esc(m.id)}"${m.id === selected ? ' selected' : ''}>${esc(m.label)}</option>`).join('');

/* ===================== sheets: new chat, model, limits ===================== */
async function openNewChat(opts = {}) {
  let info = state.info;
  let dlg;
  const renderForm = () => {
    if (info.folders) state.folders = info.folders;
    const initProj = opts.project || (cur && cur.chat && cur.chat.project) || info.projects[0] || '';
    const initFolder = opts.folder || '';
    const isUsable = (p) => p.available && (!p.status || p.status.state === 'ready' || p.status.state === 'unknown');
    const usable = info.providers.filter(isUsable);
    const first = usable[0] || info.providers[0];
    const isClaude = (first && first.name === 'claude');
    const firstModes = (first && first.modes) ? first.modes : info.modes;
    const provOptions = info.providers.map((p) => {
      let disabled = false;
      let suffix = '';
      const st = p.status ? p.status.state : (p.available ? 'ready' : 'not_installed');
      if (st === 'not_signed_in') {
        disabled = true;
        suffix = ' (sign in on the computer)';
      } else if (st === 'not_installed' || !p.available) {
        disabled = true;
        suffix = ' (not installed)';
      }
      const isSelected = first && p.name === first.name;
      return `<option value="${esc(p.name)}"${disabled ? ' disabled' : ''}${isSelected ? ' selected' : ''}>${esc(p.label)}${suffix}</option>`;
    }).join('');
    const signedOut = info.providers.find((p) => p.status && p.status.state === 'not_signed_in');
    const provNote = signedOut ? `<p class="note" id="n-prov-note">${esc(signedOut.note || `${signedOut.label} isn't signed in on the computer.`)}</p>` : '';
    const canOpen = info.allow_open_folder !== false;
    const projPathHint = (proj) => (info.project_paths && info.project_paths[proj]) || '';
    const formHtml = `<form id="f-new"><h2>New chat</h2>
      <label for="n-prov">Agent</label>
      <select id="n-prov">${provOptions}</select>
      ${provNote}
      <label for="n-model" id="lbl-model">Model</label>
      <select id="n-model">${modelOptions(first, '')}</select>
      <label for="n-proj">Project folder</label>
      <div class="proj-select-row">
        <select id="n-proj">${info.projects.map((p) => `<option${initProj === p ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>
        ${canOpen ? '<button class="btn secondary proj-browse-btn" type="button" id="btn-browse-proj">Browse…</button>' : ''}
      </div>
      <div class="proj-path-hint" id="n-proj-path">${esc(projPathHint(initProj))}</div>
      <div id="n-folder-wrap">
        <label for="n-folder">Subfolder</label>
        <select id="n-folder"></select>
      </div>
      <label for="n-mode">Permissions</label>
      <select id="n-mode">${firstModes.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('')}</select>
      <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="n-go">Start</button></div>
      <button class="btn secondary" type="button" id="btn-continue-desk" style="width: 100%; margin-top: 12px;" ${isClaude ? '' : 'hidden'}>Continue a desktop session</button>
    </form>`;
    if (!dlg) dlg = openSheet(formHtml, 'New chat');
    else $('.sheet-body', dlg).innerHTML = formHtml;
    const syncNewChatFolders = (proj, selectedFolder = '') => {
      const folders = (state.folders && state.folders[proj]) || [];
      const wrap = $('#n-folder-wrap', dlg);
      const sel = $('#n-folder', dlg);
      const allPaths = selectedFolder && !folders.includes(selectedFolder) ? [...folders, selectedFolder] : folders;
      const { groupChatsByProject, flattenFolderTree } = window.RenderUtil || (typeof RenderUtil !== 'undefined' ? RenderUtil : {});
      let flat = allPaths.map((f) => ({ name: f, path: f, depth: 0 }));
      if (groupChatsByProject && flattenFolderTree && allPaths.length) {
        const grouped = groupChatsByProject([], { [proj]: allPaths });
        const pg = grouped.projects.find((p) => p.project === proj);
        if (pg) flat = flattenFolderTree(pg.folders);
      }
      wrap.hidden = !flat.length;
      sel.innerHTML = `<option value="">None (project root)</option>` + flat.map((f) => {
        const pad = '\u00A0\u00A0'.repeat(f.depth);
        return `<option value="${esc(f.path)}"${f.path === selectedFolder ? ' selected' : ''}>${pad}${esc(f.name)}</option>`;
      }).join('');
    };
    const syncProjPath = (proj) => {
      const el = $('#n-proj-path', dlg);
      if (el) el.textContent = projPathHint(proj);
    };
    syncNewChatFolders(initProj, initFolder);
    syncProjPath(initProj);
    $('#n-proj', dlg).onchange = () => {
      const p = $('#n-proj', dlg).value;
      syncProjPath(p);
      syncNewChatFolders(p, '');
    };
    const browseBtn = $('#btn-browse-proj', dlg);
    if (browseBtn) {
      browseBtn.onclick = () => {
        const curProj = $('#n-proj', dlg).value;
        openFolderPicker({
          initialPath: projPathHint(curProj),
          onSelect: (res) => {
            if (Array.isArray(res.projects)) info.projects = res.projects;
            if (res.project_paths) info.project_paths = res.project_paths;
            state.info = info;
            const projSel = $('#n-proj', dlg);
            if (projSel) {
              projSel.innerHTML = info.projects.map((p) => `<option${res.project === p ? ' selected' : ''}>${esc(p)}</option>`).join('');
              projSel.value = res.project;
            }
            syncProjPath(res.project);
            syncNewChatFolders(res.project, '');
            toast(`Project scope: ${res.project}`);
          },
        });
      };
    }
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('#n-prov', dlg).onchange = () => {
      const val = $('#n-prov', dlg).value;
      const prov = info.providers.find((p) => p.name === val);
      $('#n-model', dlg).innerHTML = modelOptions(prov, '');
      const pModes = (prov && prov.modes) ? prov.modes : info.modes;
      $('#n-mode', dlg).innerHTML = pModes.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
      $('#btn-continue-desk', dlg).hidden = val !== 'claude';
    };
    $('#btn-continue-desk', dlg).onclick = () => {
      const proj = $('#n-proj', dlg).value;
      const mode = $('#n-mode', dlg).value;
      dlg.close();
      openContinueDesk(info, proj, mode);
    };
    const createKey = newIdemKey();
    $('#f-new', dlg).onsubmit = async (e) => {
      e.preventDefault();
      const go = $('#n-go', dlg);
      if (go.disabled) return;
      setBusy(go, true);
      const prov = $('#n-prov', dlg).value;
      const project = $('#n-proj', dlg).value;
      const mode = $('#n-mode', dlg).value;
      const folder = $('#n-folder', dlg).value || '';
      try {
        const chat = await postJSON('/chats', {
          provider: prov,
          model: $('#n-model', dlg).value,
          project,
          mode,
          folder,
        }, idemHeaders(createKey));
        if (folder) {
          state.collapsedProjects.delete(project);
          saveCollapsedSet('ag_collapsed_projects', state.collapsedProjects);
          state.collapsedFolders.delete(folderKey(project, folder));
          saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
        }
        dlg.close();
        location.hash = '#/c/' + chat.id;
        refreshList();
      } catch (err) { setBusy(go, false); handleErr(err); }
    };
  };
  if (info) {
    loadInfo().catch(() => {});
    renderForm();
    return;
  }
  dlg = openSheet(`<h2>New chat</h2><div id="new-chat-body">${sheetSpinnerHtml()}</div><div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button></div>`, 'New chat');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const loadAndRender = async () => {
    const bodyEl = $('#new-chat-body', dlg);
    if (bodyEl) bodyEl.innerHTML = sheetSpinnerHtml();
    try {
      info = await loadInfo();
      if (dlg.open) renderForm();
    } catch (e) {
      if (dlg.open && bodyEl) showSheetError(bodyEl, e, loadAndRender);
    }
  };
  loadAndRender();
}

async function openContinueDesk(info, initialProj, initialMode) {
  const canOpen = info.allow_open_folder !== false;
  const projPathHint = (proj) => (info.project_paths && info.project_paths[proj]) || '';
  const dlg = openSheet(`
    <h2>Continue a desktop session</h2>
    <label for="cd-proj">Project folder</label>
    <div class="proj-select-row">
      <select id="cd-proj">${info.projects.map((p) => `<option${p === initialProj ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>
      ${canOpen ? '<button class="btn secondary proj-browse-btn" type="button" id="btn-cd-browse">Browse…</button>' : ''}
    </div>
    <div class="proj-path-hint" id="cd-proj-path">${esc(projPathHint(initialProj))}</div>
    <label for="cd-mode">Permissions</label>
    <select id="cd-mode">${info.modes.map((m) => `<option value="${esc(m.id)}"${m.id === initialMode ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
    <label>Recent sessions</label>
    <div class="desk-list" id="cd-list"><p class="lede">Loading…</p></div>
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button></div>
  `, 'Continue a desktop session');
  $('[data-close]', dlg).onclick = () => dlg.close();

  const projSel = $('#cd-proj', dlg);
  const pathEl = $('#cd-proj-path', dlg);
  const listEl = $('#cd-list', dlg);

  const browseBtn = $('#btn-cd-browse', dlg);
  if (browseBtn) {
    browseBtn.onclick = () => {
      openFolderPicker({
        initialPath: projPathHint(projSel.value),
        onSelect: (res) => {
          if (Array.isArray(res.projects)) info.projects = res.projects;
          if (res.project_paths) info.project_paths = res.project_paths;
          state.info = info;
          projSel.innerHTML = info.projects.map((p) => `<option${res.project === p ? ' selected' : ''}>${esc(p)}</option>`).join('');
          projSel.value = res.project;
          if (pathEl) pathEl.textContent = projPathHint(res.project);
          loadSessions();
        },
      });
    };
  }

  async function loadSessions() {
    listEl.innerHTML = sheetSpinnerHtml();
    let sessions;
    try {
      sessions = await getJSON(`/projects/${encodeURIComponent(projSel.value)}/desk-sessions`);
    } catch (e) {
      return showSheetError(listEl, e, loadSessions);
    }
    if (!dlg.open) return;
    if (!sessions.length) {
      listEl.innerHTML = '<p class="lede">No desktop sessions found for this folder.</p>';
      return;
    }
    listEl.innerHTML = sessions.map((s) => `
      <button class="desk-row" type="button" data-id="${esc(s.id)}">
        <span class="desk-preview">${esc(s.preview)}</span>
        <span class="desk-time">${esc(timeAgo(s.updated))}</span>
      </button>
    `).join('');

    $$('.desk-row', listEl).forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const chat = await getJSON('/chats/import', {
            method: 'POST',
            body: JSON.stringify({
              project: projSel.value,
              mode: $('#cd-mode', dlg).value,
              session_id: btn.dataset.id,
            }),
          });
          dlg.close();
          location.hash = '#/c/' + chat.id;
          refreshList();
        } catch (err) {
          btn.disabled = false;
          handleErr(err);
        }
      };
    });
  }

  projSel.onchange = () => {
    if (pathEl) pathEl.textContent = projPathHint(projSel.value);
    loadSessions();
  };
  await loadSessions();
}

async function openModelPicker() {
  if (!cur) return;
  let info; try { info = state.info || await loadInfo(); } catch (e) { return handleErr(e); }
  const chat = cur.chat, p = info.providers.find((x) => x.name === chat.provider);
  const dlg = openSheet(`<form id="f-model"><h2>Model</h2>
    <p class="lede">${esc(p ? p.label : chat.provider)}. Applies from your next message.</p>
    <label for="m-sel">Model</label><select id="m-sel">${modelOptions(p, chat.model || '')}</select>
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="m-go">Save</button></div></form>`, 'Choose model');
  $('[data-close]', dlg).onclick = () => dlg.close();
  $('#f-model', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const go = $('#m-go', dlg); go.setAttribute('aria-busy', 'true');
    try {
      const r = await getJSON('/chats/' + chat.id, { method: 'PATCH', body: JSON.stringify({ model: $('#m-sel', dlg).value }) });
      chat.model = r.model; dlg.close(); updateHeader();
    } catch (err) { go.removeAttribute('aria-busy'); handleErr(err); }
  };
}

function limitsHTML(data) {
  if (!data || !data.providers || !data.providers.length) return '<p class="note">No agents available.</p>';
  return data.providers.map((p) => {
    const rows = p.rows.map((r) => {
      const cls = r.remaining < 15 ? 'low' : r.remaining < 40 ? 'mid' : '';
      const name = r.group === p.label ? r.label : `${r.group} · ${r.label}`;   // don't repeat the section heading
      return `<div class="lim"><div class="lim-top"><span>${esc(name)}</span><b>${r.remaining}% left</b></div>
        <div class="track" role="progressbar" aria-label="${esc(name)}" aria-valuenow="${r.remaining}" aria-valuemin="0" aria-valuemax="100"><i class="${cls}" style="width:${r.remaining}%"></i></div>
        <small>${esc(resetsIn(r.resets_at))}</small></div>`;
    }).join('');
    return `<section class="lim-sec"><h3>${esc(p.label)}</h3>${rows || `<p class="note">${esc(p.note || 'No data.')}</p>`}</section>`;
  }).join('');
}
async function openLimits(force) {
  let dlg = $('#ldlg');
  if (!dlg) {
    dlg = openSheet(`<h2>Usage limits</h2><div id="lbody">${sheetSpinnerHtml()}</div>
      <div class="actions"><button class="btn secondary" type="button" id="lrefresh">Refresh</button><button class="btn" type="button" data-close>Done</button></div>`, 'Usage limits');
    dlg.id = 'ldlg';
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('#lrefresh', dlg).onclick = () => openLimits(true);
  } else $('#lbody', dlg).innerHTML = sheetSpinnerHtml();
  try {
    const limitsData = await getJSON('/limits' + (force === true ? '?refresh=true' : ''));
    if (!dlg.open) return;
    $('#lbody', dlg).innerHTML = limitsHTML(limitsData);
  }
  catch (e) { if (dlg.open) showSheetError($('#lbody', dlg), e, () => openLimits(force)); }
}

async function openSchedules() {
  let dlg = $('#sdlg');
  if (!dlg) {
    dlg = openSheet(`<h2>Schedules</h2><div id="sbody">${sheetSpinnerHtml()}</div>
      <p class="note" style="margin-top:16px">Edit schedules in config.json on the computer.</p>
      <div class="actions"><button class="btn" type="button" data-close>Done</button></div>`, 'Schedules');
    dlg.id = 'sdlg';
    $('[data-close]', dlg).onclick = () => dlg.close();
  } else $('#sbody', dlg).innerHTML = sheetSpinnerHtml();

  try {
    const list = await getJSON('/schedules');
    if (!dlg.open) return;
    if (!list.length) {
      $('#sbody', dlg).innerHTML = '<p class="note">No schedules configured.</p>';
      return;
    }
    const fmtNext = (iso) => {
      try {
        const d = new Date(iso);
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const day = days[d.getDay()];
        const h = String(d.getHours()).padStart(2, '0');
        const m = String(d.getMinutes()).padStart(2, '0');
        return `${day} ${h}:${m}`;
      } catch { return iso; }
    };
    $('#sbody', dlg).innerHTML = list.map((s, idx) => `
      <div class="sched-row">
        <div class="sched-info">
          <div class="sched-name">${esc(s.name)}</div>
          <div class="sched-meta">Next: ${esc(fmtNext(s.next_run))} · Last: ${esc(s.last_run || 'never')} · ${esc(s.project)} (${esc(s.agent)})</div>
        </div>
        <button class="btn secondary" type="button" data-run-idx="${idx}">Run now</button>
      </div>
    `).join('');

    list.forEach((s, idx) => {
      const btn = dlg.querySelector(`[data-run-idx="${idx}"]`);
      if (btn) {
        btn.onclick = async () => {
          btn.setAttribute('aria-busy', 'true');
          btn.disabled = true;
          try {
            const res = await postJSON('/schedules/' + encodeURIComponent(s.name) + '/run');
            dlg.close();
            location.hash = '#/c/' + res.chat_id;
            refreshList();
          } catch (err) {
            btn.removeAttribute('aria-busy');
            btn.disabled = false;
            handleErr(err);
          }
        };
      }
    });
  } catch (e) {
    if (dlg.open) showSheetError($('#sbody', dlg), e, openSchedules);
  }
}

function handleErr(e) {
  if (e instanceof AuthError) { forgetToken(); showLogin('That token was rejected. Paste the current one.'); }
  else toast(e.message || 'Something went wrong');
}

/* ===================== conversation ===================== */
function showEmptyPane() {
  const pane = $('#pane'); if (!pane) return;
  if (!state.chats.length) {
    pane.innerHTML = `
      <header class="bar empty-bar">
        <button class="icon-btn side-expand" id="btn-side-expand" type="button" aria-label="Expand sidebar" title="Expand sidebar (${esc(fmtKey('Mod+B'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+B' : 'Control+B'}">${icon('sidebar')}</button>
      </header>
      <div class="empty empty-hero">
        <div class="empty-badge">
          <img src="/logo-mark.svg" alt="" class="empty-logo" width="44" height="44">
        </div>
        <h2 class="empty-title">Dialpad</h2>
        <p class="empty-sub">Pick up the line to an agent running on this computer.</p>
        <button class="btn primary" id="pane-new" type="button">Start a chat</button>
      </div>`;
    $('#pane-new').onclick = openNewChat;
  } else {
    pane.innerHTML = `
      <header class="bar empty-bar">
        <button class="icon-btn side-expand" id="btn-side-expand" type="button" aria-label="Expand sidebar" title="Expand sidebar (${esc(fmtKey('Mod+B'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+B' : 'Control+B'}">${icon('sidebar')}</button>
      </header>
      <div class="empty">
        ${icon('chat')}
        <p><b>Pick a conversation</b></p>
        <p class="empty-sub">Choose a chat from the sidebar to continue.</p>
      </div>`;
  }
  const shell = $('.shell'); if (shell) shell.dataset.running = 'false';
}

function showLoadingPane(id) {
  const pane = $('#pane'); if (!pane) return;
  const known = (state.chats || []).find((c) => c.id === id) || null;
  pane.innerHTML = paneHTML(known || {}, true);
  const title = $('#title');
  if (known && known.mode) {
    updateHeader(known);
  } else if (known) {
    title.textContent = known.title;
    $('#sub').textContent = `${providerLabel(known.provider)} · ${known.project}`;
  } else {
    title.innerHTML = '<span class="skel-block skel-line" style="width:12rem"></span>';
    $('#sub').innerHTML = '<span class="skel-block skel-line skel-sub" style="width:8rem"></span>';
  }
  // Fast loads never flash gray blocks: the shapes only appear if the chat takes longer than 300 ms.
  scheduleDelayedSkeleton($('#thread'), threadSkeletonHTML, 300);
  const shell = $('.shell'); if (shell) shell.dataset.running = 'false';
}

function teardownChat() {
  closeMenu();
  const input = $('#input');
  if (input && cur && cur.chat) state.drafts[cur.chat.id] = input.value;
  if (cur && cur.chat && !pendingChatDeletes.has(cur.chat.id)) rememberChat(cur.chat);
  if (cur) cur.destroy();
  cur = null;
}

function createChatView(chat, els) {
  const view = {
    chat,
    live: null,
    ctrl: null,
    gen: 0,
    stick: true,
    els,
    onRunningChange: null,
    _renderQueued: false,
    _idleChunkId: null,
    _pendingMdTimer: null,
    _recoverDelay: 3000,
    renderedEvents: 0,
    lastMdTime: 0,

    renderThread() {
      if (!this.els.thread) return;
      this.els.thread.dataset.chatId = this.chat.id;       // lets approval buttons find their chat
      let topNote = '';
      if (this.chat.imported && (!this.chat.messages || this.chat.messages.length === 0)) {
        topNote = '<div class="thread-note">Continued from a session on the computer. Earlier messages stay there, but the agent remembers them.</div>';
      }
      const msgs = this.chat.messages || [];
      if (this._idleChunkId) {
        if (typeof cancelIdleCallback !== 'undefined') cancelIdleCallback(this._idleChunkId);
        else clearTimeout(this._idleChunkId);
        this._idleChunkId = null;
      }
      if (msgs.length <= 40) {
        this.els.thread.innerHTML = topNote + msgs.map(msgHTML).join('') + '<div class="live-slot"></div>';
        this.renderLive();
        updateSubagentsBadge(this);
        return;
      }

      // Render the last 40 first
      const last40 = msgs.slice(-40);
      this.els.thread.innerHTML = last40.map(msgHTML).join('') + '<div class="live-slot"></div>';
      this.renderLive();
      updateSubagentsBadge(this);

      // Chunked prepending of older messages (40 at a time)
      let nextEnd = msgs.length - 40;
      const scheduleChunk = () => {
        const scheduleFn = typeof requestIdleCallback !== 'undefined' ? requestIdleCallback : (cb) => setTimeout(cb, 16);
        this._idleChunkId = scheduleFn(() => {
          if (!this.els.thread || nextEnd <= 0) return;
          const start = Math.max(0, nextEnd - 40);
          const chunk = msgs.slice(start, nextEnd);
          nextEnd = start;

          const prevH = this.els.msgs ? this.els.msgs.scrollHeight : 0;
          const prevTop = this.els.msgs ? this.els.msgs.scrollTop : 0;

          const temp = document.createElement('div');
          const isFirstChunk = (start === 0);
          temp.innerHTML = (isFirstChunk ? topNote : '') + chunk.map(msgHTML).join('');

          while (temp.lastChild) {
            this.els.thread.insertBefore(temp.lastChild, this.els.thread.firstChild);
          }

          if (this.els.msgs) {
            const addedH = this.els.msgs.scrollHeight - prevH;
            this.els.msgs.scrollTop = prevTop + addedH;
            if (this.stick) this.scrollToEnd(false);
          }

          if (nextEnd > 0) scheduleChunk();
        });
      };
      scheduleChunk();
    },

    renderLive() {
      if (!this.els.thread) return;
      const slot = this.els.thread.querySelector('.live-slot');
      if (!slot) return;
      if (!this.live || !this.live.events.length) {
        slot.className = 'live-slot';
        slot.innerHTML = '';
        this.renderedEvents = 0;
        this.lastMdTime = 0;
        return;
      }
      slot.className = 'live-slot msg assistant';

      let container = slot.querySelector('.live-container');
      if (!container) {
        slot.innerHTML = '<div class="prose live-container"></div>';
        container = slot.querySelector('.live-container');
        this.renderedEvents = 0;
      }

      const { splitLiveEvents } = window.RenderUtil || (typeof RenderUtil !== 'undefined' ? RenderUtil : {});
      if (!splitLiveEvents) {
        container.innerHTML = assistantHTML(this.live.events, true);
        return;
      }

      const split = splitLiveEvents(this.live.events, this.renderedEvents);

      // Completed blocks go before the pending block, so order stays right and the pending block stays last
      const stalePending = container.querySelector('.live-pending');
      for (const b of split.completedBlocks) {
        const div = document.createElement('div');
        div.className = 'live-block';
        if (b.kind === 'text') {
          div.innerHTML = Markdown.render(b.text);
        } else if (b.kind === 'tool') {
          div.innerHTML = assistantHTML([b.useEvent, b.resultEvent], true, true);
        } else if (b.kind === 'approval') {
          div.innerHTML = assistantHTML([b.approvalEvent, b.resultEvent], true, true);
        } else if (b.kind === 'error' || b.kind === 'done') {
          div.innerHTML = assistantHTML([b.event], true, true);
        }
        container.insertBefore(div, stalePending);
      }
      this.renderedEvents = split.renderedIndex;

      // Update pending block
      let pendingEl = container.querySelector('.live-pending');
      if (!split.pending) {
        if (pendingEl) pendingEl.remove();
      } else {
        if (!pendingEl) {
          pendingEl = document.createElement('div');
          pendingEl.className = 'live-pending';
          container.appendChild(pendingEl);
        }
        if (split.pending.kind === 'text') {
          const now = performance.now();
          const elapsed = now - this.lastMdTime;
          const pendingText = split.pending.text;
          if (elapsed >= 120) {
            clearTimeout(this._pendingMdTimer);
            this._pendingMdTimer = null;
            this.lastMdTime = now;
            pendingEl.innerHTML = Markdown.render(pendingText);
          } else if (!this._pendingMdTimer) {
            this._pendingMdTimer = setTimeout(() => {
              this._pendingMdTimer = null;
              if (!this.live) return;
              this.lastMdTime = performance.now();
              const curPending = this.els.thread && this.els.thread.querySelector('.live-pending');
              if (curPending) {
                const sp = splitLiveEvents(this.live.events, this.renderedEvents);
                if (sp.pending && sp.pending.kind === 'text') {
                  curPending.innerHTML = Markdown.render(sp.pending.text);
                }
              }
            }, 120 - elapsed);
          }
        } else if (split.pending.kind === 'tool') {
          pendingEl.innerHTML = assistantHTML([split.pending.useEvent], true, true);
        } else if (split.pending.kind === 'approval') {
          pendingEl.innerHTML = assistantHTML([split.pending.approvalEvent], true, true);
        }
      }

      // One spinner for the whole live reply, always last. While the agent only waits on background tasks it
      // started, it says so, and the composer stays usable: a message goes to that same agent.
      let spin = container.querySelector(':scope > .live-working');
      if (!spin) {
        spin = document.createElement('div');
        spin.className = 'status live-working';
        spin.innerHTML = '<span class="spin" aria-hidden="true"></span>';
      }
      const waitHtml = this.live.waiting ? backgroundWaitHTML(this.live.tasks) : '';
      if (spin.dataset.wait !== waitHtml) {
        spin.dataset.wait = waitHtml;
        spin.classList.toggle('waiting', !!waitHtml);
        spin.innerHTML = '<span class="spin" aria-hidden="true"></span>' + waitHtml;
      }
      container.appendChild(spin);
      updateSubagentsBadge(this);
      if (state.subagentsViewer && state.subagentsViewer.chatId === this.chat.id) {
        state.subagentsViewer.refresh();
      }
    },

    scheduleRender() {
      if (this._renderQueued) return;
      this._renderQueued = true;
      requestAnimationFrame(() => {
        this._renderQueued = false;
        this.renderLive();
        this.scrollToEnd(false);
      });
    },

    scrollToEnd(force) {
      const box = this.els.msgs;
      if (!box) return;
      if (force || this.stick) {
        box.scrollTop = box.scrollHeight;
        if (force) this.stick = true;
      }
      if (this.els.jump) this.els.jump.hidden = this.stick;
    },

    setRunning(on) {
      if (this.els.send) {
        this.els.send.classList.toggle('stop', on);
        this.els.send.setAttribute('aria-label', on ? 'Stop' : 'Send');
        this.els.send.innerHTML = icon(on ? 'stop' : 'up');
      }
      const shell = $('.shell');
      if (shell) shell.dataset.running = on ? 'true' : 'false';
      if (this.els.msgs) this.els.msgs.setAttribute('aria-busy', on ? 'true' : 'false');
      if (this.onRunningChange) this.onRunningChange(on);
    },

    finishLiveInPlace() {
      clearTimeout(this._pendingMdTimer);
      this._pendingMdTimer = null;
      const wasLive = !!this.live;
      this.live = null;
      this.setRunning(false);
      if (this === cur) updateHeader();
      const slot = this.els.thread && this.els.thread.querySelector('.live-slot');
      const msgs = (this.chat && this.chat.messages) || [];
      const last = msgs[msgs.length - 1];
      if (wasLive && slot && last && last.role === 'assistant') {
        const prevTop = this.els.msgs ? this.els.msgs.scrollTop : 0;
        const temp = document.createElement('div');
        temp.innerHTML = msgHTML(last) + '<div class="live-slot"></div>';
        while (temp.firstChild) {
          slot.parentNode.insertBefore(temp.firstChild, slot);
        }
        slot.remove();
        if (this.els.msgs && !this.stick) {
          this.els.msgs.scrollTop = prevTop;
        }
      } else {
        this.renderThread();
      }
      this.scrollToEnd(false);
      updateSubagentsBadge(this);
      if (state.subagentsViewer && state.subagentsViewer.chatId === this.chat.id) {
        state.subagentsViewer.refresh();
      }
      maybeReloadForSwUpdate();
    },

    setReconnecting(on) {
      const chip = $('#reconnect-chip');
      if (chip) chip.hidden = !on;
    },

    async attach() {
      if (this.ctrl) this.ctrl.abort();
      const gen = ++this.gen, ctrl = new AbortController();
      this.ctrl = ctrl;
      this.live = { events: [] };
      this.renderedEvents = 0;
      this.lastMdTime = 0;
      this._recoverDelay = 3000;
      this.setReconnecting(false);
      this.setRunning(true);
      this.renderLive();
      this.scrollToEnd(true);
      try {
        const r = await api(`/chats/${this.chat.id}/stream?start=0`, { signal: ctrl.signal });
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            let ev;
            try { ev = JSON.parse(line); }
            catch (parseErr) {
              console.warn('Bad NDJSON line', parseErr);
              continue;
            }
            if (ev.type === 'ping') continue;
            if (ev.type === 'background') {
              const waiting = !!ev.waiting && Array.isArray(ev.tasks) && ev.tasks.length > 0;
              this.live.tasks = ev.tasks || [];
              if (waiting !== !!this.live.waiting) {
                this.live.waiting = waiting;
                this.setRunning(!waiting);
              }
            }
            this.live.events.push(ev);
            this.scheduleRender();
          }
        }
      } catch (e) {
        if (gen !== this.gen || e.name === 'AbortError') return;
        if (e instanceof AuthError) return handleErr(e);
        setTimeout(() => { if (gen === this.gen) this.recover(); }, 1500);
        return;
      }
      if (gen !== this.gen) return;
      let fresh = null;
      try {
        fresh = await getJSON('/chats/' + this.chat.id);
      } catch {}
      if (gen !== this.gen) return;  // a recover(), Stop or follow-up message took over meanwhile
      if (fresh) this.chat = fresh;
      this.finishLiveInPlace();
      if (this.els.sr) this.els.sr.textContent = 'Reply finished';
      refreshList();
    },

    async recover() {
      const gen = this.gen;
      try {
        const fresh = await getJSON('/chats/' + this.chat.id);
        if (gen !== this.gen) return;  // the reply already finished or reattached meanwhile
        this._recoverDelay = 3000;
        this.setReconnecting(false);
        this.chat = fresh;
        if (fresh.running) {
          this.attach();
        } else {
          this.gen++;
          if (this.ctrl) { this.ctrl.abort(); this.ctrl = null; }
          if (this.live) this.finishLiveInPlace();
          else this.renderThread();
        }
      } catch (e) {
        if (gen !== this.gen) return;
        if (e instanceof AuthError) {
          this.setReconnecting(false);
          handleErr(e);
        } else {
          this.setReconnecting(true);
          const delay = this._recoverDelay || 3000;
          this._recoverDelay = Math.min(30000, delay * 2);
          setTimeout(() => this.recover(), delay);
        }
      }
    },

    async stop() {
      try {
        await api(`/chats/${this.chat.id}/stop`, { method: 'POST' });
      } catch (e) {
        toast(e.message);
      }
      // Safety net: if the stream never closes (a dropped connection the browser did not notice), ask the
      // server directly and end the reply here once it says the chat is no longer running.
      const gen = this.gen;
      setTimeout(async () => {
        if (gen !== this.gen || !this.live) return;
        try {
          const fresh = await getJSON('/chats/' + this.chat.id);
          if (gen !== this.gen || !this.live || fresh.running) return;
          this.gen++;
          if (this.ctrl) { this.ctrl.abort(); this.ctrl = null; }
          this.chat = fresh;
          this.finishLiveInPlace();
          refreshList();
        } catch {}
      }, 10000);
    },

    destroy() {
      if (this.ctrl) {
        this.ctrl.abort();
        this.ctrl = null;
      }
      if (this._idleChunkId) {
        if (typeof cancelIdleCallback !== 'undefined') cancelIdleCallback(this._idleChunkId);
        else clearTimeout(this._idleChunkId);
        this._idleChunkId = null;
      }
    }
  };

  if (els.msgs) {
    els.msgs.addEventListener('scroll', () => {
      view.stick = els.msgs.scrollHeight - els.msgs.scrollTop - els.msgs.clientHeight < 80;
      if (els.jump) els.jump.hidden = view.stick;
    }, { passive: true });
  }
  if (els.jump) {
    els.jump.onclick = () => view.scrollToEnd(true);
  }

  return view;
}

let openChatGen = 0;

/* Stale-while-revalidate for chats: a chat opened earlier in this session shows at once from memory, then the
   fresh copy is fetched in the background and swapped in only if something changed. The same check runs when the
   window regains focus or the network comes back. */
const CHAT_CACHE_MAX = 20;
function rememberChat(chat) {
  if (!chat || !chat.id) return;
  state.chatCache.delete(chat.id);
  state.chatCache.set(chat.id, chat);
  while (state.chatCache.size > CHAT_CACHE_MAX) state.chatCache.delete(state.chatCache.keys().next().value);
}
function chatChanged(a, b) {
  return a.updated !== b.updated
    || (a.messages || []).length !== (b.messages || []).length
    || !!a.running !== !!b.running
    || a.title !== b.title || a.model !== b.model || a.folder !== b.folder || !!a.pinned !== !!b.pinned;
}
function loadQuickCommands(project) {
  if (state.quick[project] !== undefined) return;
  state.quick[project] = [];
  getJSON('/projects/' + encodeURIComponent(project) + '/commands')
    .then((cmds) => { state.quick[project] = cmds; })
    .catch(() => { delete state.quick[project]; });
}
function mountChat(chat, approvalReq, attachIfRunning = true) {
  buildPane(chat);
  cur = createChatView(chat, { msgs: $('#msgs'), thread: $('#thread'), jump: $('#jump'), send: $('#send'), sr: $('#sr') });
  cur.pending = [];       // attachments waiting to be sent
  cur.uploading = 0;
  state.openTools = new Set();
  state.expandedApprovals = new Set();
  cur.renderThread();
  if (approvalReq) {
    scrollToApproval(approvalReq);
  } else {
    cur.scrollToEnd(true);
    requestAnimationFrame(() => {
      if (cur) cur.scrollToEnd(true);
    });
  }
  renderList();
  if (attachIfRunning && chat.running) cur.attach();
}
async function revalidateChat(view = cur) {
  if (!view || view.live || view.sending) return;
  let fresh;
  try { fresh = await getJSON('/chats/' + view.chat.id); }
  catch (e) { if (e instanceof AuthError) handleErr(e); return; }
  if (view !== cur || view.live || view.sending) return;
  rememberChat(fresh);
  if (chatChanged(view.chat, fresh)) {
    const atEnd = view.stick;
    const prevTop = view.els.msgs ? view.els.msgs.scrollTop : 0;
    view.chat = fresh;
    updateHeader();
    view.renderThread();
    if (atEnd) view.scrollToEnd(true);
    else if (view.els.msgs) view.els.msgs.scrollTop = prevTop;
  }
  if (fresh.running) view.attach();
}
let lastRevalidate = 0;
function revalidateVisible() {
  const now = Date.now();
  if (now - lastRevalidate < 1500) return;   // focus and visibilitychange often fire together
  lastRevalidate = now;
  refreshList();
  if (!cur) return;
  if (cur.live || (cur.chat && cur.chat.running)) cur.recover();
  else revalidateChat();
}

async function openChat(id, approvalReq) {
  if (cur && cur.chat.id === id && $('#thread')) {
    if (approvalReq) scrollToApproval(approvalReq);
    return;
  }
  const gen = ++openChatGen;
  teardownChat();
  const cached = state.chatCache.get(id);
  if (cached) {
    state.loadingChatId = null;
    try {
      mountChat(cached, approvalReq, false);
    } catch (e) {
      teardownChat();
      showEmptyPane();
      renderList();
      return handleErr(e);
    }
    loadQuickCommands(cached.project);
    return revalidateChat(cur);
  }
  state.loadingChatId = id;
  showLoadingPane(id);
  renderList();
  let chat;
  try { chat = await getJSON('/chats/' + id); }
  catch (e) {
    if (gen !== openChatGen) return;
    state.loadingChatId = null;
    location.hash = '#/';
    return handleErr(e);
  }
  if (gen !== openChatGen) return;
  state.loadingChatId = null;
  if (location.hash.split('?')[0] !== '#/c/' + id) return;                        // the user moved on while we loaded
  rememberChat(chat);
  loadQuickCommands(chat.project);
  try {
    mountChat(chat, approvalReq);
  } catch (e) {
    teardownChat();
    showEmptyPane();
    renderList();
    return handleErr(e);
  }
}

function scrollToApproval(reqId) {
  requestAnimationFrame(() => {
    const card = document.querySelector(`.approval[data-req-id="${CSS.escape(reqId)}"]`);
    if (card) {
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      card.classList.add('highlight');
      setTimeout(() => card.classList.remove('highlight'), 2000);
    }
  });
}

function buildPane(chat) {
  $('#pane').innerHTML = paneHTML(chat);
  updateHeader(chat);
  const isDisabled = ((state.info && state.info.disabled_agents) || []).includes(chat.provider);

  function updateSendBtn() {
    const btn = $('#send');
    if (!btn || !cur) return;
    if (cur.uploading && cur.uploading > 0) btn.disabled = true;
    else btn.disabled = false;
  }

  function renderAttachments() {
    const container = $('#attachments');
    if (!container || !cur) return;
    if (!cur.pending || !cur.pending.length) {
      container.innerHTML = '';
      container.hidden = true;
      return;
    }
    container.hidden = false;
    container.innerHTML = cur.pending.map((item, idx) => {
      const thumb = item.url
        ? `<img class="att-thumb" src="${item.url}" alt="">`
        : `<span class="att-icon">${icon('file')}</span>`;
      const spin = item.loading ? `<span class="att-spin" aria-label="Uploading"></span>` : '';
      return `
        <div class="att-chip ${item.loading ? 'loading' : ''}">
          ${thumb}
          <span class="att-name" title="${esc(item.label)}">${esc(item.label)}</span>
          ${spin}
          <button class="att-rm icon-btn" type="button" data-idx="${idx}" aria-label="Remove ${esc(item.label)}">
            ${icon('x')}
          </button>
        </div>`;
    }).join('');

    $$('.att-rm', container).forEach((b) => {
      b.onclick = () => {
        const idx = parseInt(b.dataset.idx, 10);
        const item = cur.pending[idx];
        if (item && item.url) URL.revokeObjectURL(item.url);
        if (item && item.name && cur && cur.chat) {
          api('/chats/' + cur.chat.id + '/uploads/' + encodeURIComponent(item.name), { method: 'DELETE' }).catch(() => {});
        }
        cur.pending.splice(idx, 1);
        renderAttachments();
        updateSendBtn();
      };
    });
  }

  const MIME_EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'text/markdown': 'md',
    'text/csv': 'csv',
    'application/json': 'json',
    'text/html': 'html',
    'text/css': 'css',
    'text/javascript': 'js',
    'application/javascript': 'js',
    'text/xml': 'xml',
    'application/xml': 'xml',
    'text/yaml': 'yaml',
    'application/x-yaml': 'yaml',
  };

  function normalizeAttachmentFile(file, idx) {
    const rawName = (file && file.name) ? String(file.name) : '';
    if (rawName && rawName.toLowerCase() !== 'blob' && /\.[A-Za-z0-9]{1,10}$/.test(rawName)) {
      return file;
    }
    const mime = (file && file.type ? String(file.type) : '').split(';')[0].trim().toLowerCase();
    const ext = MIME_EXT[mime] || '';
    if (ext && typeof File === 'function') {
      const nextName = `pasted-${Date.now()}${idx ? '-' + idx : ''}.${ext}`;
      return new File([file], nextName, { type: file.type });
    }
    return file;
  }

  async function attachFiles(rawFiles) {
    if (!rawFiles || !rawFiles.length || !cur || !cur.chat) return;
    const files = Array.from(rawFiles);
    cur.pending = cur.pending || [];
    if ((cur.pending.length + files.length) > 10) {
      return toast('Maximum 10 attachments per message');
    }
    for (let i = 0; i < files.length; i++) {
      const file = normalizeAttachmentFile(files[i], i);
      const isImg = !!(file.type && file.type.startsWith('image/'));
      const item = {
        name: '',
        label: file.name || 'attachment',
        url: isImg && typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : null,
        loading: true,
      };
      cur.pending.push(item);
      renderAttachments();
      cur.uploading = (cur.uploading || 0) + 1;
      updateSendBtn();
      try {
        const res = await uploadFile(cur.chat.id, file);
        item.name = res.name;
        item.loading = false;
      } catch (e) {
        if (item.url && typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(item.url);
        cur.pending = cur.pending.filter((x) => x !== item);
        handleErr(e);
      } finally {
        cur.uploading = Math.max(0, (cur.uploading || 1) - 1);
        updateSendBtn();
        renderAttachments();
      }
    }
  }

  const fileInput = $('#file-input');
  if ($('#btn-clip') && fileInput) {
    $('#btn-clip').onclick = () => fileInput.click();
  }
  if (fileInput) {
    fileInput.onchange = async () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = '';
      await attachFiles(files);
    };
  }

  const input = $('#input');
  if ($('#btn-model')) $('#btn-model').onclick = openModelPicker;
  if ($('#btn-subagents')) $('#btn-subagents').onclick = () => openSubagentsMap();
  if ($('#btn-term')) $('#btn-term').onclick = () => openTerminals(chat.project);
  $('#btn-more').onclick = (e) => {
    if ($('#menu')) return closeMenu();
    const items = [
      { icon: 'folder', label: 'Move to', submenu: () => moveToSubmenuConfig(cur.chat) },
      { icon: 'edit', label: 'Rename', run: () => renameChat() },
      { icon: 'pin', label: cur.chat.pinned ? 'Unpin' : 'Pin', run: () => togglePin() },
      { icon: 'download', label: 'Export as Markdown', run: exportChat },
      { icon: 'diff', label: 'Changes', run: openChanges },
    ];
    if (state.info && state.info.file_viewer) {
      items.push({ icon: 'folder', label: 'Files', run: openFiles });
    }
    items.push({ icon: 'search', label: 'Command menu…', shortcut: 'Mod+K', run: () => openCommandMenu() });
    items.push({ icon: 'network', label: 'Subagents map', shortcut: 'Mod+Shift+M', run: () => openSubagentsMap() });
    if (!state.info || state.info.terminals !== false) {
      items.push({ icon: 'term', label: 'Terminal', shortcut: 'Mod+Shift+T', run: () => openTerminals(chat.project) });
    }
    if (chat.provider === 'claude' && chat.session_id) {
      items.push({ icon: 'term', label: 'Continue on the computer', run: openContinueDeskCmd });
    }
    const qCmds = state.quick[chat.project] || [];
    if (qCmds.length) {
      items.push({ icon: 'term', label: 'Quick commands', run: openQuickCommands });
    }
    items.push(
      { icon: 'gauge', label: 'Usage limits', run: openLimits },
      { icon: 'trash', label: 'Delete chat', danger: true, run: deleteChat },
    );
    openMenu(e.currentTarget, items);
  };

  const field = $('.field');
  if (input) {
    input.value = state.drafts[chat.id] || '';
    if (field) field.addEventListener('click', (e) => { if (e.target === e.currentTarget) input.focus(); });
    input.addEventListener('input', autosize);
    input.addEventListener('focus', () => {
      setTimeout(() => { if (cur) cur.scrollToEnd(false); }, 120);
      setTimeout(() => { if (cur) cur.scrollToEnd(false); }, 350);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const send = isEnterToSend() ? !e.shiftKey : (e.ctrlKey || e.metaKey);
      if (send) { e.preventDefault(); if (cur && (!cur.live || cur.live.waiting)) sendMessage(cur); }
    });
    input.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const pastedFiles = [];
      if (cd.items) {
        for (const item of Array.from(cd.items)) {
          if (item && item.kind === 'file') {
            const f = item.getAsFile && item.getAsFile();
            if (f) pastedFiles.push(f);
          }
        }
      }
      if (!pastedFiles.length && cd.files && cd.files.length) {
        pastedFiles.push(...Array.from(cd.files));
      }
      if (!pastedFiles.length) return;
      const plain = (typeof cd.getData === 'function' && cd.getData('text/plain')) || '';
      if (plain.trim().length === 0 || pastedFiles.some((f) => f.name && f.name === plain.trim())) {
        e.preventDefault();
      }
      attachFiles(pastedFiles);
    });
    autosize();
  }
  const composerEl = $('#composer');
  if (composerEl) {
    if (composerEl.addEventListener) {
      composerEl.addEventListener('dragover', (e) => {
        const dt = e.dataTransfer;
        if (dt && Array.from(dt.types || []).includes('Files')) {
          e.preventDefault();
          if (field && field.classList) field.classList.add('is-drag-over');
        }
      });
      composerEl.addEventListener('dragleave', (e) => {
        if (!composerEl.contains || !composerEl.contains(e.relatedTarget)) {
          if (field && field.classList) field.classList.remove('is-drag-over');
        }
      });
      composerEl.addEventListener('drop', (e) => {
        if (field && field.classList) field.classList.remove('is-drag-over');
        const dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length) {
          e.preventDefault();
          attachFiles(Array.from(dt.files));
        }
      });
    }
    composerEl.onsubmit = (e) => {
      e.preventDefault();
      if (isDisabled) return;
      if (cur && cur.live && !cur.live.waiting) cur.stop();
      else sendMessage(cur);
    };
  }
  autosize();
}

/* The chat pane markup, shared by the loaded chat and its loading state, so nothing moves when the chat arrives.
   While loading, every control is present but disabled and the composer is hidden from screen readers. */
function paneHTML(chat, loading = false) {
  const dis = loading ? ' disabled' : '';
  const disabledAgents = (state.info && state.info.disabled_agents) || [];
  const isDisabled = !loading && disabledAgents.includes(chat.provider);
  const enterToSend = isEnterToSend();
  const hintText = composerHintText(enterToSend);
  const composerHtml = isDisabled
    ? `<div class="composer-in"><p class="disabled-msg">${esc(providerLabel(chat.provider))} is turned off in config.json</p></div>`
    : `<div class="composer-in">
      <div id="attachments" class="attachments-row" hidden></div>
      <div class="meta-row"><button class="chip" id="btn-model" type="button" aria-label="Change model"${dis}><span id="model-label"></span>${icon('chev')}</button></div>
      <div class="row">
        <input type="file" id="file-input" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.heic,.pdf,.txt,.md,.csv,.json,.log,.yaml,.yml,.xml,.html,.css,.js,.ts,.py" hidden${dis}>
        <button class="icon-btn clip-btn" id="btn-clip" type="button" aria-label="Attach files"${dis}>${icon('clip')}</button>
        <div class="field"><label class="sr" for="input">Message</label>
          <textarea id="input" rows="1" placeholder="Message" enterkeyhint="${enterToSend ? 'send' : 'enter'}"${dis}></textarea></div>
        <button class="send" id="send" type="submit" aria-label="Send"${dis}>${icon('up')}</button>
      </div>
      <div class="composer-hint" id="composer-hint">${hintText}</div>
    </div>`;

  return `
    <header class="bar">
      <button class="icon-btn side-expand" id="btn-side-expand" type="button" aria-label="Expand sidebar" title="Expand sidebar (${esc(fmtKey('Mod+B'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+B' : 'Control+B'}">${icon('sidebar')}</button>
      <a class="icon-btn back" href="#/" aria-label="Back to chats">${icon('back')}</a>
      <div class="titles"><h2 id="title"></h2><span class="sub" id="sub"></span><span class="reconnect-chip" id="reconnect-chip" hidden>Reconnecting…</span></div>
      <button class="icon-btn subagents-btn" id="btn-subagents" type="button" aria-label="Subagents map" title="Subagents map (${esc(fmtKey('Mod+Shift+M'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+Shift+M' : 'Control+Shift+M'}"${dis}>${icon('network')}<span class="nav-badge" id="subagents-badge" hidden></span></button>
      <button class="icon-btn" id="btn-term" type="button" aria-label="Terminals" title="Terminals (${esc(fmtKey('Mod+Shift+T'))})" aria-keyshortcuts="${IS_MAC ? 'Meta+Shift+T' : 'Control+Shift+T'}"${state.info && state.info.terminals === false ? ' hidden' : ''}${dis}>${icon('term')}</button>
      <button class="icon-btn" id="btn-more" type="button" aria-label="More actions" aria-haspopup="menu" aria-expanded="false"${dis}>${icon('more')}</button>
    </header>
    <div class="msgs-wrap">
      <div class="msgs" id="msgs" role="log" aria-label="Conversation"${loading ? ' aria-busy="true"' : ''}>
        <div class="thread" id="thread"></div>
      </div>
      <button class="icon-btn jump" id="jump" type="button" aria-label="Scroll to latest message" hidden>${icon('down')}</button>
    </div>
    <div class="sr" id="sr" role="status"></div>
    <form class="composer${loading ? ' is-skeleton' : ''}" id="composer" autocomplete="off"${loading ? ' aria-hidden="true" inert' : ''}>${composerHtml}</form>`;
}

/* Gray message shapes in the real thread layout: a user bubble, then an assistant reply of a few lines. */
function threadSkeletonHTML() {
  const line = (w) => `<span class="skel-block skel-line" style="width:${w}"></span>`;
  const pair = (bubbleW, lines) => `
    <div class="msg user"><div class="bubble skel-bubble" style="width:${bubbleW}"></div></div>
    <div class="msg assistant"><div class="prose">${lines.map(line).join('')}</div></div>`;
  return `<div class="thread-skeleton is-skeleton" aria-hidden="true">${pair('42%', ['92%', '78%', '85%', '40%'])}${pair('28%', ['88%', '64%'])}</div>`;
}

function updateHeader(chat) {
  const c = chat || (cur && cur.chat);
  if (!c || !$('#title')) return;
  $('#title').textContent = c.title;
  const sub = $('#sub');
  sub.textContent = `${providerLabel(c.provider)} · ${c.project}${c.folder ? ` / ${c.folder}` : ''} · ${MODE_TEXT[c.mode] || c.mode}`;
  sub.title = c.project_path || (state.info && state.info.project_paths && state.info.project_paths[c.project]) || '';
  const ml = $('#model-label');
  if (ml) ml.textContent = modelLabel(c.provider, c.model || '');
}

function autosize() { const t = $('#input'); if (!t) return; const maxH = Math.floor((window.visualViewport?.height || window.innerHeight) * 0.38); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, maxH) + 'px'; }

function openContinueDeskCmd() {
  if (!cur || !cur.chat) return;
  const chat = cur.chat;
  const os = (state.info && state.info.server_os) || 'windows';
  const projPath = chat.project_path || chat.project;
  let cmd = '';
  if (os === 'windows') {
    cmd = `cd /d "${projPath}" && claude --resume ${chat.session_id}`;
  } else {
    const escaped = projPath.replace(/'/g, "'\\''");
    cmd = `cd '${escaped}' && claude --resume ${chat.session_id}`;
  }
  const dlg = openSheet(`
    <h2>Continue on the computer</h2>
    <p class="lede">Run this in a terminal on the computer. Close the chat here first so both don't write at once.</p>
    <div class="code-box">
      <pre><code>${esc(cmd)}</code></pre>
      <button class="btn secondary" id="btn-copy-desk" type="button">Copy</button>
    </div>
    <div class="actions"><button class="btn secondary" type="button" data-close>Close</button></div>
  `, 'Continue on the computer');
  $('[data-close]', dlg).onclick = () => dlg.close();
  $('#btn-copy-desk', dlg).onclick = () => copyText(cmd, $('#btn-copy-desk', dlg));
}

async function renameChat(target) {
  const chat = target || (cur && cur.chat);
  if (!chat) return;
  const dlg = openSheet(`<form id="f-rename"><h2>Rename chat</h2>
    <label for="r-title">Chat name</label>
    <input id="r-title" type="text" maxlength="80" value="${esc(chat.title)}" required autofocus autocomplete="off">
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="r-go">Save</button></div></form>`, 'Rename chat');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const input = $('#r-title', dlg);
  if (input) {
    requestAnimationFrame(() => {
      input.focus();
      input.select();
      input.scrollIntoView({ block: 'center' });
    });
    input.addEventListener('focus', () => {
      setTimeout(() => input.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
    });
  }
  $('#f-rename', dlg).onsubmit = (e) => {
    e.preventDefault();
    const val = $('#r-title', dlg).value.trim();
    if (!val) return;
    dlg.close();
    if (val === chat.title) return;
    // Optimistic: the new name shows at once and goes back to the old one if the computer rejects it.
    const prev = chat.title;
    optimisticChatUpdate(chat.id, { title: val }, { title: prev }, (r) => ({ title: r.title }), 'Couldn’t rename the chat');
  };
}

/* Small chat edits (rename, pin, move) change the screen first and send the request after. If the request fails,
   the old values come back and a toast says what happened. While a request is out, the list poll does not
   overwrite the new values with the old ones from the server. */
function applyChatFields(chatId, fields) {
  const item = state.chats.find((c) => c.id === chatId);
  if (item) Object.assign(item, fields);
  if (cur && cur.chat.id === chatId) {
    Object.assign(cur.chat, fields);
    updateHeader();
  }
  renderList();
}
async function optimisticChatUpdate(chatId, next, prev, fromServer, failMsg) {
  applyChatFields(chatId, next);
  state.pendingMutations = (state.pendingMutations || 0) + 1;
  try {
    const r = await getJSON('/chats/' + encodeURIComponent(chatId), { method: 'PATCH', body: JSON.stringify(next) });
    state.pendingMutations--;
    applyChatFields(chatId, fromServer(r));
    refreshList();
    return r;
  } catch (err) {
    state.pendingMutations--;
    applyChatFields(chatId, prev);
    if (err instanceof AuthError) handleErr(err);
    else toast(`${failMsg}: ${err.message}`);
    return null;
  }
}

async function togglePin(target) {
  const chat = target || (cur && cur.chat);
  if (!chat) return;
  const next = !chat.pinned;
  const r = await optimisticChatUpdate(chat.id, { pinned: next }, { pinned: !next }, (res) => ({ pinned: !!res.pinned }), next ? 'Couldn’t pin the chat' : 'Couldn’t unpin the chat');
  if (r) toast(r.pinned ? 'Pinned' : 'Unpinned');
}

async function moveChatFolderApi(chatId, folder) {
  const item = state.chats.find((c) => c.id === chatId) || (cur && cur.chat.id === chatId ? cur.chat : null);
  const prevFolder = item ? (item.folder || '') : '';
  if (item && prevFolder === (folder || '')) return;
  const r = await optimisticChatUpdate(chatId, { folder }, { folder: prevFolder }, (res) => ({ folder: res.folder || '' }), 'Couldn’t move the chat');
  if (r) toast(r.folder ? `Moved to ${r.folder}` : 'Moved to project root');
}

async function openCreateFolder(project, parentFolder = '', onCreated = null) {
  const loc = parentFolder ? `${project} / ${parentFolder}` : project;
  const title = parentFolder ? 'New subfolder' : 'New folder';
  const dlg = openSheet(`<form id="f-new-folder"><h2>${title}</h2>
    <p class="lede">In: ${esc(loc)}</p>
    <label for="cf-name">Folder name</label>
    <input id="cf-name" type="text" maxlength="200" placeholder="e.g. Bugfixes" required autofocus autocomplete="off">
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="cf-go">Create</button></div></form>`, title);
  $('[data-close]', dlg).onclick = () => dlg.close();
  const input = $('#cf-name', dlg);
  if (input) requestAnimationFrame(() => input.focus());
  const createKey = newIdemKey();
  $('#f-new-folder', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const name = $('#cf-name', dlg).value.trim();
    if (!name) return;
    const go = $('#cf-go', dlg);
    if (go.disabled) return;
    setBusy(go, true);
    try {
      const res = await postJSON(`/projects/${encodeURIComponent(project)}/folders`, { name, parent: parentFolder }, idemHeaders(createKey));
      state.folders[project] = res.folders || [];
      expandFolderAncestors(project, res.name);
      dlg.close();
      if (onCreated) {
        await onCreated(res.name);
      } else {
        toast(parentFolder ? 'Subfolder created' : 'Folder created');
        refreshList();
      }
    } catch (err) {
      setBusy(go, false);
      handleErr(err);
    }
  };
}

async function openRenameFolder(project, folderPath) {
  const slash = folderPath.lastIndexOf('/');
  const parent = slash >= 0 ? folderPath.slice(0, slash) : '';
  const leaf = slash >= 0 ? folderPath.slice(slash + 1) : folderPath;
  const dlg = openSheet(`<form id="f-ren-folder"><h2>Rename folder</h2>
    <p class="lede">In: ${esc(parent ? `${project} / ${parent}` : project)}</p>
    <label for="rf-name">Folder name</label>
    <input id="rf-name" type="text" maxlength="60" value="${esc(leaf)}" required autofocus autocomplete="off">
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn" type="submit" id="rf-go">Save</button></div></form>`, 'Rename folder');
  $('[data-close]', dlg).onclick = () => dlg.close();
  const input = $('#rf-name', dlg);
  if (input) requestAnimationFrame(() => { input.focus(); input.select(); });
  $('#f-ren-folder', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const nextLeaf = $('#rf-name', dlg).value.trim();
    if (!nextLeaf) return;
    if (nextLeaf.includes('/') || nextLeaf.includes('\\')) {
      return toast('Folder name cannot contain slashes');
    }
    const nextPath = parent ? `${parent}/${nextLeaf}` : nextLeaf;
    if (nextPath === folderPath) return dlg.close();
    const go = $('#rf-go', dlg);
    go.setAttribute('aria-busy', 'true');
    try {
      const res = await getJSON(`/projects/${encodeURIComponent(project)}/folders`, {
        method: 'PATCH',
        body: JSON.stringify({ old_name: folderPath, name: nextPath }),
      });
      const updatedCollapsed = new Set();
      for (const k of state.collapsedFolders) {
        try {
          const [kp, kf] = JSON.parse(k);
          if (kp === project && (kf === folderPath || kf.startsWith(folderPath + '/'))) {
            updatedCollapsed.add(folderKey(project, res.name + kf.slice(folderPath.length)));
          } else {
            updatedCollapsed.add(k);
          }
        } catch { updatedCollapsed.add(k); }
      }
      state.collapsedFolders = updatedCollapsed;
      saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
      if (cur && cur.chat.project === project && cur.chat.folder && (cur.chat.folder === folderPath || cur.chat.folder.startsWith(folderPath + '/'))) {
        cur.chat.folder = res.name + cur.chat.folder.slice(folderPath.length);
        updateHeader();
      }
      dlg.close();
      toast('Folder renamed');
      refreshList();
    } catch (err) {
      go.removeAttribute('aria-busy');
      handleErr(err);
    }
  };
}

async function deleteFolder(project, folderPath) {
  const slash = folderPath.lastIndexOf('/');
  const parent = slash >= 0 ? folderPath.slice(0, slash) : '';
  const leaf = slash >= 0 ? folderPath.slice(slash + 1) : folderPath;
  const ok = await confirmSheet({
    title: `Delete folder “${leaf}”?`,
    body: parent
      ? 'Subfolders are removed and their chats move to the parent folder.'
      : 'Subfolders are removed and their chats move to the project root.',
    confirm: 'Delete folder',
    danger: true,
  });
  if (!ok) return;
  try {
    await getJSON(`/projects/${encodeURIComponent(project)}/folders?name=${encodeURIComponent(folderPath)}`, { method: 'DELETE' });
    const nextCollapsed = new Set();
    for (const k of state.collapsedFolders) {
      try {
        const [kp, kf] = JSON.parse(k);
        if (!(kp === project && (kf === folderPath || kf.startsWith(folderPath + '/')))) {
          nextCollapsed.add(k);
        }
      } catch { nextCollapsed.add(k); }
    }
    state.collapsedFolders = nextCollapsed;
    saveCollapsedSet('ag_collapsed_folders', state.collapsedFolders);
    if (cur && cur.chat.project === project && cur.chat.folder && (cur.chat.folder === folderPath || cur.chat.folder.startsWith(folderPath + '/'))) {
      cur.chat.folder = parent;
      updateHeader();
    }
    toast('Folder deleted');
    refreshList();
  } catch (err) {
    handleErr(err);
  }
}

async function openQuickCommands() {
  if (!cur) return;
  const project = cur.chat.project;
  const cmds = state.quick[project] || [];
  if (!cmds.length) return;

  const btnHtml = cmds.map((c) =>
    `<button class="btn secondary quick-btn" type="button" data-idx="${c.index}">${esc(c.label)}</button>`
  ).join('');

  const dlg = openSheet(`<h2>Quick commands</h2>
    <p class="lede">Runs in ${esc(project)}. Output appears below.</p>
    <div class="quick-btns" id="qbtns">${btnHtml}</div>
    <div id="qres" hidden>
      <div class="quick-meta" id="qmeta"></div>
      <pre class="quick-out" id="qout"></pre>
      <div class="actions"><button class="btn secondary" type="button" id="qcopy">Copy output</button><button class="btn" type="button" data-close>Done</button></div>
    </div>
    <div class="actions" id="qactions"><button class="btn secondary" type="button" data-close>Close</button></div>`, 'Quick commands');

  const btns = dlg.querySelectorAll('.quick-btn');
  const resBox = $('#qres', dlg);
  const metaBox = $('#qmeta', dlg);
  const outBox = $('#qout', dlg);
  const copyBtn = $('#qcopy', dlg);
  const baseActions = $('#qactions', dlg);

  copyBtn.onclick = async () => {
    if (await copyText(outBox.textContent)) toast('Output copied');
  };

  $('#qbtns', dlg).onclick = async (e) => {
    const b = e.target.closest('.quick-btn');
    if (!b) return;
    const idx = b.dataset.idx;
    btns.forEach((btn) => btn.disabled = true);
    b.setAttribute('aria-busy', 'true');
    try {
      const res = await getJSON('/projects/' + encodeURIComponent(project) + '/commands/' + idx, { method: 'POST' });
      resBox.hidden = false;
      baseActions.hidden = true;
      if (res.timed_out) {
        metaBox.className = 'quick-meta err';
        metaBox.textContent = 'Timed out after ' + (res.duration_ms / 1000).toFixed(1) + 's';
      } else {
        metaBox.className = 'quick-meta';
        metaBox.textContent = 'Exit code ' + res.exit_code + ' · ' + (res.duration_ms / 1000).toFixed(1) + 's';
      }
      outBox.textContent = res.output || 'No output.';
    } catch (err) {
      handleErr(err);
    } finally {
      b.removeAttribute('aria-busy');
      btns.forEach((btn) => btn.disabled = false);
    }
  };
}

function formatPath(p) {
  if (!p || p.length <= 48) return p;
  const parts = p.split('/');
  if (parts.length >= 2) return '…/' + parts.slice(-2).join('/');
  return p.slice(0, 20) + '…' + p.slice(-25);
}

function renderDiffLines(raw) {
  if (!raw) return '';
  const lines = raw.split('\n');
  return lines.map(line => {
    let cls = 'ctx';
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')) {
      cls = 'meta';
    } else if (line.startsWith('+')) {
      cls = 'add';
    } else if (line.startsWith('-')) {
      cls = 'del';
    } else if (line.startsWith('@@')) {
      cls = 'hunk';
    }
    return `<div class="dl ${cls}">${esc(line)}</div>`;
  }).join('');
}

async function openChanges() {
  if (!cur || !cur.chat) return;
  const project = cur.chat.project;
  const dlg = openSheet('<h2>Changes</h2><p class="lede">Loading…</p>', 'Project changes');
  dlg.classList.add('wide');
  const body = $('.sheet-body', dlg);

  let currentFiles = [];

  async function loadChanges() {
    let data;
    try {
      data = await getJSON(`/projects/${encodeURIComponent(project)}/changes`);
    } catch (e) {
      return showSheetError(body, e, loadChanges);
    }
    if (!dlg.open) return;
    if (!data.is_repo) {
      body.innerHTML = `
        <h2>Changes</h2>
        <p class="lede">This folder is not a git repository</p>
        <div class="actions"><button class="btn secondary" type="button" id="btn-close">Close</button></div>`;
      $('#btn-close', body).onclick = () => dlg.close();
      return;
    }
    const files = data.files || [];
    currentFiles = files;
    if (!files.length) {
      const title = data.branch ? esc(data.branch) : 'Changes';
      body.innerHTML = `
        <h2>${title}</h2>
        <p class="lede">No changes since the last commit</p>
        <div class="actions"><button class="btn secondary" type="button" id="btn-close">Close</button></div>`;
      $('#btn-close', body).onclick = () => dlg.close();
      return;
    }

    const title = data.branch ? esc(data.branch) : 'Changes';
    const countText = `${files.length} changed file${files.length === 1 ? '' : 's'}`;
    const rowsHtml = files.map(f => `
      <button class="change-row" type="button" data-path="${esc(f.path)}" data-code="${esc(f.code)}">
        <span class="change-badge ${esc(f.code)}" aria-label="${esc(f.label)}">${esc(f.code)}</span>
        <span class="change-path">${esc(formatPath(f.path))}</span>
        ${f.orig_path ? `<span class="change-orig">(from ${esc(formatPath(f.orig_path))})</span>` : ''}
      </button>
    `).join('');

    body.innerHTML = `
      <h2>${title}</h2>
      <p class="lede">${countText}</p>
      <div class="changes-list">${rowsHtml}</div>
      <div class="actions"><button class="btn secondary" type="button" id="btn-close">Close</button></div>`;

    $('#btn-close', body).onclick = () => dlg.close();

    $$('.change-row', body).forEach(btn => {
      btn.onclick = () => showDiff(btn.dataset.path, btn.dataset.code);
    });
  }

  async function showDiff(filePath, fileCode) {
    if (!fileCode) {
      const f = currentFiles.find(x => x.path === filePath);
      if (f) fileCode = f.code;
    }
    body.innerHTML = `
      <div class="diff-top">
        <div class="diff-top-left">
          <button class="btn secondary" type="button" id="btn-diff-back">All changes</button>
          <span class="diff-file-path">${esc(formatPath(filePath))}</span>
        </div>
      </div>
      <p class="lede">Loading diff…</p>`;

    $('#btn-diff-back', body).onclick = () => loadChanges();

    let res;
    try {
      res = await getJSON(`/projects/${encodeURIComponent(project)}/changes/diff?path=${encodeURIComponent(filePath)}`);
    } catch (e) {
      return handleErr(e);
    }

    let diffContent = '';
    if (res.kind === 'binary') {
      diffContent = '<p class="diff-msg">Binary file, not shown</p>';
    } else if (res.kind === 'too_large') {
      diffContent = '<p class="diff-msg">Too large to show</p>';
    } else {
      const note = res.truncated ? '<p class="diff-note">Showing the first part only</p>' : '';
      diffContent = `${note}<div class="diff-lines">${renderDiffLines(res.diff)}</div>`;
    }

    const canRevert = res.kind !== 'untracked';
    const canView = Boolean(state.info && state.info.file_viewer && fileCode !== 'D');
    body.innerHTML = `
      <div class="diff-top">
        <div class="diff-top-left">
          <button class="btn secondary" type="button" id="btn-diff-back">All changes</button>
          <span class="diff-file-path">${esc(formatPath(filePath))}</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          ${canView ? '<button class="btn secondary" type="button" id="btn-diff-view">View file</button>' : ''}
          ${canRevert ? '<button class="btn danger" type="button" id="btn-revert">Revert this file</button>' : ''}
        </div>
      </div>
      <div class="diff-container">${diffContent}</div>
      <div class="actions"><button class="btn secondary" type="button" id="btn-close">Close</button></div>`;

    $('#btn-diff-back', body).onclick = () => loadChanges();
    $('#btn-close', body).onclick = () => dlg.close();

    const viewBtn = $('#btn-diff-view', body);
    if (viewBtn) {
      viewBtn.onclick = () => {
        dlg.close();
        openFileViewer(project, filePath);
      };
    }

    const revertBtn = $('#btn-revert', body);
    if (revertBtn) {
      revertBtn.onclick = async () => {
        const ok = await confirmSheet({
          title: 'Revert this file?',
          body: `Your uncommitted changes to ${filePath} will be lost. This can't be undone.`,
          confirm: 'Revert',
          danger: true,
        });
        if (!ok) return;
        try {
          await api(`/projects/${encodeURIComponent(project)}/changes/revert`, {
            method: 'POST',
            body: JSON.stringify({ path: filePath }),
          });
          toast('Reverted');
          await loadChanges();
        } catch (err) {
          handleErr(err);
        }
      };
    }
  }

  await loadChanges();
}

/* ===================== file browser & viewer ===================== */
/* Upload one file into a project folder. XHR (not fetch) so a slow phone connection shows real progress. */
function uploadToProject(project, dirPath, file, onProgress, opts = {}, retried = false) {
  const { overwrite = 'ask', onXhr } = opts;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    if (onXhr) onXhr(xhr);
    const url = `/api/projects/${encodeURIComponent(project)}/files/upload?path=${encodeURIComponent(dirPath)}&name=${encodeURIComponent(file.name)}&overwrite=${encodeURIComponent(overwrite)}`;
    xhr.open('PUT', url);
    xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    const unlock = sessionStorage.getItem('ag_unlock');
    if (unlock) xhr.setRequestHeader('X-Unlock', unlock);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onerror = () => reject(new Error('Upload failed: connection lost'));
    xhr.onabort = () => reject(new Error('Upload cancelled'));
    xhr.onload = async () => {
      if (xhr.status === 401) return reject(new AuthError());
      if (xhr.status === 423 && !retried) {
        try {
          await promptUnlock();
          resolve(await uploadToProject(project, dirPath, file, onProgress, opts, true));
        } catch (e) { reject(e); }
        return;
      }
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* not json */ }
      if (xhr.status === 409 && data && data.exists) {
        const err = new Error(data.detail || 'File already exists');
        err.exists = true;
        return reject(err);
      }
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error((data && data.detail) || xhr.statusText || 'Upload failed'));
      resolve(data || {});
    };
    xhr.send(file);
  });
}

/* Hand a downloaded blob to the user. iOS only allows navigator.share() during a fresh tap, and by the
   time a fetch finishes that tap has expired (NotAllowedError); <a download> on a blob URL also does nothing
   in a Home Screen app. So if the immediate share is refused, offer a sheet whose button shares in a new tap. */
async function deliverBlob(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  const canShareFile = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  if (canShareFile) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError') return offerShareSheet(file);
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function offerShareSheet(file) {
  const dlg = openSheet(`<h2>${esc(file.name)}</h2><p class="lede">Ready. Tap Save to keep it in Files or send it to another app.</p>
    <div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button>
    <button class="btn primary" type="button" data-share>${icon('download')} Save / Share</button></div>`, 'Save file');
  $('[data-share]', dlg).onclick = () => {
    // Called synchronously inside the tap so iOS treats it as user-initiated.
    navigator.share({ files: [file], title: file.name })
      .then(() => dlg.close())
      .catch((err) => { if (err.name !== 'AbortError') handleErr(err); });
  };
}

async function saveFile(project, path, name, btn) {
  let origHtml = '';
  if (btn) {
    origHtml = btn.innerHTML;   // icon-only buttons (the ⋯ menu) would lose their SVG with textContent
    btn.disabled = true;
    btn.textContent = 'Preparing…';
  }
  try {
    const res = await api(`/projects/${encodeURIComponent(project)}/files/content?path=${encodeURIComponent(path)}&download=1`);
    const blob = await res.blob();
    await deliverBlob(blob, name);
  } catch (e) {
    handleErr(e);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

async function openFileViewer(project, path) {
  let meta;
  try {
    meta = await getJSON(`/projects/${encodeURIComponent(project)}/files/meta?path=${encodeURIComponent(path)}`);
  } catch (e) {
    return handleErr(e);
  }

  try {
    const raw = LS.get('ag_recent_files');
    const existing = raw ? JSON.parse(raw) : [];
    const updated = FilesUtil.updateRecentFiles(existing, { project, path, time: Date.now() });
    LS.set('ag_recent_files', JSON.stringify(updated));
  } catch (_) {}

  if (meta.kind === 'image') {
    return openImageViewer(project, path, meta);
  }
  if (meta.kind === 'pdf') {
    return openPdfReader(project, path, meta);
  }
  if (['text', 'markdown', 'json', 'csv'].includes(meta.kind)) {
    return openTextViewer(project, path, meta);
  }
  return openFileMetadata(project, path, meta);
}

async function openImageViewer(project, path, meta) {
  if (meta.size > 50 * 1024 * 1024) {
    return openFileMetadata(project, path, meta);
  }

  const dlg = openViewer(meta.name);
  const body = $('.viewer-body', dlg);
  body.innerHTML = '<h2>' + esc(meta.name) + '</h2><p class="lede">Loading image…</p>';

  const abortCtrl = new AbortController();
  dlg.addEventListener('close', () => abortCtrl.abort());

  let objectUrl = null;
  function cleanup() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }
  dlg.addEventListener('close', cleanup);

  try {
    const res = await api(`/projects/${encodeURIComponent(project)}/files/content?path=${encodeURIComponent(path)}&download=0`, {
      signal: abortCtrl.signal,
    });
    const isSvg = meta.name.toLowerCase().endsWith('.svg');
    let blob;
    if (isSvg) {
      const text = await res.text();
      blob = new Blob([text], { type: 'image/svg+xml' });
    } else {
      blob = await res.blob();
    }
    objectUrl = URL.createObjectURL(blob);
  } catch (e) {
    if (abortCtrl.signal.aborted) return;
    dlg.close();
    return handleErr(e);
  }

  const folderPath = path.includes('/') ? path.substring(0, path.lastIndexOf('/')) : '';

  body.innerHTML = '';
  const topBar = document.createElement('div');
  topBar.className = 'viewer-top';

  const topLeft = document.createElement('div');
  topLeft.className = 'viewer-top-left';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn secondary icon-btn';
  backBtn.setAttribute('aria-label', 'Back to folder');
  backBtn.innerHTML = icon('back');
  backBtn.onclick = () => { dlg.close(); openFiles(folderPath); };
  topLeft.appendChild(backBtn);

  const titleEl = document.createElement('span');
  titleEl.className = 'viewer-title';
  titleEl.textContent = meta.name;
  topLeft.appendChild(titleEl);
  topBar.appendChild(topLeft);

  const controls = document.createElement('div');
  controls.className = 'viewer-controls';

  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.className = 'btn secondary viewer-toggle-btn';
  fitBtn.textContent = 'Fit';
  controls.appendChild(fitBtn);

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'btn secondary icon-btn';
  moreBtn.setAttribute('aria-label', 'File options');
  moreBtn.innerHTML = icon('more');
  moreBtn.onclick = (e) => {
    openMenu(e.currentTarget, [
      {
        icon: 'download',
        label: 'Download / Share',
        run: async () => {
          if (pdfDoc) {
            try {
              const bytes = await pdfDoc.getData();
              await deliverBlob(new Blob([bytes], { type: 'application/pdf' }), meta.name);
              return;
            } catch {}
          }
          return saveFile(project, path, meta.name, moreBtn);
        },
      },
      { icon: 'copy', label: 'Copy path', run: async () => { await copyText(path); toast('Path copied'); } },
    ]);
  };
  controls.appendChild(moreBtn);
  topBar.appendChild(controls);
  body.appendChild(topBar);

  const box = document.createElement('div');
  box.className = 'image-viewer-box';

  const img = document.createElement('img');
  img.className = 'image-viewer-img';
  img.alt = meta.name;
  img.src = objectUrl;

  img.onerror = () => {
    cleanup();
    dlg.close();
    openFileMetadata(project, path, meta);
    toast('Image format not previewable; use Download');
  };

  box.appendChild(img);
  body.appendChild(box);

  const gestures = window.Gestures || (typeof Gestures !== 'undefined' ? Gestures : null);
  let pinch = null;
  if (gestures && gestures.attachPinchPan) {
    pinch = gestures.attachPinchPan(box, img, {
      minScale: 0.5,
      maxScale: 5.0,
      onTransform: (st) => {
        img.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.scale})`;
        const isFit = Math.abs(st.scale - 1) < 0.05;
        fitBtn.textContent = isFit ? '2.5×' : 'Fit';
      },
    });

    fitBtn.onclick = () => {
      const curState = pinch.getState();
      const isFit = Math.abs(curState.scale - 1) < 0.05;
      if (isFit) {
        const rect = box.getBoundingClientRect();
        const nw = img.naturalWidth || rect.width;
        const nh = img.naturalHeight || rect.height;
        pinch.setState({ scale: 2.5, x: (rect.width - 2.5 * nw) / 2, y: (rect.height - 2.5 * nh) / 2 });
      } else {
        pinch.reset();
      }
    };
  }
}

let pdfjsModule = null;
// The ?v= suffix gives a fresh URL, so a copy cached by an older service worker
// (served with the wrong content type) can never be reused.
const PDFJS_V = '4.10.38-r4';
let pdfjsLoading = null;
function loadPdfjs() {
  if (pdfjsModule) return Promise.resolve(pdfjsModule);
  if (!pdfjsLoading) {
    pdfjsLoading = import(`/vendor/pdfjs/pdf.min.mjs?v=${PDFJS_V}`).then((m) => {
      m.GlobalWorkerOptions.workerSrc = `/vendor/pdfjs/pdf.worker.min.mjs?v=${PDFJS_V}`;
      pdfjsModule = m;
      return m;
    }).catch((e) => { pdfjsLoading = null; throw e; });
  }
  return pdfjsLoading;
}
const PDF_PREVIEW_MAX = 50 * 1024 * 1024;

async function openPdfReader(project, path, meta) {
  if (meta.size > PDF_PREVIEW_MAX) {
    return openFileMetadata(project, path, meta);
  }

  const folderPath = path.includes('/') ? path.substring(0, path.lastIndexOf('/')) : '';
  const dlg = openViewer(meta.name);
  dlg.classList.add('pdf-reader-dlg');
  const body = $('.viewer-body', dlg);
  body.classList.add('pdf-reader-body');

  const abortCtrl = new AbortController();
  dlg.addEventListener('close', () => abortCtrl.abort());

  let pdfDoc = null;
  let activeLoadingTask = null;
  let activeRenderTask = null;
  let savePosTimer = null;
  let savePositionFn = null;
  let onKeyDownFn = null;
  let onResizeFn = null;

  function cleanup() {
    abortCtrl.abort();
    clearTimeout(savePosTimer);
    if (savePositionFn) {
      try { savePositionFn(); } catch {}
    }
    if (onKeyDownFn) {
      window.removeEventListener('keydown', onKeyDownFn);
      onKeyDownFn = null;
    }
    if (onResizeFn) {
      window.removeEventListener('resize', onResizeFn);
      onResizeFn = null;
    }
    if (activeRenderTask) {
      try { activeRenderTask.cancel(); } catch {}
      activeRenderTask = null;
    }
    if (activeLoadingTask) {
      try { activeLoadingTask.destroy(); } catch {}
      activeLoadingTask = null;
    }
    if (pdfDoc) {
      try { pdfDoc.destroy(); } catch {}
      pdfDoc = null;
    }
    const canvases = dlg.querySelectorAll('canvas');
    canvases.forEach((c) => { c.width = 0; c.height = 0; });
  }
  dlg.addEventListener('close', cleanup);

  // Top Bar
  const topBar = document.createElement('div');
  topBar.className = 'viewer-top';

  const topLeft = document.createElement('div');
  topLeft.className = 'viewer-top-left';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn secondary icon-btn';
  backBtn.setAttribute('aria-label', 'Back to folder');
  backBtn.innerHTML = icon('back');
  backBtn.onclick = () => { dlg.close(); openFiles(folderPath); };
  topLeft.appendChild(backBtn);

  const titleEl = document.createElement('span');
  titleEl.className = 'viewer-title';
  titleEl.textContent = meta.name;
  topLeft.appendChild(titleEl);
  topBar.appendChild(topLeft);

  const controls = document.createElement('div');
  controls.className = 'viewer-controls';

  const pageIndicator = document.createElement('button');
  pageIndicator.type = 'button';
  pageIndicator.className = 'btn secondary pdf-page-indicator';
  pageIndicator.setAttribute('aria-label', 'Page number');
  pageIndicator.textContent = '…';
  controls.appendChild(pageIndicator);

  const searchBtn = document.createElement('button');
  searchBtn.type = 'button';
  searchBtn.className = 'btn secondary icon-btn';
  searchBtn.setAttribute('aria-label', 'Search in document');
  searchBtn.innerHTML = icon('search');
  controls.appendChild(searchBtn);

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'btn secondary icon-btn';
  moreBtn.setAttribute('aria-label', 'Document options');
  moreBtn.innerHTML = icon('more');
  controls.appendChild(moreBtn);
  topBar.appendChild(controls);
  body.appendChild(topBar);

  // Loading Progress Bar under top bar
  const progressTrack = document.createElement('div');
  progressTrack.className = 'pdf-progress-track';
  const progressBar = document.createElement('div');
  progressBar.className = 'pdf-progress-bar indeterminate';
  progressTrack.appendChild(progressBar);
  body.appendChild(progressTrack);

  // Scroll Container & Pages Container
  const scrollContainer = document.createElement('div');
  scrollContainer.className = 'pdf-scroll';
  const pagesContainer = document.createElement('div');
  pagesContainer.className = 'pdf-pages';
  scrollContainer.appendChild(pagesContainer);
  body.appendChild(scrollContainer);

  // Bottom Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'pdf-toolbar';

  const outlineBtn = document.createElement('button');
  outlineBtn.type = 'button';
  outlineBtn.className = 'btn secondary icon-btn';
  outlineBtn.setAttribute('aria-label', 'Outline');
  outlineBtn.innerHTML = icon('outline');
  toolbar.appendChild(outlineBtn);

  const thumbsBtn = document.createElement('button');
  thumbsBtn.type = 'button';
  thumbsBtn.className = 'btn secondary icon-btn';
  thumbsBtn.setAttribute('aria-label', 'Thumbnails');
  thumbsBtn.innerHTML = icon('grid');
  toolbar.appendChild(thumbsBtn);

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'btn secondary';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');
  toolbar.appendChild(zoomOutBtn);

  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.className = 'btn secondary';
  fitBtn.textContent = 'Fit';
  fitBtn.setAttribute('aria-label', 'Fit width');
  toolbar.appendChild(fitBtn);

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'btn secondary';
  zoomInBtn.textContent = '+';
  zoomInBtn.setAttribute('aria-label', 'Zoom in');
  toolbar.appendChild(zoomInBtn);

  const darkBtn = document.createElement('button');
  darkBtn.type = 'button';
  darkBtn.className = 'btn secondary icon-btn';
  darkBtn.setAttribute('aria-label', 'Dark pages');
  darkBtn.innerHTML = icon('moon');
  toolbar.appendChild(darkBtn);

  body.appendChild(toolbar);

  const zoomChip = document.createElement('div');
  zoomChip.className = 'pdf-zoom-chip';
  body.appendChild(zoomChip);
  let zoomChipTimer = null;
  function showZoomChip(z) {
    zoomChip.textContent = `${Math.round(z * 100)}%`;
    zoomChip.classList.add('visible');
    clearTimeout(zoomChipTimer);
    zoomChipTimer = setTimeout(() => zoomChip.classList.remove('visible'), 1000);
  }

  let fitMode = 'width';
  zoomOutBtn.onclick = () => applyZoom(currentZoom / 1.25);
  zoomInBtn.onclick = () => applyZoom(currentZoom * 1.25);
  fitBtn.onclick = () => {
    if (fitMode === 'width') {
      fitMode = 'page';
      fitBtn.textContent = 'Fit W';
      fitBtn.setAttribute('aria-label', 'Fit width');
      const dim = pageDimensions.get(currentPage) || pageDimensions.get(1);
      const availW = scrollContainer.clientWidth ? Math.max(100, scrollContainer.clientWidth - 24) : fitWidth;
      const availH = scrollContainer.clientHeight ? Math.max(100, scrollContainer.clientHeight - 24) : 600;
      if (dim) {
        const fitPageScale = Math.min(availW / dim.width, availH / dim.height);
        const fitWidthScale = fitWidth / dim.width;
        applyZoom(fitPageScale / fitWidthScale);
      } else {
        applyZoom(1.0);
      }
    } else {
      fitMode = 'width';
      fitBtn.textContent = 'Fit';
      fitBtn.setAttribute('aria-label', 'Fit page');
      applyZoom(1.0);
    }
  };

  let isDarkPages = false;
  try {
    isDarkPages = localStorage.getItem('ag_pdf_dark') === '1';
  } catch {}

  function applyDarkMode(enabled) {
    isDarkPages = enabled;
    dlg.classList.toggle('dark-pages', isDarkPages);
    darkBtn.classList.toggle('active', isDarkPages);
    try {
      localStorage.setItem('ag_pdf_dark', isDarkPages ? '1' : '0');
    } catch {}
  }

  darkBtn.onclick = () => applyDarkMode(!isDarkPages);
  applyDarkMode(isDarkPages);

  pageIndicator.setAttribute('aria-live', 'polite');
  pageIndicator.setAttribute('aria-atomic', 'true');

  moreBtn.onclick = (e) => {
    openMenu(e.currentTarget, [
      {
        icon: 'download',
        label: 'Download / Share',
        run: async () => {
          if (pdfDoc) {
            try {
              const bytes = await pdfDoc.getData();
              await deliverBlob(new Blob([bytes], { type: 'application/pdf' }), meta.name);
              return;
            } catch {}
          }
          return saveFile(project, path, meta.name, moreBtn);
        },
      },
      { icon: 'copy', label: 'Copy path', run: async () => { await copyText(path); toast('Path copied'); } },
      {
        icon: 'file',
        label: 'Document info',
        run: async () => {
          let info = {};
          if (pdfDoc) {
            try {
              const metaObj = await pdfDoc.getMetadata();
              info = metaObj?.info || {};
            } catch {}
          }
          const docHtml = `
            <h2>Document info</h2>
            <div class="file-card-meta" style="margin-top: 12px; display: grid; gap: 8px;">
              <div><strong>Title:</strong> ${esc(info.Title || meta.name)}</div>
              <div><strong>Author:</strong> ${esc(info.Author || '—')}</div>
              <div><strong>Pages:</strong> ${pdfDoc ? pdfDoc.numPages : 1}</div>
              <div><strong>PDF Version:</strong> ${esc(info.PDFFormatVersion || '1.4')}</div>
              <div><strong>File size:</strong> ${humanSize(meta.size)}</div>
            </div>
            <div class="actions" style="margin-top: 16px;">
              <button type="button" class="btn secondary btn-close-info">Close</button>
            </div>
          `;
          const infoDlg = openSheet(docHtml, 'Document info');
          $('.btn-close-info', infoDlg).onclick = () => infoDlg.close();
        },
      },
      {
        icon: 'moon',
        label: isDarkPages ? 'Light pages' : 'Dark pages',
        run: () => applyDarkMode(!isDarkPages),
      },
    ]);
  };

  // Search Bar under top bar
  const searchBar = document.createElement('div');
  searchBar.className = 'pdf-search-bar';
  searchBar.style.display = 'none';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search document';
  searchInput.setAttribute('autocomplete', 'off');
  searchInput.setAttribute('enterkeyhint', 'search');

  const searchCountEl = document.createElement('span');
  searchCountEl.className = 'pdf-search-count';

  const prevMatchBtn = document.createElement('button');
  prevMatchBtn.type = 'button';
  prevMatchBtn.className = 'btn secondary icon-btn';
  prevMatchBtn.setAttribute('aria-label', 'Previous match');
  prevMatchBtn.innerHTML = icon('up');

  const nextMatchBtn = document.createElement('button');
  nextMatchBtn.type = 'button';
  nextMatchBtn.className = 'btn secondary icon-btn';
  nextMatchBtn.setAttribute('aria-label', 'Next match');
  nextMatchBtn.innerHTML = icon('down');

  const closeSearchBtn = document.createElement('button');
  closeSearchBtn.type = 'button';
  closeSearchBtn.className = 'btn secondary icon-btn';
  closeSearchBtn.setAttribute('aria-label', 'Close search');
  closeSearchBtn.innerHTML = icon('x');

  searchBar.appendChild(searchInput);
  searchBar.appendChild(searchCountEl);
  searchBar.appendChild(prevMatchBtn);
  searchBar.appendChild(nextMatchBtn);
  searchBar.appendChild(closeSearchBtn);

  body.insertBefore(searchBar, progressTrack);

  // Password Prompt Sheet
  let pwdDlg = null;
  function handlePassword(callback, reason) {
    if (pwdDlg) {
      const errEl = $('.pdf-password-error', pwdDlg);
      if (errEl) errEl.style.display = 'block';
      const input = $('.pdf-password-input', pwdDlg);
      if (input) {
        input.value = '';
        input.focus();
      }
      return;
    }
    const html = `
      <h2>Password protected</h2>
      <p class="lede">This document requires a password to open.</p>
      <div class="pdf-password-error" style="display: ${reason === 2 ? 'block' : 'none'};">Wrong password</div>
      <form class="pdf-password-form" onsubmit="return false;">
        <input type="password" class="pdf-password-input" autocomplete="off" placeholder="Password" style="width: 100%; margin-bottom: 12px; font-size: 16px;" />
        <div class="actions">
          <button type="button" class="btn secondary btn-cancel">Cancel</button>
          <button type="submit" class="btn primary btn-unlock">Unlock</button>
        </div>
      </form>
    `;
    pwdDlg = openSheet(html, 'Password protected');
    const input = $('.pdf-password-input', pwdDlg);
    const cancelBtn = $('.btn-cancel', pwdDlg);
    const form = $('.pdf-password-form', pwdDlg);

    let submitted = false;
    pwdDlg.addEventListener('close', () => {
      if (!submitted) {
        if (activeLoadingTask) {
          try { activeLoadingTask.destroy(); } catch {}
          activeLoadingTask = null;
        }
        dlg.close();
      }
      pwdDlg = null;
    });

    cancelBtn.onclick = () => pwdDlg.close();

    form.onsubmit = () => {
      const val = input.value;
      if (!val) return;
      submitted = true;
      pwdDlg.close();
      pwdDlg = null;
      callback(val);
    };

    setTimeout(() => input?.focus(), 50);
  }

  // Load Document: Range First, Single Fallback to arrayBuffer()
  try {
    await loadPdfjs();
    if (!dlg.open || abortCtrl.signal.aborted) return;

    const fileUrl = `/api/projects/${encodeURIComponent(project)}/files/content?path=${encodeURIComponent(path)}&download=0`;
    let loadedDoc = null;

    try {
      const unlock = sessionStorage.getItem('ag_unlock');
      const httpHeaders = {
        Authorization: 'Bearer ' + token,
        ...(unlock ? { 'X-Unlock': unlock } : {}),
      };
      const loadingTask = pdfjsModule.getDocument({
        url: fileUrl,
        httpHeaders,
        disableAutoFetch: true,
        disableStream: false,
        isEvalSupported: false,
        standardFontDataUrl: '/vendor/pdfjs/standard_fonts/',
        cMapUrl: '/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        disableFontFace: true,
      });
      activeLoadingTask = loadingTask;
      loadingTask.onPassword = handlePassword;
      loadedDoc = await loadingTask.promise;
      if (!dlg.open || abortCtrl.signal.aborted) return;
    } catch (rangeErr) {
      if (abortCtrl.signal.aborted || !dlg.open) return;
      console.warn('PDF Range load failed, falling back to full download:', rangeErr);
    }

    if (!loadedDoc && dlg.open && !abortCtrl.signal.aborted) {
      progressBar.classList.remove('indeterminate');
      const res = await api(fileUrl.replace('/api', ''), { signal: abortCtrl.signal });
      if (!dlg.open || abortCtrl.signal.aborted) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = meta.size || Number(res.headers.get('content-length')) || 0;
      let arrayBuffer;
      if (res.body && window.ReadableStream) {
        const reader = res.body.getReader();
        const chunks = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.length;
          if (total > 0) {
            const pct = Math.min(100, Math.round((received / total) * 100));
            progressBar.style.width = pct + '%';
          }
        }
        const combined = new Uint8Array(received);
        let offset = 0;
        for (const c of chunks) {
          combined.set(c, offset);
          offset += c.length;
        }
        arrayBuffer = combined;
      } else {
        arrayBuffer = await res.arrayBuffer();
      }
      if (!dlg.open || abortCtrl.signal.aborted) return;
      const fallbackTask = pdfjsModule.getDocument({
        data: arrayBuffer,
        isEvalSupported: false,
        standardFontDataUrl: '/vendor/pdfjs/standard_fonts/',
        cMapUrl: '/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        disableFontFace: true,
      });
      activeLoadingTask = fallbackTask;
      fallbackTask.onPassword = handlePassword;
      loadedDoc = await fallbackTask.promise;
      if (!dlg.open || abortCtrl.signal.aborted) return;
    }

    if (!loadedDoc) throw new Error('PDF failed to load');
    pdfDoc = loadedDoc;
    activeLoadingTask = null;
  } catch (err) {
    if (abortCtrl.signal.aborted || !dlg.open) return;
    console.error('PDF load failed', err);
    dlg.close();
    openFileMetadata(project, path, meta);
    const why = err && err.message ? ` (${String(err.message).slice(0, 80)})` : '';
    toast(`Couldn't display this PDF${why}; use Download`);
    return;
  }

  progressTrack.style.display = 'none';
  const numPages = pdfDoc.numPages;
  let currentPage = 1;
  let currentZoom = 1.0;
  let pageLabels = null;
  try {
    pageLabels = await pdfDoc.getPageLabels();
  } catch {}
  if (!dlg.open || abortCtrl.signal.aborted) return;

  function formatPageLabel(p) {
    const lbl = pageLabels && pageLabels[p - 1];
    if (lbl && lbl !== String(p)) {
      return `${lbl} (${p} / ${numPages})`;
    }
    return `${p} / ${numPages}`;
  }
  pageIndicator.textContent = formatPageLabel(1);

  const fileKey = `${project}/${path}`;
  let initialPage = 1;
  let initialOffsetInPage = 0;
  try {
    const raw = localStorage.getItem('ag_pdf_pos');
    if (raw) {
      const posMap = JSON.parse(raw);
      const saved = posMap[fileKey];
      if (saved) {
        if (saved.page && saved.page >= 1 && saved.page <= numPages) {
          initialPage = saved.page;
        }
        if (typeof saved.offsetInPage === 'number' && saved.offsetInPage >= 0 && saved.offsetInPage <= 1) {
          initialOffsetInPage = saved.offsetInPage;
        }
        if (saved.zoom && saved.zoom >= 0.5 && saved.zoom <= 5.0) {
          currentZoom = saved.zoom;
        }
      }
    }
  } catch {}
  scrollContainer.style.overflowX = currentZoom > 1.01 ? 'auto' : 'hidden';

  function savePosition(pg) {
    try {
      const p = pg || currentPage;
      const w = pageWrappers[p - 1];
      let offsetInPage = 0;
      if (w && w.offsetHeight > 0) {
        offsetInPage = Math.max(0, Math.min(1, (scrollContainer.scrollTop - w.offsetTop) / w.offsetHeight));
      }
      const raw = localStorage.getItem('ag_pdf_pos');
      const posMap = raw ? JSON.parse(raw) : {};
      posMap[fileKey] = { page: p, offsetInPage, zoom: currentZoom, t: Date.now() };
      const pruned = (typeof PdfUtil !== 'undefined') ? PdfUtil.prunePositionMap(posMap, 50) : posMap;
      localStorage.setItem('ag_pdf_pos', JSON.stringify(pruned));
    } catch {}
  }
  savePositionFn = () => savePosition(currentPage);

  function scheduleSavePosition() {
    clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => savePosition(currentPage), 500);
  }

  function scrollToPage(p, behavior = 'smooth') {
    const validP = Math.max(1, Math.min(numPages, p));
    currentPage = validP;
    pageIndicator.textContent = formatPageLabel(currentPage);
    savePosition(currentPage);
    const wrapper = pageWrappers[validP - 1];
    if (wrapper) {
      wrapper.scrollIntoView({ behavior, block: 'start' });
    }
  }

  pageIndicator.onclick = () => {
    const html = `
      <h2>Go to page</h2>
      <p class="lede">Enter page number (1–${numPages})${pageLabels ? ' or label' : ''}</p>
      <form class="pdf-jump-form" onsubmit="return false;">
        <input type="text" class="pdf-jump-input" value="${currentPage}" style="width: 100%; font-size: 16px; margin-bottom: 12px;" />
        <div class="actions">
          <button type="button" class="btn secondary btn-cancel">Cancel</button>
          <button type="submit" class="btn primary btn-go">Go</button>
        </div>
      </form>
    `;
    const jumpDlg = openSheet(html, 'Go to page');
    const input = $('.pdf-jump-input', jumpDlg);
    const cancelBtn = $('.btn-cancel', jumpDlg);
    const form = $('.pdf-jump-form', jumpDlg);

    cancelBtn.onclick = () => jumpDlg.close();
    form.onsubmit = () => {
      const rawVal = input.value.trim();
      let target = null;
      if (pageLabels && rawVal) {
        const lower = rawVal.toLowerCase();
        const idx = pageLabels.findIndex((l) => l && l.toLowerCase() === lower);
        if (idx !== -1) target = idx + 1;
      }
      if (target === null) {
        const val = parseInt(rawVal, 10);
        if (!isNaN(val) && val >= 1 && val <= numPages) target = val;
      }
      if (target !== null) {
        scrollToPage(target);
      }
      jumpDlg.close();
    };
    setTimeout(() => input?.focus(), 50);
  };

  const scrubberTrack = document.createElement('div');
  scrubberTrack.className = 'pdf-scrubber-track';
  const scrubberThumb = document.createElement('div');
  scrubberThumb.className = 'pdf-scrubber-thumb';
  const scrubberBubble = document.createElement('div');
  scrubberBubble.className = 'pdf-scrubber-bubble';
  scrubberBubble.textContent = `Page ${currentPage}`;
  scrubberThumb.appendChild(scrubberBubble);
  scrubberTrack.appendChild(scrubberThumb);
  body.appendChild(scrubberTrack);

  let scrubberFadeTimer = null;
  function updateScrubber() {
    const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;
    if (maxScroll <= 0) return;
    const trackH = scrubberTrack.clientHeight - 44;
    const top = Math.max(0, Math.min(trackH, (scrollContainer.scrollTop / maxScroll) * trackH));
    scrubberThumb.style.top = top + 'px';
    scrubberBubble.textContent = `Page ${currentPage}`;

    scrubberTrack.classList.add('visible');
    clearTimeout(scrubberFadeTimer);
    scrubberFadeTimer = setTimeout(() => {
      if (!scrubberTrack.classList.contains('dragging')) {
        scrubberTrack.classList.remove('visible');
      }
    }, 1500);
  }

  scrollContainer.addEventListener('scroll', updateScrubber);

  let isScrubbing = false;
  scrubberThumb.addEventListener('pointerdown', (e) => {
    scrubberThumb.setPointerCapture(e.pointerId);
    isScrubbing = true;
    scrubberTrack.classList.add('dragging');
  });

  let scrubRaf = 0;
  let pendingScrubY = 0;

  function onScrubMove(clientY, doScroll = true) {
    const rect = scrubberTrack.getBoundingClientRect();
    const trackH = rect.height - 44;
    const relY = Math.max(0, Math.min(trackH, clientY - rect.top - 22));
    scrubberThumb.style.top = relY + 'px';

    const ratio = trackH > 0 ? relY / trackH : 0;
    const scrubPage = Math.max(1, Math.min(numPages, Math.round(ratio * (numPages - 1)) + 1));
    scrubberBubble.textContent = `Page ${scrubPage}`;

    if (doScroll && numPages <= 300) {
      scrollToPage(scrubPage, 'auto');
    }
    return scrubPage;
  }

  scrubberThumb.addEventListener('pointermove', (e) => {
    if (!isScrubbing) return;
    pendingScrubY = e.clientY;
    if (scrubRaf) return;
    scrubRaf = requestAnimationFrame(() => {
      scrubRaf = 0;
      if (!isScrubbing) return;
      onScrubMove(pendingScrubY, true);
    });
  });

  scrubberThumb.addEventListener('pointerup', (e) => {
    if (!isScrubbing) return;
    const targetPage = onScrubMove(e.clientY);
    if (numPages > 300) {
      scrollToPage(targetPage, 'smooth');
    }
    isScrubbing = false;
    scrubberTrack.classList.remove('dragging');
    clearTimeout(scrubberFadeTimer);
    scrubberFadeTimer = setTimeout(() => scrubberTrack.classList.remove('visible'), 1500);
  });

  let docOutline = null;
  try {
    docOutline = await pdfDoc.getOutline();
  } catch {}
  if (!dlg.open || abortCtrl.signal.aborted) return;

  if (!docOutline || docOutline.length === 0) {
    outlineBtn.style.display = 'none';
  } else {
    outlineBtn.onclick = () => {
      const flat = (typeof PdfUtil !== 'undefined') ? PdfUtil.flattenOutline(docOutline) : [];
      let listHtml = '<div class="pdf-outline-list">';
      for (let i = 0; i < flat.length; i++) {
        const item = flat[i];
        const pl = Math.min(item.level * 16, 64);
        listHtml += `<button type="button" class="pdf-outline-item" data-idx="${i}" style="padding-left: ${12 + pl}px;"><span>${esc(item.title)}</span></button>`;
      }
      listHtml += '</div>';

      const outlineDlg = openSheet(`<h2>Outline</h2>${listHtml}`, 'Outline');
      $$('.pdf-outline-item', outlineDlg).forEach((btn) => {
        btn.onclick = async () => {
          const idx = parseInt(btn.dataset.idx, 10);
          const item = flat[idx];
          outlineDlg.close();
          if (!item) return;

          let dest = item.dest;
          if (typeof dest === 'string') {
            try { dest = await pdfDoc.getDestination(dest); } catch {}
          }
          if (Array.isArray(dest) && dest[0]) {
            try {
              const pageIdx = await pdfDoc.getPageIndex(dest[0]);
              scrollToPage(pageIdx + 1);
            } catch {}
          }
        };
      });
    };
  }

  thumbsBtn.onclick = () => {
    const thumbsDlg = openSheet('<h2>Thumbnails</h2><div class="pdf-thumbs-grid"></div>', 'Thumbnails');
    thumbsDlg.classList.add('wide');
    if (isDarkPages) thumbsDlg.classList.add('dark-pages');

    const gridEl = $('.pdf-thumbs-grid', thumbsDlg);
    const activeThumbTasks = new Set();
    const thumbQueue = [];
    const queuedThumbSet = new Set();
    let activeThumbWorkers = 0;
    let thumbsClosed = false;

    const thumbObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const p = parseInt(entry.target.dataset.page, 10);
          thumbObserver.unobserve(entry.target);
          if (!queuedThumbSet.has(p)) {
            queuedThumbSet.add(p);
            thumbQueue.push({ pageNum: p, box: entry.target });
            drainThumbQueue();
          }
        }
      }
    }, {
      root: gridEl,
      rootMargin: '100px 0px',
    });

    function drainThumbQueue() {
      while (!thumbsClosed && activeThumbWorkers < 2 && thumbQueue.length > 0) {
        const job = thumbQueue.shift();
        activeThumbWorkers++;
        renderThumbnail(job.pageNum, job.box).finally(() => {
          activeThumbWorkers--;
          drainThumbQueue();
        });
      }
    }

    async function renderThumbnail(pageNum, box) {
      if (thumbsClosed || !pdfDoc) return;
      try {
        const pg = await pdfDoc.getPage(pageNum);
        if (thumbsClosed) return;
        const vp1 = pg.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = 120 * dpr;
        const scale = targetW / vp1.width;
        const vp = pg.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        canvas.style.width = '100%';
        canvas.style.height = 'auto';
        const ctx = canvas.getContext('2d');
        const task = pg.render({ canvasContext: ctx, viewport: vp });
        activeThumbTasks.add(task);
        try {
          await task.promise;
        } finally {
          activeThumbTasks.delete(task);
        }
        if (thumbsClosed) {
          canvas.width = 0;
          canvas.height = 0;
          return;
        }
        box.innerHTML = '';
        box.appendChild(canvas);
      } catch {}
    }

    let nextBuildPage = 1;
    function buildBatch() {
      if (thumbsClosed) return;
      const frag = document.createDocumentFragment();
      const end = Math.min(numPages, nextBuildPage + 99);
      for (let p = nextBuildPage; p <= end; p++) {
        const card = document.createElement('div');
        card.className = `pdf-thumb-card${p === currentPage ? ' current' : ''}`;
        card.dataset.page = String(p);
        card.innerHTML = `
          <div class="pdf-thumb-canvas-box" data-page="${p}">
            <span class="pdf-thumb-label">Page ${p}</span>
          </div>
          <span class="pdf-thumb-label">${p}</span>
        `;
        card.onclick = () => {
          thumbsDlg.close();
          scrollToPage(p);
        };
        const box = $('.pdf-thumb-canvas-box', card);
        thumbObserver.observe(box);
        frag.appendChild(card);
      }
      gridEl.appendChild(frag);
      if (nextBuildPage <= currentPage && currentPage <= end) {
        const curCard = $(`.pdf-thumb-card[data-page="${currentPage}"]`, gridEl);
        if (curCard) curCard.scrollIntoView({ block: 'center' });
      }
      nextBuildPage = end + 1;
      if (nextBuildPage <= numPages) {
        requestAnimationFrame(buildBatch);
      }
    }
    buildBatch();

    thumbsDlg.addEventListener('close', () => {
      thumbsClosed = true;
      thumbObserver.disconnect();
      thumbQueue.length = 0;
      activeThumbTasks.forEach((t) => { try { t.cancel(); } catch {} });
      activeThumbTasks.clear();
      thumbsDlg.querySelectorAll('canvas').forEach((c) => {
        c.width = 0;
        c.height = 0;
      });
    });
  };

  const page1 = await pdfDoc.getPage(1);
  if (!dlg.open || abortCtrl.signal.aborted) return;
  const p1Vp = page1.getViewport({ scale: 1 });
  const defaultAspectRatio = p1Vp.height / p1Vp.width;

  const pageDimensions = new Map();
  pageDimensions.set(1, { width: p1Vp.width, height: p1Vp.height, real: true });

  function getFitWidth() {
    const available = scrollContainer.clientWidth || 360;
    return Math.max(100, Math.min(available - 24, 1200));
  }

  let fitWidth = getFitWidth();

  const pageWrappers = [];
  const renderedCanvases = new Map(); // pageNum -> { canvas, renderTask }
  const renderedTextLayers = new Map(); // pageNum -> { textDiv, textLayer, items }
  const cachedTextContent = new Map(); // pageNum -> items
  let activeSearchQuery = '';
  let currentMatches = [];
  let activeMatchIndex = -1;
  let isSearchCapped = false;

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const wrapper = document.createElement('div');
    wrapper.className = 'pdf-page-wrapper';
    wrapper.dataset.pageNum = String(pageNum);
    const aspect = pageDimensions.has(pageNum)
      ? pageDimensions.get(pageNum).height / pageDimensions.get(pageNum).width
      : defaultAspectRatio;
    const w = Math.round(fitWidth * currentZoom);
    const h = Math.round(w * aspect);
    wrapper.style.width = w + 'px';
    wrapper.style.height = h + 'px';

    const stub = document.createElement('div');
    stub.className = 'pdf-page-stub';
    stub.textContent = `Page ${pageNum}`;
    wrapper.appendChild(stub);

    pagesContainer.appendChild(wrapper);
    pageWrappers.push(wrapper);
  }

  const renderQueue = new Set();
  let isRendering = false;
  let activeRenderPage = 0;
  let handlingLockRecovery = false;
  const MAX_LIVE_CANVASES = 7;

  function releasePage(p) {
    const item = renderedCanvases.get(p);
    if (!item) return;
    if (item.renderTask) {
      try { item.renderTask.cancel(); } catch {}
    }
    if (item.page) {
      try { item.page.cleanup(); } catch {}
    }
    if (item.canvas) {
      item.canvas.width = 0;
      item.canvas.height = 0;
      item.canvas.remove();
    }
    renderedCanvases.delete(p);
    renderedTextLayers.delete(p);
    const w = pageWrappers[p - 1];
    if (w && !w.querySelector('.pdf-page-stub')) {
      w.innerHTML = `<div class="pdf-page-stub">Page ${p}</div>`;
    }
  }

  function pruneOffscreenPages(curr) {
    if (typeof PdfUtil === 'undefined') return;
    const relRadius = currentZoom > 2 ? 3 : 4;
    const win = PdfUtil.getRenderWindow(curr, numPages, 2, relRadius);
    if (activeRenderTask && activeRenderPage && win.shouldRelease(activeRenderPage)) {
      try { activeRenderTask.cancel(); } catch {}
    }
    for (const p of [...renderedCanvases.keys()]) {
      if (win.shouldRelease(p)) {
        releasePage(p);
      }
    }
    if (renderedCanvases.size > MAX_LIVE_CANVASES) {
      const byDist = [...renderedCanvases.keys()].sort((a, b) => Math.abs(b - curr) - Math.abs(a - curr));
      while (renderedCanvases.size > MAX_LIVE_CANVASES && byDist.length > 0) {
        releasePage(byDist.shift());
      }
    }
  }

  async function processRenderQueue() {
    if (isRendering || renderQueue.size === 0 || !dlg.open) return;
    const relRadius = currentZoom > 2 ? 3 : 4;
    const win = (typeof PdfUtil !== 'undefined') ? PdfUtil.getRenderWindow(currentPage, numPages, 2, relRadius) : null;
    let bestPage = null;
    let bestDist = Infinity;
    for (const p of [...renderQueue]) {
      if (renderedCanvases.has(p) || (win && !win.shouldRender(p))) {
        renderQueue.delete(p);
        continue;
      }
      const d = Math.abs(p - currentPage);
      if (d < bestDist) {
        bestDist = d;
        bestPage = p;
      }
    }
    if (bestPage === null) return;
    renderQueue.delete(bestPage);
    const pageNum = bestPage;
    const wrapper = pageWrappers[pageNum - 1];
    if (!wrapper) return processRenderQueue();

    isRendering = true;
    activeRenderPage = pageNum;
    try {
      const page = await pdfDoc.getPage(pageNum);
      const vp1 = page.getViewport({ scale: 1 });

      const knownDim = pageDimensions.get(pageNum);
      if (!knownDim || !knownDim.real || knownDim.width !== vp1.width || knownDim.height !== vp1.height) {
        pageDimensions.set(pageNum, { width: vp1.width, height: vp1.height, real: true });
        const oldH = parseFloat(wrapper.style.height) || 0;
        const newAspect = vp1.height / vp1.width;
        const newW = Math.round(fitWidth * currentZoom);
        const newH = Math.round(newW * newAspect);
        if (Math.abs(oldH - newH) > 2) {
          wrapper.style.height = newH + 'px';
          if (pageNum < currentPage) {
            scrollContainer.scrollTop += (newH - oldH);
          }
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const scaleInfo = (typeof PdfUtil !== 'undefined')
        ? PdfUtil.calculatePageScale({
            cssWidth: fitWidth,
            dpr,
            zoom: currentZoom,
            viewportWidth: vp1.width,
            viewportHeight: vp1.height,
          })
        : {
            renderScale: (fitWidth / vp1.width) * Math.min(dpr, 3),
            cssWidth: fitWidth,
            cssHeight: fitWidth * (vp1.height / vp1.width),
            canvasWidth: Math.floor(fitWidth * Math.min(dpr, 3)),
            canvasHeight: Math.floor(fitWidth * (vp1.height / vp1.width) * Math.min(dpr, 3)),
          };

      const viewport = page.getViewport({ scale: scaleInfo.renderScale });

      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-page-canvas';
      canvas.width = scaleInfo.canvasWidth;
      canvas.height = scaleInfo.canvasHeight;
      canvas.style.width = `${Math.round(scaleInfo.cssWidth)}px`;
      canvas.style.height = `${Math.round(scaleInfo.cssHeight)}px`;
      wrapper.style.width = `${Math.round(scaleInfo.cssWidth)}px`;
      wrapper.style.height = `${Math.round(scaleInfo.cssHeight)}px`;

      const ctx = canvas.getContext('2d', { alpha: false });
      const renderTask = page.render({ canvasContext: ctx, viewport });
      activeRenderTask = renderTask;

      await renderTask.promise;
      if (!dlg.open || abortCtrl.signal.aborted) {
        canvas.width = 0;
        canvas.height = 0;
        return;
      }

      wrapper.querySelectorAll('canvas').forEach((oldC) => {
        oldC.width = 0;
        oldC.height = 0;
        oldC.remove();
      });
      wrapper.querySelectorAll('.pdf-page-stub, .textLayer, .pdf-link-overlay').forEach((el) => el.remove());
      wrapper.appendChild(canvas);
      renderedCanvases.set(pageNum, { canvas, renderTask, page });
      pruneOffscreenPages(currentPage);

      const textViewport = page.getViewport({ scale: scaleInfo.cssScale });

      // Build text layer on top of canvas
      try {
        const textDiv = document.createElement('div');
        textDiv.className = 'textLayer';
        textDiv.style.width = `${Math.round(scaleInfo.cssWidth)}px`;
        textDiv.style.height = `${Math.round(scaleInfo.cssHeight)}px`;
        textDiv.style.setProperty('--scale-factor', String(textViewport.scale));
        wrapper.appendChild(textDiv);

        let textContentObj = cachedTextContent.get(pageNum);
        if (!textContentObj) {
          textContentObj = await page.getTextContent();
          cachedTextContent.set(pageNum, textContentObj);
        }
        const items = textContentObj.items;

        const textLayer = new pdfjsModule.TextLayer({
          textContentSource: textContentObj,
          container: textDiv,
          viewport: textViewport,
        });
        await textLayer.render();
        renderedTextLayers.set(pageNum, { textDiv, textLayer, items });
        if (activeSearchQuery) {
          highlightPageMatches(pageNum);
        }
      } catch (tlErr) {
        console.warn('pdf text layer', pageNum, tlErr);
      }

      // Render Link annotations
      try {
        const annots = await page.getAnnotations({ intent: 'display' });
        for (const a of annots) {
          if (a.subtype !== 'Link' || !a.rect) continue;
          const rect = textViewport.convertToViewportRectangle(a.rect);
          const left = Math.min(rect[0], rect[2]);
          const top = Math.min(rect[1], rect[3]);
          const width = Math.abs(rect[0] - rect[2]);
          const height = Math.abs(rect[1] - rect[3]);

          const linkEl = document.createElement('a');
          linkEl.className = 'pdf-link-overlay';
          linkEl.style.left = `${Math.round(left)}px`;
          linkEl.style.top = `${Math.round(top)}px`;
          linkEl.style.width = `${Math.round(width)}px`;
          linkEl.style.height = `${Math.round(height)}px`;

          if (a.dest) {
            linkEl.setAttribute('role', 'button');
            linkEl.setAttribute('aria-label', 'Go to page');
            linkEl.onclick = async (e) => {
              e.preventDefault();
              let dest = a.dest;
              if (typeof dest === 'string') {
                try { dest = await pdfDoc.getDestination(dest); } catch {}
              }
              if (Array.isArray(dest) && dest[0]) {
                try {
                  const pageIdx = await pdfDoc.getPageIndex(dest[0]);
                  scrollToPage(pageIdx + 1);
                } catch {}
              }
            };
          } else if (a.url) {
            const safeUrl = (typeof PdfUtil !== 'undefined') ? PdfUtil.filterLinkUrl(a.url) : null;
            if (safeUrl) {
              linkEl.href = safeUrl;
              linkEl.onclick = async (e) => {
                e.preventDefault();
                const ok = await confirmSheet({
                  title: 'Open external link?',
                  body: esc(safeUrl),
                  confirm: 'Open link',
                });
                if (ok) {
                  window.open(safeUrl, '_blank', 'noopener,noreferrer');
                }
              };
            }
          }
          wrapper.appendChild(linkEl);
        }
      } catch (annotErr) {}
    } catch (err) {
      if (err?.name === 'RenderingCancelledException') {
        renderedCanvases.delete(pageNum);
      } else {
        renderedCanvases.delete(pageNum);
        const status = err?.status;
        const msg = String(err?.message || '');
        if ((status === 423 || status === 401 || /\b(423|401)\b|locked/i.test(msg)) && !handlingLockRecovery) {
          handlingLockRecovery = true;
          wrapper.innerHTML = `<div class="pdf-page-stub">Unlock to keep reading</div>`;
          savePosition(currentPage);
          if (typeof promptUnlock === 'function') {
            promptUnlock().then((ok) => {
              if (ok && dlg.open) {
                dlg.close();
                openPdfReader(project, path, meta);
              }
            }).catch(() => {});
          }
        } else {
          wrapper.innerHTML = `<div class="pdf-page-stub">Error rendering page ${pageNum}</div>`;
        }
      }
    } finally {
      activeRenderTask = null;
      activeRenderPage = 0;
      isRendering = false;
      processRenderQueue();
    }
  }

  function queuePages(pages) {
    for (const p of pages) {
      if (p >= 1 && p <= numPages && !renderedCanvases.has(p)) {
        renderQueue.add(p);
      }
    }
    processRenderQueue();
  }

  const renderObserver = new IntersectionObserver((entries) => {
    const toQueue = [];
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const p = parseInt(entry.target.dataset.pageNum, 10);
        toQueue.push(p);
      }
    }
    if (toQueue.length > 0) {
      queuePages(toQueue);
    }
  }, {
    root: scrollContainer,
    rootMargin: '100% 0px',
    threshold: 0,
  });

  pageWrappers.forEach((w) => {
    renderObserver.observe(w);
  });

  function visibleWindowPages() {
    const viewTop = scrollContainer.scrollTop;
    const viewBot = viewTop + scrollContainer.clientHeight;
    let firstVis = -1;
    let lastVis = -1;
    for (let i = 0; i < pageWrappers.length; i++) {
      const w = pageWrappers[i];
      const top = w.offsetTop;
      const bot = top + w.offsetHeight;
      if (bot >= viewTop && top <= viewBot) {
        if (firstVis === -1) firstVis = i + 1;
        lastVis = i + 1;
      }
    }
    if (firstVis === -1) {
      firstVis = currentPage;
      lastVis = currentPage;
    }
    const start = Math.max(1, firstVis - 2);
    const end = Math.min(numPages, lastVis + 2);
    const pages = [];
    for (let p = start; p <= end; p++) pages.push(p);
    return pages;
  }

  let scrollTrackRaf = 0;
  function onScrollTrackPage() {
    scheduleSavePosition();
    if (scrollTrackRaf) return;
    scrollTrackRaf = requestAnimationFrame(() => {
      scrollTrackRaf = 0;
      if (!dlg.open) return;
      const centerY = scrollContainer.scrollTop + scrollContainer.clientHeight / 2;
      const offsets = pageWrappers.map((w) => w.offsetTop);
      const newPage = (typeof PdfUtil !== 'undefined')
        ? PdfUtil.pageAtOffset(offsets, centerY)
        : currentPage;
      if (newPage !== currentPage) {
        currentPage = newPage;
        pageIndicator.textContent = formatPageLabel(currentPage);
        pruneOffscreenPages(currentPage);
      }
    });
  }
  scrollContainer.addEventListener('scroll', onScrollTrackPage, { passive: true });

  // Restore saved position if any
  if (initialPage > 1 || initialOffsetInPage > 0) {
    setTimeout(() => {
      if (!dlg.open) return;
      const w = pageWrappers[initialPage - 1];
      if (w) {
        currentPage = initialPage;
        pageIndicator.textContent = formatPageLabel(currentPage);
        scrollContainer.scrollTop = w.offsetTop + initialOffsetInPage * w.offsetHeight;
      }
      if (initialPage > 1) {
        const chip = document.createElement('div');
        chip.className = 'pdf-resume-chip';
        chip.innerHTML = `<span>Resumed at page ${initialPage}</span> · <button type="button">Start over</button>`;
        body.appendChild(chip);

        const startOverBtn = $('button', chip);
        if (startOverBtn) {
          startOverBtn.onclick = () => {
            scrollToPage(1, 'smooth');
            chip.remove();
          };
        }
        setTimeout(() => {
          if (chip.parentNode) chip.remove();
        }, 4000);
      }
    }, 50);
  }

  let resizeTimer = null;
  function prepareLayoutRerender() {
    if (activeRenderTask) {
      try { activeRenderTask.cancel(); } catch {}
      activeRenderTask = null;
    }
    renderedCanvases.forEach((item) => {
      if (item.canvas) {
        item.canvas.style.width = '100%';
        item.canvas.style.height = '100%';
      }
    });
    pageWrappers.forEach((w) => {
      w.querySelectorAll('.textLayer, .pdf-link-overlay').forEach((el) => el.remove());
    });
    renderedCanvases.clear();
    renderedTextLayers.clear();
    renderQueue.clear();
  }

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!dlg.open) return;
      const currentWrapper = pageWrappers[currentPage - 1];
      const relOffset = (currentWrapper && currentWrapper.offsetHeight > 0)
        ? (scrollContainer.scrollTop - currentWrapper.offsetTop) / currentWrapper.offsetHeight
        : 0;

      fitWidth = getFitWidth();
      for (let p = 1; p <= numPages; p++) {
        const w = pageWrappers[p - 1];
        const aspect = pageDimensions.has(p)
          ? pageDimensions.get(p).height / pageDimensions.get(p).width
          : defaultAspectRatio;
        const newW = Math.round(fitWidth * currentZoom);
        const newH = Math.round(newW * aspect);
        w.style.width = newW + 'px';
        w.style.height = newH + 'px';
      }

      if (currentWrapper) {
        scrollContainer.scrollTop = currentWrapper.offsetTop + (relOffset * currentWrapper.offsetHeight);
      }

      prepareLayoutRerender();
      queuePages(visibleWindowPages());
    }, 100);
  }

  let renderDebounceTimer = null;
  function applyZoom(newZoom, anchorPoint) {
    const targetZoom = Math.min(5.0, Math.max(0.5, newZoom));
    if (Math.abs(targetZoom - currentZoom) < 0.01) return;

    const oldZoom = currentZoom;
    const ratio = targetZoom / oldZoom;
    currentZoom = targetZoom;
    showZoomChip(currentZoom);

    const rect = scrollContainer.getBoundingClientRect();
    const anchor = anchorPoint || { x: rect.width / 2, y: rect.height / 2 };

    const docY = scrollContainer.scrollTop + anchor.y;
    const offsets = pageWrappers.map((w) => w.offsetTop);
    const anchorPage = (typeof PdfUtil !== 'undefined') ? PdfUtil.pageAtOffset(offsets, docY) : currentPage;
    const anchorWrapper = pageWrappers[anchorPage - 1];
    const pointInPageX = anchorWrapper ? (scrollContainer.scrollLeft + anchor.x) - anchorWrapper.offsetLeft : 0;
    const pointInPageY = anchorWrapper ? docY - anchorWrapper.offsetTop : 0;

    for (let p = 1; p <= numPages; p++) {
      const w = pageWrappers[p - 1];
      const aspect = pageDimensions.has(p)
        ? pageDimensions.get(p).height / pageDimensions.get(p).width
        : defaultAspectRatio;
      const newW = Math.round(fitWidth * currentZoom);
      const newH = Math.round(newW * aspect);
      w.style.width = newW + 'px';
      w.style.height = newH + 'px';
    }

    if (currentZoom > 1.01) {
      scrollContainer.style.overflowX = 'auto';
    } else {
      scrollContainer.style.overflowX = 'hidden';
      scrollContainer.scrollLeft = 0;
    }

    if (anchorWrapper && typeof PdfUtil !== 'undefined') {
      const nextScroll = PdfUtil.zoomAnchor({
        pageTop: anchorWrapper.offsetTop,
        pageLeft: anchorWrapper.offsetLeft,
        pointInPageX,
        pointInPageY,
        ratio,
        anchorX: anchor.x,
        anchorY: anchor.y,
      });
      scrollContainer.scrollLeft = currentZoom > 1.01 ? nextScroll.scrollLeft : 0;
      scrollContainer.scrollTop = nextScroll.scrollTop;
    }

    renderedCanvases.forEach((item) => {
      if (item.canvas) {
        item.canvas.style.width = '100%';
        item.canvas.style.height = '100%';
      }
    });

    clearTimeout(renderDebounceTimer);
    renderDebounceTimer = setTimeout(() => {
      if (!dlg.open) return;
      prepareLayoutRerender();
      queuePages(visibleWindowPages());
    }, 150);
  }

  // Pinch zoom and double-tap gestures on scroll container
  const pointers = new Map();
  let startPinchDist = 0;
  let startPinchZoom = 1;
  let pinchMid = { x: 0, y: 0 };
  let isPinching = false;
  let lastTapTime = 0;
  let lastTapPos = { x: 0, y: 0 };

  const preventGestures = (e) => e.preventDefault();
  scrollContainer.addEventListener('gesturestart', preventGestures);
  scrollContainer.addEventListener('gesturechange', preventGestures);
  scrollContainer.addEventListener('gestureend', preventGestures);
  dlg.addEventListener('gesturestart', preventGestures);

  scrollContainer.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      const now = performance.now();
      const distFromLast = Math.hypot(e.clientX - lastTapPos.x, e.clientY - lastTapPos.y);
      if (now - lastTapTime < 300 && distFromLast < 35) {
        const rect = scrollContainer.getBoundingClientRect();
        const tapPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        const targetZ = Math.abs(currentZoom - 1.0) < 0.15 ? 2.5 : 1.0;
        applyZoom(targetZ, tapPt);
        lastTapTime = 0;
        return;
      }
      lastTapTime = now;
      lastTapPos = { x: e.clientX, y: e.clientY };
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      startPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      startPinchZoom = currentZoom;
      const rect = scrollContainer.getBoundingClientRect();
      pinchMid = {
        x: ((pts[0].x + pts[1].x) / 2) - rect.left,
        y: ((pts[0].y + pts[1].y) / 2) - rect.top,
      };
      isPinching = true;
      pagesContainer.style.transformOrigin = `${pinchMid.x + scrollContainer.scrollLeft}px ${pinchMid.y + scrollContainer.scrollTop}px`;
    }
  });

  let lastPinchFactor = 1;

  scrollContainer.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (isPinching && pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (startPinchDist > 0) {
        lastPinchFactor = dist / startPinchDist;
        pagesContainer.style.transform = `scale(${lastPinchFactor})`;
      }
    }
  });

  const onPointerEnd = (e) => {
    pointers.delete(e.pointerId);
    if (isPinching && pointers.size < 2) {
      isPinching = false;
      pagesContainer.style.transform = 'none';
      if (startPinchDist > 0) {
        applyZoom(startPinchZoom * (lastPinchFactor || 1), pinchMid);
      }
      startPinchDist = 0;
      lastPinchFactor = 1;
    }
  };

  scrollContainer.addEventListener('pointerup', onPointerEnd);
  scrollContainer.addEventListener('pointercancel', onPointerEnd);

  function highlightPageMatches(pageNum) {
    const tl = renderedTextLayers.get(pageNum);
    if (!tl || !tl.textLayer || !tl.textLayer.textDivs) return;
    const { textLayer, items } = tl;
    const textDivs = textLayer.textDivs;

    textDivs.forEach((span, i) => {
      if (span && items[i]) {
        span.textContent = items[i].str || '';
      }
    });

    if (!activeSearchQuery || typeof PdfUtil === 'undefined') return;

    const pageHits = PdfUtil.findMatchesInPage(items, activeSearchQuery);
    pageHits.forEach((hit) => {
      const isCur = currentMatches[activeMatchIndex] &&
                    currentMatches[activeMatchIndex].page === pageNum &&
                    currentMatches[activeMatchIndex].start === hit.start;

      for (let itemIdx = hit.startItem; itemIdx <= hit.endItem; itemIdx++) {
        const span = textDivs[itemIdx];
        const rawStr = items[itemIdx]?.str || '';
        if (!span || !rawStr) continue;

        const s = (itemIdx === hit.startItem) ? hit.startChar : 0;
        const e = (itemIdx === hit.endItem) ? Math.min(rawStr.length, hit.endChar) : rawStr.length;

        const before = rawStr.slice(0, s);
        const matchText = rawStr.slice(s, e);
        const after = rawStr.slice(e);

        span.innerHTML = '';
        if (before) span.appendChild(document.createTextNode(before));
        const mark = document.createElement('mark');
        mark.className = `pdf-hit${isCur ? ' current' : ''}`;
        mark.textContent = matchText;
        span.appendChild(mark);
        if (after) span.appendChild(document.createTextNode(after));
      }
    });
  }

  function highlightAllRenderedPages() {
    for (const pageNum of renderedTextLayers.keys()) {
      highlightPageMatches(pageNum);
    }
  }

  let searchDebounceTimer = null;
  let searchAbortCtrl = null;

  async function performSearch(query) {
    if (searchAbortCtrl) searchAbortCtrl.abort();
    searchAbortCtrl = new AbortController();
    const signal = searchAbortCtrl.signal;

    const trimmed = query.trim();
    if (!trimmed) {
      activeSearchQuery = '';
      currentMatches = [];
      activeMatchIndex = -1;
      isSearchCapped = false;
      searchCountEl.textContent = '';
      highlightAllRenderedPages();
      return;
    }

    activeSearchQuery = trimmed;
    searchCountEl.textContent = 'Searching…';

    for (let p = 1; p <= numPages; p++) {
      if (signal.aborted || !dlg.open) return;
      searchCountEl.textContent = `Searching… ${p}/${numPages}`;
      if (!cachedTextContent.has(p)) {
        try {
          const pg = await pdfDoc.getPage(p);
          const tc = await pg.getTextContent();
          cachedTextContent.set(p, tc);
        } catch {}
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (signal.aborted || !dlg.open) return;

    const pagesMap = {};
    cachedTextContent.forEach((tc, p) => { pagesMap[p] = tc?.items || []; });
    const result = (typeof PdfUtil !== 'undefined')
      ? PdfUtil.searchDocument(pagesMap, trimmed, 2000)
      : { total: 0, capped: false, matches: [] };

    currentMatches = result.matches;
    isSearchCapped = result.capped;
    activeMatchIndex = currentMatches.length > 0 ? 0 : -1;

    if (currentMatches.length === 0) {
      searchCountEl.textContent = 'No matches';
    } else {
      searchCountEl.textContent = `1 of ${isSearchCapped ? '2,000+' : currentMatches.length}`;
    }

    highlightAllRenderedPages();
    if (currentMatches.length > 0) {
      goToMatch(0);
    }
  }

  function goToMatch(idx) {
    if (currentMatches.length === 0) return;
    activeMatchIndex = (idx + currentMatches.length) % currentMatches.length;
    const match = currentMatches[activeMatchIndex];
    searchCountEl.textContent = `${activeMatchIndex + 1} of ${isSearchCapped ? '2,000+' : currentMatches.length}`;

    const targetPage = match.page;
    const targetWrapper = pageWrappers[targetPage - 1];
    if (targetWrapper) {
      targetWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    highlightAllRenderedPages();
  }

  function openSearch() {
    searchBar.style.display = 'flex';
    searchInput.focus();
    searchInput.select();
  }

  function closeSearch() {
    searchBar.style.display = 'none';
    searchInput.value = '';
    performSearch('');
  }

  searchBtn.onclick = () => {
    if (searchBar.style.display === 'none') {
      openSearch();
    } else {
      closeSearch();
    }
  };

  closeSearchBtn.onclick = closeSearch;
  prevMatchBtn.onclick = () => goToMatch(activeMatchIndex - 1);
  nextMatchBtn.onclick = () => goToMatch(activeMatchIndex + 1);

  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      performSearch(searchInput.value);
    }, 200);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        goToMatch(activeMatchIndex - 1);
      } else {
        goToMatch(activeMatchIndex + 1);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  });

  function onKeyDown(e) {
    if (!dlg.open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === 'Escape') {
      if (searchBar.style.display !== 'none') {
        e.preventDefault();
        closeSearch();
        return;
      }
    }
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      scrollToPage(currentPage + 1);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      scrollToPage(currentPage - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      scrollToPage(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      scrollToPage(numPages);
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyZoom(currentZoom * 1.25);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      applyZoom(currentZoom / 1.25);
    } else if (e.key === '0') {
      e.preventDefault();
      applyZoom(1.0);
    }
  }

  if (!dlg.open || abortCtrl.signal.aborted) return;
  onKeyDownFn = onKeyDown;
  onResizeFn = onResize;
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  dlg.addEventListener('close', () => {
    renderObserver.disconnect();
  });
}

const openPdfViewer = openPdfReader;

async function openTextViewer(project, path, meta) {
  const dlg = openViewer(meta.name);
  const body = $('.viewer-body', dlg);
  body.innerHTML = '<h2>' + esc(meta.name) + '</h2><p class="lede">Loading file…</p>';

  let rawText = '';
  let isTruncated = false;
  try {
    const res = await api(`/projects/${encodeURIComponent(project)}/files/content?path=${encodeURIComponent(path)}&download=0`);
    isTruncated = res.headers.get('X-Truncated') === '1';
    const blob = await res.blob();
    rawText = await blob.text();
  } catch (e) {
    dlg.close();
    return handleErr(e);
  }

  const folderPath = path.includes('/') ? path.substring(0, path.lastIndexOf('/')) : '';
  let viewMode;
  if (meta.kind === 'markdown') {
    viewMode = LS.get('ag_file_pref_markdown') || 'rendered';
  } else if (meta.kind === 'csv') {
    viewMode = LS.get('ag_file_pref_csv') || 'table';
  } else {
    viewMode = 'text';
  }
  let wrapMode = LS.get('ag_file_wrap') === '1';
  let fontSize = parseFloat(LS.get('ag_file_font_size') || '13');
  if (isNaN(fontSize) || fontSize < 9 || fontSize > 24) fontSize = 13;

  function renderViewer() {
    body.innerHTML = '';

    const topBar = document.createElement('div');
    topBar.className = 'viewer-top';

    const topLeft = document.createElement('div');
    topLeft.className = 'viewer-top-left';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn secondary icon-btn';
    backBtn.setAttribute('aria-label', 'Back to folder');
    backBtn.innerHTML = icon('back');
    backBtn.onclick = () => { dlg.close(); openFiles(folderPath); };
    topLeft.appendChild(backBtn);

    const titleEl = document.createElement('span');
    titleEl.className = 'viewer-title';
    titleEl.textContent = meta.name;
    topLeft.appendChild(titleEl);
    topBar.appendChild(topLeft);

    const controls = document.createElement('div');
    controls.className = 'viewer-controls';

    if (meta.kind === 'markdown') {
      const modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.className = 'btn secondary viewer-toggle-btn';
      modeBtn.textContent = viewMode === 'rendered' ? 'Source' : 'Rendered';
      modeBtn.onclick = () => {
        viewMode = viewMode === 'rendered' ? 'text' : 'rendered';
        LS.set('ag_file_pref_markdown', viewMode);
        renderViewer();
      };
      controls.appendChild(modeBtn);
    } else if (meta.kind === 'csv') {
      const modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.className = 'btn secondary viewer-toggle-btn';
      modeBtn.textContent = viewMode === 'table' ? 'Source' : 'Table';
      modeBtn.onclick = () => {
        viewMode = viewMode === 'table' ? 'text' : 'table';
        LS.set('ag_file_pref_csv', viewMode);
        renderViewer();
      };
      controls.appendChild(modeBtn);
    }

    if (viewMode === 'text') {
      const wrapBtn = document.createElement('button');
      wrapBtn.type = 'button';
      wrapBtn.className = 'btn secondary viewer-toggle-btn';
      wrapBtn.textContent = wrapMode ? 'No wrap' : 'Wrap';
      wrapBtn.onclick = () => {
        wrapMode = !wrapMode;
        LS.set('ag_file_wrap', wrapMode ? '1' : '0');
        renderViewer();
      };
      controls.appendChild(wrapBtn);

      const fontDown = document.createElement('button');
      fontDown.type = 'button';
      fontDown.className = 'btn secondary viewer-toggle-btn';
      fontDown.textContent = 'A-';
      fontDown.onclick = () => {
        fontSize = Math.max(9, fontSize - 1);
        LS.set('ag_file_font_size', fontSize);
        const codeBox = $('.code-viewer-body', body);
        if (codeBox) codeBox.style.fontSize = `${fontSize}px`;
      };
      controls.appendChild(fontDown);

      const fontUp = document.createElement('button');
      fontUp.type = 'button';
      fontUp.className = 'btn secondary viewer-toggle-btn';
      fontUp.textContent = 'A+';
      fontUp.onclick = () => {
        fontSize = Math.min(24, fontSize + 1);
        LS.set('ag_file_font_size', fontSize);
        const codeBox = $('.code-viewer-body', body);
        if (codeBox) codeBox.style.fontSize = `${fontSize}px`;
      };
      controls.appendChild(fontUp);
    }

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'btn secondary icon-btn';
    moreBtn.setAttribute('aria-label', 'File options');
    moreBtn.innerHTML = icon('more');
    moreBtn.onclick = (e) => {
      openMenu(e.currentTarget, [
        {
        icon: 'download',
        label: 'Download / Share',
        run: async () => {
          if (pdfDoc) {
            try {
              const bytes = await pdfDoc.getData();
              await deliverBlob(new Blob([bytes], { type: 'application/pdf' }), meta.name);
              return;
            } catch {}
          }
          return saveFile(project, path, meta.name, moreBtn);
        },
      },
        { icon: 'copy', label: 'Copy path', run: async () => { await copyText(path); toast('Path copied'); } },
        { icon: 'copy', label: 'Copy contents', run: async () => { await copyText(rawText); toast('Contents copied'); } },
      ]);
    };
    controls.appendChild(moreBtn);
    topBar.appendChild(controls);
    body.appendChild(topBar);

    if (isTruncated) {
      const truncBanner = document.createElement('div');
      truncBanner.className = 'files-notice';
      truncBanner.style.display = 'flex';
      truncBanner.style.justifyContent = 'space-between';
      truncBanner.style.alignItems = 'center';
      truncBanner.innerHTML = `<span>Showing the first 1 MB.</span>`;
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn secondary';
      dlBtn.style.minHeight = '32px';
      dlBtn.style.padding = '2px 8px';
      dlBtn.textContent = 'Download full file';
      dlBtn.onclick = () => saveFile(project, path, meta.name, dlBtn);
      truncBanner.appendChild(dlBtn);
      body.appendChild(truncBanner);
    }

    if (viewMode === 'rendered' && meta.kind === 'markdown') {
      const mdBox = document.createElement('div');
      mdBox.className = 'markdown-preview-box';
      mdBox.innerHTML = Markdown.render(rawText);
      body.appendChild(mdBox);
    } else if (viewMode === 'table' && meta.kind === 'csv') {
      const csvBox = document.createElement('div');
      csvBox.className = 'csv-box';
      const rows = FilesUtil.parseCSV(rawText);
      if (!rows.length) {
        csvBox.innerHTML = '<div class="files-empty">Empty CSV file</div>';
      } else {
        const table = document.createElement('table');
        table.className = 'csv-table';
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        const headerCols = rows[0];
        for (const col of headerCols) {
          const th = document.createElement('th');
          th.textContent = col;
          headerRow.appendChild(th);
        }
        thead.appendChild(headerRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        const dataRows = rows.slice(1, 501);
        for (const row of dataRows) {
          const tr = document.createElement('tr');
          for (let c = 0; c < headerCols.length; c++) {
            const td = document.createElement('td');
            td.textContent = row[c] != null ? row[c] : '';
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        csvBox.appendChild(table);

        if (rows.length > 501) {
          const moreNotice = document.createElement('div');
          moreNotice.className = 'files-notice';
          moreNotice.textContent = `Showing first 500 of ${rows.length - 1} rows.`;
          csvBox.appendChild(moreNotice);
        }
      }
      body.appendChild(csvBox);
    } else {
      let displayText = rawText;
      let jsonErrorNote = '';
      if (meta.kind === 'json') {
        if (isTruncated) {
          jsonErrorNote = '<div class="files-notice">Too large to format (first 1 MB shown as text)</div>';
        } else {
          try {
            displayText = JSON.stringify(JSON.parse(rawText), null, 2);
          } catch {
            jsonErrorNote = '<div class="files-notice">Not valid JSON</div>';
          }
        }
      }

      if (jsonErrorNote) {
        const errDiv = document.createElement('div');
        errDiv.innerHTML = jsonErrorNote;
        body.appendChild(errDiv);
      }

      const codeContainer = document.createElement('div');
      codeContainer.className = 'code-viewer-container';

      const findBar = document.createElement('div');
      findBar.className = 'find-bar';
      const findInput = document.createElement('input');
      findInput.type = 'search';
      findInput.placeholder = 'Find in file…';
      findInput.setAttribute('aria-label', 'Find in file');
      const findCount = document.createElement('span');
      findCount.className = 'find-count';
      const findPrevBtn = document.createElement('button');
      findPrevBtn.type = 'button';
      findPrevBtn.className = 'btn secondary icon-btn';
      findPrevBtn.setAttribute('aria-label', 'Previous match');
      findPrevBtn.textContent = '▲';
      const findNextBtn = document.createElement('button');
      findNextBtn.type = 'button';
      findNextBtn.className = 'btn secondary icon-btn';
      findNextBtn.setAttribute('aria-label', 'Next match');
      findNextBtn.textContent = '▼';
      findBar.appendChild(findInput);
      findBar.appendChild(findCount);
      findBar.appendChild(findPrevBtn);
      findBar.appendChild(findNextBtn);
      codeContainer.appendChild(findBar);

      const codeBody = document.createElement('div');
      codeBody.className = `code-viewer-body ${wrapMode ? 'wrap' : 'nowrap'}`;
      codeBody.style.fontSize = `${fontSize}px`;
      codeContainer.appendChild(codeBody);
      body.appendChild(codeContainer);

      const lines = displayText.split(/\r\n|\r|\n/);
      const chunks = FilesUtil.chunkLines(lines, 500);

      let lineOffset = 0;
      let renderedChunks = 0;
      const lineEls = [];
      function renderChunkSync(chunkIndex) {
        if (chunkIndex >= chunks.length || chunkIndex < renderedChunks) return;
        const currentChunk = chunks[chunkIndex];
        const frag = document.createDocumentFragment();
        for (let i = 0; i < currentChunk.length; i++) {
          const lineEl = document.createElement('div');
          lineEl.className = 'code-line';

          const numEl = document.createElement('span');
          numEl.className = 'code-line-num';
          numEl.textContent = String(lineOffset + i + 1);

          const textEl = document.createElement('span');
          textEl.className = 'code-line-text';
          textEl.textContent = currentChunk[i] || ' ';

          lineEl.appendChild(numEl);
          lineEl.appendChild(textEl);
          frag.appendChild(lineEl);
          lineEls.push(textEl);
        }
        codeBody.appendChild(frag);
        lineOffset += currentChunk.length;
        renderedChunks = chunkIndex + 1;
      }

      function renderChunkAsync(chunkIndex) {
        if (chunkIndex >= chunks.length) return;
        renderChunkSync(chunkIndex);
        if (chunkIndex + 1 < chunks.length) {
          requestAnimationFrame(() => renderChunkAsync(renderedChunks));
        }
      }
      renderChunkAsync(0);

      function ensureLineRendered(lineIdx) {
        const targetChunk = Math.floor(lineIdx / 500);
        while (renderedChunks <= targetChunk && renderedChunks < chunks.length) {
          renderChunkSync(renderedChunks);
        }
      }

      let allMatches = [];
      let curMatchIdx = -1;
      let curQuery = '';

      function applyMatchHighlight() {
        $$('mark.search-match', codeBody).forEach((m) => {
          const parent = m.parentNode;
          if (parent) {
            parent.replaceChild(document.createTextNode(m.textContent), m);
            parent.normalize();
          }
        });
        if (!curQuery || allMatches.length === 0) return;
        const active = curMatchIdx >= 0 ? allMatches[curMatchIdx] : null;
        if (active) ensureLineRendered(active.lineIdx);

        const byLine = new Map();
        for (let i = 0; i < allMatches.length; i++) {
          const m = allMatches[i];
          if (m.lineIdx >= lineEls.length) continue;
          if (!byLine.has(m.lineIdx)) byLine.set(m.lineIdx, []);
          byLine.get(m.lineIdx).push({ ...m, isCur: i === curMatchIdx });
        }
        let activeMarkEl = null;
        byLine.forEach((lineMatches, lIdx) => {
          const tNode = lineEls[lIdx];
          const original = lines[lIdx] || ' ';
          tNode.textContent = '';
          let lastIdx = 0;
          for (const m of lineMatches) {
            if (m.startCol > lastIdx) {
              tNode.appendChild(document.createTextNode(original.substring(lastIdx, m.startCol)));
            }
            const mark = document.createElement('mark');
            mark.className = `search-match${m.isCur ? ' current' : ''}`;
            mark.textContent = original.substring(m.startCol, m.endCol);
            tNode.appendChild(mark);
            if (m.isCur) activeMarkEl = mark;
            lastIdx = m.endCol;
          }
          if (lastIdx < original.length) {
            tNode.appendChild(document.createTextNode(original.substring(lastIdx)));
          }
        });
        if (activeMarkEl) {
          activeMarkEl.scrollIntoView({ block: 'center', inline: 'nearest' });
        }
      }

      function jumpMatch(delta) {
        if (!allMatches.length) return;
        curMatchIdx = (curMatchIdx + delta + allMatches.length) % allMatches.length;
        findCount.textContent = `${curMatchIdx + 1} / ${allMatches.length}`;
        applyMatchHighlight();
      }

      findPrevBtn.onclick = () => jumpMatch(-1);
      findNextBtn.onclick = () => jumpMatch(1);

      findInput.oninput = () => {
        const query = findInput.value;
        curQuery = query;
        allMatches = [];
        curMatchIdx = -1;
        if (!query) {
          findCount.textContent = '';
          applyMatchHighlight();
          return;
        }
        const lowerQ = query.toLowerCase();
        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          const lowerLine = lines[lIdx].toLowerCase();
          let pos = lowerLine.indexOf(lowerQ, 0);
          while (pos !== -1) {
            allMatches.push({ lineIdx: lIdx, startCol: pos, endCol: pos + query.length });
            pos = lowerLine.indexOf(lowerQ, pos + query.length);
          }
        }
        if (allMatches.length === 0) {
          findCount.textContent = '0 matches';
          applyMatchHighlight();
        } else {
          curMatchIdx = 0;
          findCount.textContent = `1 / ${allMatches.length}`;
          applyMatchHighlight();
        }
      };
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn secondary';
    closeBtn.textContent = 'Close';
    closeBtn.onclick = () => dlg.close();
    actions.appendChild(closeBtn);
    body.appendChild(actions);
  }

  renderViewer();
}

async function openFileMetadata(project, path, preloadedMeta) {
  const dlg = openViewer('File details');
  const body = $('.viewer-body', dlg);
  body.innerHTML = '<h2>File details</h2><p class="lede">Loading…</p>';
  try {
    const meta = preloadedMeta || await getJSON(`/projects/${encodeURIComponent(project)}/files/meta?path=${encodeURIComponent(path)}`);
    const iconName = meta.kind === 'image' ? 'image' : meta.kind === 'pdf' ? 'pdf' : (meta.kind === 'text' || meta.kind === 'markdown' || meta.kind === 'json' || meta.kind === 'csv') ? 'code' : 'file';
    body.innerHTML = `
      <div class="file-card">
        <div class="file-card-icon">${icon(iconName)}</div>
        <h2 class="file-card-name">${esc(meta.name)}</h2>
        <div class="file-card-meta">
          <span>${esc(FilesUtil.humanSize(meta.size))}</span> ·
          <span>${esc(meta.kind)}</span> ·
          <span>Modified ${esc(FilesUtil.ago(meta.mtime))}</span>
        </div>
        <div class="file-card-actions">
          <button type="button" class="btn primary" id="btn-file-dl">${icon('download')} Download</button>
          <button type="button" class="btn secondary" id="btn-file-close">Close</button>
        </div>
      </div>
    `;
    $('#btn-file-dl', body).onclick = (e) => saveFile(project, path, meta.name, e.currentTarget);
    $('#btn-file-close', body).onclick = () => dlg.close();
  } catch (e) {
    if (dlg.open) showSheetError($('#sbody', dlg), e, openSchedules);
  }
}

async function openFolderPicker(opts = {}) {
  const title = opts.title || 'Open folder';
  const dlg = openSheet(`<h2>${esc(title)}</h2><p class="lede">Choose any folder on this computer to set the project scope.</p><div id="fb-body">${sheetSpinnerHtml()}</div><div class="actions"><button class="btn secondary" type="button" data-close>Cancel</button></div>`, title);
  dlg.classList.add('wide');
  const closeInit = $('[data-close]', dlg);
  if (closeInit) closeInit.onclick = () => dlg.close();

  const body = $('#fb-body', dlg);
  let roots = [];
  let currentData = null;
  let showHidden = false;
  let filterQuery = '';

  async function loadRoots() {
    try {
      const res = await getJSON('/fs/roots');
      roots = res.roots || [];
      return res.default || '';
    } catch {
      return '';
    }
  }

  async function browse(targetPath, allowFallback = false) {
    body.innerHTML = sheetSpinnerHtml('Opening folder…');
    let data;
    try {
      const qs = `?path=${encodeURIComponent(targetPath || '')}&show_hidden=${showHidden ? 1 : 0}`;
      data = await getJSON('/fs/list' + qs);
    } catch (e) {
      if (allowFallback && targetPath) {
        return browse('', false);
      }
      if (!dlg.open) return;
      showSheetError(body, e, () => browse(targetPath, allowFallback));
      return;
    }
    if (!dlg.open) return;
    currentData = data;
    renderPicker();
  }

  function renderPicker() {
    if (!currentData || !dlg.open) return;
    const q = filterQuery.trim().toLowerCase();
    const entries = (currentData.entries || []).filter((it) => !q || it.name.toLowerCase().includes(q));

    const rootsHtml = roots.length
      ? `<div class="fb-roots">${roots.map((r) => {
          const active = r.path === currentData.path ? ' is-active' : '';
          return `<button type="button" class="fb-root-pill${active}" data-root-path="${esc(r.path)}">${esc(r.label)}</button>`;
        }).join('')}</div>`
      : '';

    const crumbs = currentData.crumbs || [];
    const crumbsHtml = crumbs.map((c, idx) => {
      const isLast = idx === crumbs.length - 1;
      const btn = `<button type="button" class="crumb-btn" data-fb-path="${esc(c.path)}">${esc(c.label)}</button>`;
      return isLast ? btn : `${btn}<span class="crumb-sep">/</span>`;
    }).join('');

    const upBtnHtml = currentData.parent
      ? `<button type="button" class="btn secondary icon-btn" id="btn-fb-up" aria-label="Up one folder" title="Up one folder">${icon('back')}</button>`
      : '';

    const listHtml = entries.length
      ? entries.map((it) => {
          const badges = [
            it.is_git ? '<span class="fb-badge fb-badge-git">git</span>' : '',
            it.existing_project ? `<span class="fb-badge fb-badge-open">${esc(it.existing_project)}</span>` : '',
          ].filter(Boolean).join('');
          return `
            <button type="button" class="file-row fb-dir-row" data-dir-path="${esc(it.path)}">
              ${icon('folder')}
              <div class="file-row-info">
                <span class="file-row-name">${esc(it.name)}</span>
              </div>
              ${badges ? `<span class="fb-badges">${badges}</span>` : ''}
              ${icon('chevRight')}
            </button>`;
        }).join('')
      : `<div class="files-empty">${q ? 'No matching subfolders' : 'No subfolders here'}</div>`;

    const truncHtml = currentData.truncated
      ? '<div class="files-notice files-notice-truncated">Showing first 1,000 subfolders; use filter or type path.</div>'
      : '';

    const actionLabel = currentData.existing_project
      ? `Use “${currentData.existing_project}”`
      : `Open “${currentData.name}”`;

    body.innerHTML = `
      <form class="fb-path-form" id="fb-path-form">
        <input type="text" class="fb-path-input" id="fb-path-input" value="${esc(currentData.path)}" placeholder="Paste or type folder path…" aria-label="Folder path" autocomplete="off" spellcheck="false">
        <button class="btn secondary" type="submit">Go</button>
      </form>
      ${rootsHtml}
      <div class="files-crumbs-bar">
        ${upBtnHtml}
        <div class="files-crumbs">${crumbsHtml}</div>
        <button type="button" class="btn secondary icon-btn" id="btn-fb-mkdir" aria-label="New folder here" title="New folder">${icon('folderPlus')}</button>
        <button type="button" class="btn secondary icon-btn" id="btn-fb-hidden" aria-label="${showHidden ? 'Hide hidden folders' : 'Show hidden folders'}" title="${showHidden ? 'Hide dotfiles' : 'Show hidden folders'}">${icon('search')}</button>
      </div>
      <form class="files-mkdir" id="fb-mkdir-form" hidden>
        <input type="text" id="fb-mkdir-name" maxlength="200" placeholder="New folder name" aria-label="New folder name" autocomplete="off">
        <button class="btn" type="submit">Create</button>
        <button class="btn secondary" type="button" id="fb-mkdir-cancel">Cancel</button>
      </form>
      ${truncHtml}
      <input type="search" class="files-filter" id="fb-filter" placeholder="Filter folders…" value="${esc(filterQuery)}" aria-label="Filter folders">
      <div class="files-list fb-list">${listHtml}</div>
      <div class="fb-footer">
        <div class="fb-scope">
          <span class="fb-scope-label">Project scope</span>
          <code class="fb-scope-path">${esc(currentData.path)}</code>
        </div>
        <div class="actions">
          <button type="button" class="btn secondary" id="btn-fb-cancel">Cancel</button>
          <button type="button" class="btn primary" id="btn-fb-open">${esc(actionLabel)}</button>
        </div>
      </div>
    `;

    $('#fb-path-form', body).onsubmit = (e) => {
      e.preventDefault();
      const val = $('#fb-path-input', body).value.trim();
      if (!val) return;
      filterQuery = '';
      browse(val, false);
    };
    $$('[data-root-path]', body).forEach((b) => {
      b.onclick = () => {
        filterQuery = '';
        browse(b.dataset.rootPath, false);
      };
    });
    const upBtn = $('#btn-fb-up', body);
    if (upBtn) {
      upBtn.onclick = () => {
        filterQuery = '';
        browse(currentData.parent, false);
      };
    }
    $$('[data-fb-path]', body).forEach((b) => {
      b.onclick = () => {
        filterQuery = '';
        browse(b.dataset.fbPath, false);
      };
    });
    const mkdirForm = $('#fb-mkdir-form', body);
    const mkdirInput = $('#fb-mkdir-name', body);
    $('#btn-fb-mkdir', body).onclick = () => {
      mkdirForm.hidden = !mkdirForm.hidden;
      if (!mkdirForm.hidden) mkdirInput.focus();
    };
    $('#fb-mkdir-cancel', body).onclick = () => {
      mkdirForm.hidden = true;
      mkdirInput.value = '';
    };
    mkdirForm.onsubmit = async (e) => {
      e.preventDefault();
      const name = mkdirInput.value.trim();
      if (!name) return;
      try {
        const created = await postJSON('/fs/mkdir', { parent: currentData.path, name });
        filterQuery = '';
        toast('Folder created');
        browse(created.path, false);
      } catch (err) {
        handleErr(err);
      }
    };
    $('#btn-fb-hidden', body).onclick = () => {
      showHidden = !showHidden;
      browse(currentData.path, false);
    };
    const filterEl = $('#fb-filter', body);
    if (filterEl) {
      filterEl.oninput = (e) => {
        filterQuery = e.target.value;
        renderPicker();
        const nextFilter = $('#fb-filter', body);
        if (nextFilter) {
          nextFilter.focus();
          nextFilter.setSelectionRange(filterQuery.length, filterQuery.length);
        }
      };
    }
    $$('.fb-dir-row', body).forEach((row) => {
      row.onclick = () => {
        filterQuery = '';
        browse(row.dataset.dirPath, false);
      };
    });
    $('#btn-fb-cancel', body).onclick = () => dlg.close();
    const openBtn = $('#btn-fb-open', body);
    openBtn.onclick = async () => {
      openBtn.disabled = true;
      openBtn.setAttribute('aria-busy', 'true');
      try {
        const res = await postJSON('/projects/open', { path: currentData.path });
        if (state.info) {
          if (Array.isArray(res.projects)) state.info.projects = res.projects;
          if (res.project_paths) state.info.project_paths = res.project_paths;
        }
        dlg.close();
        if (opts.onSelect) opts.onSelect(res);
      } catch (err) {
        openBtn.disabled = false;
        openBtn.removeAttribute('aria-busy');
        handleErr(err);
      }
    };
  }

  const defaultRoot = await loadRoots();
  if (!dlg.open) return;
  const start = opts.initialPath || defaultRoot;
  await browse(start, !!opts.initialPath);
}

async function openFiles(initialPath, projectOverride) {
  const project = projectOverride || (cur && cur.chat && cur.chat.project);
  if (!project) return;
  let curPath = initialPath !== undefined ? initialPath : (state.fileDirs[project] || '');

  if (!pdfjsModule) {
    const prefetch = () => { loadPdfjs().catch(() => {}); };
    if (typeof requestIdleCallback !== 'undefined') requestIdleCallback(prefetch);
    else setTimeout(prefetch, 50);
  }

  const canWrite = !!(state.info && state.info.file_upload);
  const maxUploadMb = (state.info && state.info.file_upload_max_mb) || 200;
  const uploadStateMap = new Map();
  let sortPrefs = { by: 'name', dir: 'asc' };
  try {
    const rawSort = LS.get('ag_files_sort');
    if (rawSort) {
      const p = JSON.parse(rawSort);
      if (p && ['name', 'mtime', 'size'].includes(p.by)) sortPrefs.by = p.by;
      if (p && ['asc', 'desc'].includes(p.dir)) sortPrefs.dir = p.dir;
    }
  } catch {}
  let showHidden = LS.get('ag_files_hidden') === '1';

  const dlg = openSheet('<h2>Files</h2><p class="lede">Loading…</p>', 'Project files');
  dlg.classList.add('wide');
  const body = $('.sheet-body', dlg);

  function hasActiveUploads() {
    for (const u of uploadStateMap.values()) {
      if (u.state === 'uploading') return true;
    }
    return false;
  }

  dlg.addEventListener('close', () => {
    for (const u of uploadStateMap.values()) {
      if (u.xhr && u.state === 'uploading') {
        try { u.xhr.abort(); } catch {}
      }
    }
  });

  async function requestCloseFiles() {
    if (hasActiveUploads()) {
      const ok = await confirmSheet({
        title: 'Cancel uploads?',
        body: 'Uploads are still in progress. Closing will cancel them.',
        confirm: 'Cancel uploads',
        danger: true,
      });
      if (!ok) return;
    }
    dlg.close();
  }

  function insertPathInMessage(relPath) {
    const inp = $('#input');
    if (!inp) return;
    dlg.close();
    const snippet = '`' + relPath + '`';
    const start = typeof inp.selectionStart === 'number' ? inp.selectionStart : inp.value.length;
    const end = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : inp.value.length;
    const val = inp.value;
    inp.value = val.slice(0, start) + snippet + val.slice(end);
    const pos = start + snippet.length;
    inp.focus();
    try { inp.setSelectionRange(pos, pos); } catch {}
    inp.dispatchEvent(new Event('input'));
  }

  async function loadFolder(targetPath) {
    curPath = targetPath || '';
    state.fileDirs[project] = curPath;
    body.innerHTML = '<p class="lede">Loading folder…</p>';

    let data;
    try {
      data = await getJSON(`/projects/${encodeURIComponent(project)}/files?path=${encodeURIComponent(curPath)}&show_hidden=${showHidden ? 1 : 0}`);
    } catch (e) {
      dlg.close();
      return handleErr(e);
    }

    const allEntries = data.entries || [];
    let filterQuery = '';
    let projectSearchResults = null;
    let projectSearchTruncated = false;

    function sortedEntries(list) {
      const copy = [...list];
      const mult = sortPrefs.dir === 'desc' ? -1 : 1;
      copy.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
        if (sortPrefs.by === 'mtime') return ((a.mtime || 0) - (b.mtime || 0)) * mult || a.name.localeCompare(b.name);
        if (sortPrefs.by === 'size') return ((a.size || 0) - (b.size || 0)) * mult || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * mult;
      });
      return copy;
    }

    function renderUploadRowsHtml() {
      if (!uploadStateMap.size) return '';
      let html = '';
      for (const u of uploadStateMap.values()) {
        const cls = u.state === 'done' ? ' done' : (u.state === 'failed' ? ' failed' : '');
        html += `<div class="files-upload-row${cls}" data-upload="${esc(u.name)}"><span class="files-upload-name">${esc(u.name)}</span><progress max="1" value="${u.progress}"></progress><span class="files-upload-status">${esc(u.status)}</span></div>`;
      }
      return html;
    }

    function renderList() {
      const q = filterQuery.trim().toLowerCase();
      const filtered = sortedEntries(q ? allEntries.filter((e) => e.name.toLowerCase().includes(q)) : allEntries);

      const crumbsList = FilesUtil.crumbs(project, curPath);
      const crumbsHtml = crumbsList.map((c, idx) => {
        const isLast = idx === crumbsList.length - 1;
        const btn = `<button type="button" class="crumb-btn" data-path="${esc(c.path)}" aria-label="Folder ${esc(c.name)}">${esc(c.name)}</button>`;
        return isLast ? btn : `${btn}<span class="crumb-sep">/</span>`;
      }).join('');

      const parentPath = curPath.includes('/') ? curPath.substring(0, curPath.lastIndexOf('/')) : '';
      const backBtnHtml = curPath ? `<button type="button" class="btn secondary icon-btn" id="btn-folder-back" aria-label="Go up one folder">${icon('back')}</button>` : '';

      let recentHtml = '';
      let recentEntries = [];
      if (!curPath && !q) {
        try {
          const raw = LS.get('ag_recent_files');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              recentEntries = parsed.filter((x) => x && x.project === project && x.path);
            }
          }
        } catch (_) {}
      }

      if (recentEntries.length) {
        const recentRowsHtml = recentEntries.map((item) => `
          <button type="button" class="file-row recent-row" data-path="${esc(item.path)}" aria-label="Recent file ${esc(item.path)}">
            ${icon('file')}
            <div class="file-row-info">
              <span class="file-row-name">${esc(item.path)}</span>
              <span class="file-row-meta">${esc(FilesUtil.ago(item.time))}</span>
            </div>
          </button>
        `).join('');

        recentHtml = `
          <div class="files-recent-section">
            <div class="files-recent-header">
              <span class="files-section-title">Recent</span>
              <button type="button" class="text-btn" id="btn-clear-recent" aria-label="Clear recent files">Clear</button>
            </div>
            <div class="files-recent-list">${recentRowsHtml}</div>
          </div>
        `;
      }

      let listHtml = '';
      if (projectSearchResults !== null) {
        if (!projectSearchResults.length) {
          listHtml = `<div class="files-empty">No matching files in project</div>`;
        } else {
          listHtml = projectSearchResults.map((item) => `
            <div class="file-row-wrap">
              <button type="button" class="file-row search-result-row" data-path="${esc(item.path)}">
                ${icon('file')}
                <div class="file-row-info">
                  <span class="file-row-name">${esc(item.path)}</span>
                  <span class="file-row-meta">${esc(FilesUtil.humanSize(item.size))}, ${esc(FilesUtil.ago(item.mtime))}</span>
                </div>
              </button>
              ${cur && cur.chat ? `<button type="button" class="icon-btn file-insert-btn" data-insert-path="${esc(item.path)}" aria-label="Insert path in message" title="Insert path in message">${icon('plus')}</button>` : ''}
            </div>
          `).join('');
          if (projectSearchTruncated) {
            listHtml += `<div class="files-notice">Showing first results (search truncated).</div>`;
          }
        }
      } else if (!filtered.length) {
        listHtml = `<div class="files-empty">${q ? 'No matching files' : 'This folder is empty'}</div>`;
      } else {
        listHtml = filtered.map((item) => {
          const isDir = item.kind === 'dir';
          const iconName = isDir ? 'folder' : (item.type === 'image' ? 'image' : item.type === 'pdf' ? 'pdf' : (item.type === 'text' || item.type === 'markdown' || item.type === 'json' || item.type === 'csv') ? 'code' : 'file');
          const metaText = isDir ? '' : `${FilesUtil.humanSize(item.size)}, ${FilesUtil.ago(item.mtime)}`;
          const gitLetter = item.git || '';
          const gitCls = gitLetter === '?' ? 'git-U' : (gitLetter === '•' ? 'git-M' : `git-${gitLetter}`);
          const gitBadge = gitLetter ? `<span class="git-badge ${gitCls}">${esc(gitLetter)}</span>` : '';
          const fullItemPath = FilesUtil.joinPath(curPath, item.name);
          return `
            <div class="file-row-wrap">
              <button type="button" class="file-row" data-name="${esc(item.name)}" data-kind="${esc(item.kind)}" aria-label="${isDir ? 'Folder ' + esc(item.name) : 'File ' + esc(item.name)}">
                ${icon(iconName)}
                <div class="file-row-info">
                  <span class="file-row-name">${esc(item.name)}</span>
                  ${metaText ? `<span class="file-row-meta">${esc(metaText)}</span>` : ''}
                </div>
                ${gitBadge}
                ${isDir ? icon('chev') : ''}
              </button>
              ${!isDir && cur && cur.chat ? `<button type="button" class="icon-btn file-insert-btn" data-insert-path="${esc(fullItemPath)}" aria-label="Insert path in message" title="Insert path in message">${icon('plus')}</button>` : ''}
            </div>
          `;
        }).join('');
      }

      const searchWholeRow = q.length >= 2 && projectSearchResults === null
        ? `<button type="button" class="btn secondary" id="btn-search-whole-project" style="width:100%;margin-bottom:8px;">Search whole project for “${esc(filterQuery.trim())}”</button>`
        : '';

      const liveNotice = (cur && cur.live) ? `<div class="files-notice">Agent is working here, files may change</div>` : '';
      const truncationNotice = data.truncated ? `<div class="files-notice files-notice-truncated">Folder contains over 1,000 files. Showing first 1,000; use filter to find files.</div>` : '';

      body.innerHTML = `
        <div class="files-top">
          <div class="files-crumbs-bar">
            ${backBtnHtml}
            <div class="files-crumbs">${crumbsHtml}</div>
            ${canWrite ? `<button type="button" class="btn secondary icon-btn" id="btn-files-mkdir" aria-label="New folder here" title="New folder">${icon('folderPlus')}</button>
            <button type="button" class="btn secondary icon-btn" id="btn-files-upload" aria-label="Upload files here" title="Upload files here">${icon('upload')}</button>` : ''}
            <button type="button" class="btn secondary icon-btn" id="btn-files-sort" aria-label="Sort & view options" title="Sort & options">${icon('more')}</button>
            <button type="button" class="btn secondary icon-btn" id="btn-files-refresh" aria-label="Refresh folder">${icon('refresh')}</button>
          </div>
        </div>
        ${canWrite ? `<form class="files-mkdir" id="files-mkdir" hidden>
          <input type="text" id="files-mkdir-name" maxlength="200" placeholder="New folder name" aria-label="New folder name" autocomplete="off">
          <button class="btn" type="submit">Create</button>
          <button class="btn secondary" type="button" id="files-mkdir-cancel">Cancel</button>
        </form>
        <input type="file" id="files-upload-input" multiple hidden>
        <div class="files-uploads" id="files-uploads" aria-live="polite">${renderUploadRowsHtml()}</div>` : ''}
        ${liveNotice}
        ${truncationNotice}
        <input type="search" class="files-filter ${data.truncated ? 'prominent' : ''}" placeholder="Filter current folder…" value="${esc(filterQuery)}" aria-label="Filter current folder">
        ${searchWholeRow}
        ${recentHtml}
        <div class="files-list">${listHtml}</div>
        <div class="actions"><button class="btn secondary" type="button" id="btn-files-close">Close</button></div>
      `;

      if ($('#btn-folder-back', body)) {
        $('#btn-folder-back', body).onclick = () => loadFolder(parentPath);
      }
      const refreshBtn = $('#btn-files-refresh', body);
      if (refreshBtn) {
        refreshBtn.onclick = () => loadFolder(curPath);
      }
      const sortBtn = $('#btn-files-sort', body);
      if (sortBtn) {
        const setSort = (by) => {
          if (sortPrefs.by === by) sortPrefs.dir = sortPrefs.dir === 'asc' ? 'desc' : 'asc';
          else sortPrefs = { by, dir: by === 'name' ? 'asc' : 'desc' };
          LS.set('ag_files_sort', JSON.stringify(sortPrefs));
          renderList();
        };
        sortBtn.onclick = (e) => openMenu(e.currentTarget, [
          { icon: 'file', label: `Sort: Name ${sortPrefs.by === 'name' ? (sortPrefs.dir === 'asc' ? '↑' : '↓') : ''}`, run: () => setSort('name') },
          { icon: 'clock', label: `Sort: Modified ${sortPrefs.by === 'mtime' ? (sortPrefs.dir === 'asc' ? '↑' : '↓') : ''}`, run: () => setSort('mtime') },
          { icon: 'gauge', label: `Sort: Size ${sortPrefs.by === 'size' ? (sortPrefs.dir === 'asc' ? '↑' : '↓') : ''}`, run: () => setSort('size') },
          {
            icon: 'search',
            label: showHidden ? 'Hide dotfiles' : 'Show hidden files',
            run: () => {
              showHidden = !showHidden;
              LS.set('ag_files_hidden', showHidden ? '1' : '0');
              loadFolder(curPath);
            },
          },
        ]);
      }
      if (canWrite) wireWriteControls();
      $$('.crumb-btn', body).forEach((btn) => {
        btn.onclick = () => loadFolder(btn.dataset.path);
      });
      const clearRecentBtn = $('#btn-clear-recent', body);
      if (clearRecentBtn) {
        clearRecentBtn.onclick = () => {
          LS.del('ag_recent_files');
          renderList();
        };
      }
      $$('.recent-row', body).forEach((row) => {
        row.onclick = () => {
          openFileViewer(project, row.dataset.path);
        };
      });
      const filterInput = $('.files-filter', body);
      if (filterInput) {
        filterInput.oninput = (e) => {
          filterQuery = e.target.value;
          projectSearchResults = null;
          renderList();
          const newInput = $('.files-filter', body);
          if (newInput) {
            newInput.focus();
            newInput.setSelectionRange(filterQuery.length, filterQuery.length);
          }
        };
      }
      const searchWholeBtn = $('#btn-search-whole-project', body);
      if (searchWholeBtn) {
        searchWholeBtn.onclick = async () => {
          searchWholeBtn.disabled = true;
          searchWholeBtn.textContent = 'Searching…';
          try {
            const res = await getJSON(`/projects/${encodeURIComponent(project)}/files/search?q=${encodeURIComponent(filterQuery.trim())}`);
            projectSearchResults = res.results || [];
            projectSearchTruncated = !!res.truncated;
            renderList();
          } catch (err) {
            handleErr(err);
          }
        };
      }
      $$('.search-result-row', body).forEach((row) => {
        row.onclick = () => openFileViewer(project, row.dataset.path);
      });
      $$('.file-row:not(.recent-row):not(.search-result-row)', body).forEach((row) => {
        row.onclick = () => {
          const name = row.dataset.name;
          const kind = row.dataset.kind;
          const fullItemPath = FilesUtil.joinPath(curPath, name);
          if (kind === 'dir') {
            loadFolder(fullItemPath);
          } else {
            openFileViewer(project, fullItemPath);
          }
        };
      });
      $$('.file-insert-btn', body).forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          insertPathInMessage(btn.dataset.insertPath);
        };
      });
      $('#btn-files-close', body).onclick = requestCloseFiles;
    }

    async function promptOverwriteChoice(filename) {
      return new Promise((resolve) => {
        const html = `
          <h2>File already exists</h2>
          <p class="lede">“${esc(filename)}” already exists in this folder.</p>
          <div class="actions">
            <button type="button" class="btn secondary" data-choice="cancel">Cancel</button>
            <button type="button" class="btn secondary" data-choice="keep">Keep both</button>
            <button type="button" class="btn primary" data-choice="replace">Replace</button>
          </div>
        `;
        const askDlg = openSheet(html, 'File already exists');
        let chosen = 'cancel';
        $$('[data-choice]', askDlg).forEach((b) => {
          b.onclick = () => {
            chosen = b.dataset.choice;
            askDlg.close();
          };
        });
        askDlg.addEventListener('close', () => resolve(chosen));
      });
    }

    function wireWriteControls() {
      const form = $('#files-mkdir', body);
      const nameInput = $('#files-mkdir-name', body);
      $('#btn-files-mkdir', body).onclick = () => {
        form.hidden = !form.hidden;
        if (!form.hidden) nameInput.focus();
      };
      $('#files-mkdir-cancel', body).onclick = () => { form.hidden = true; nameInput.value = ''; };
      form.onsubmit = async (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return;
        try {
          const res = await postJSON(`/projects/${encodeURIComponent(project)}/files/mkdir`, { path: curPath, name });
          toast('Folder created');
          loadFolder(res.path);
        } catch (err) { handleErr(err); }
      };
      const picker = $('#files-upload-input', body);
      $('#btn-files-upload', body).onclick = () => picker.click();
      picker.onchange = async () => {
        const picked = Array.from(picker.files || []);
        picker.value = '';
        if (!picked.length) return;
        const dir = curPath;
        let ok = 0;

        function syncUploadRow(u) {
          const box = $('#files-uploads', body);
          if (!box) return;
          box.innerHTML = renderUploadRowsHtml();
        }

        for (const file of picked) {
          const u = { name: file.name, progress: 0, status: FilesUtil.humanSize(file.size), state: 'uploading', xhr: null };
          uploadStateMap.set(file.name, u);
          syncUploadRow(u);

          if (file.size > maxUploadMb * 1024 * 1024) {
            u.status = `Too big (max ${maxUploadMb} MB)`;
            u.state = 'failed';
            syncUploadRow(u);
            continue;
          }

          const doUpload = async (ovMode) => {
            const res = await uploadToProject(
              project,
              dir,
              file,
              (f) => {
                u.progress = f;
                u.status = `${Math.round(f * 100)}%`;
                const row = $(`.files-upload-row[data-upload="${CSS.escape(file.name)}"]`, body);
                if (row) {
                  const bar = $('progress', row);
                  const stEl = $('.files-upload-status', row);
                  if (bar) bar.value = f;
                  if (stEl) stEl.textContent = u.status;
                }
              },
              { overwrite: ovMode, onXhr: (x) => { u.xhr = x; } },
            );
            u.progress = 1;
            u.status = res.renamed ? `Saved as ${res.name}` : 'Done';
            u.state = 'done';
            syncUploadRow(u);
            ok++;
          };

          try {
            await doUpload('ask');
          } catch (err) {
            if (err && err.exists) {
              const choice = await promptOverwriteChoice(file.name);
              if (choice === 'replace' || choice === 'keep') {
                try {
                  await doUpload(choice === 'replace' ? '1' : '0');
                } catch (err2) {
                  if (err2 instanceof AuthError) return handleErr(err2);
                  u.status = err2.message || 'Failed';
                  u.state = 'failed';
                  syncUploadRow(u);
                }
              } else {
                uploadStateMap.delete(file.name);
                syncUploadRow(u);
              }
            } else {
              if (err instanceof AuthError) return handleErr(err);
              u.status = err.message || 'Failed';
              u.state = 'failed';
              syncUploadRow(u);
            }
          }
        }
        if (ok) {
          toast(ok === 1 ? 'File uploaded' : `${ok} files uploaded`);
          if (curPath === dir) await loadFolder(dir);
        }
      };
    }

    renderList();
  }

  await loadFolder(curPath);
}

async function exportChat() {
  if (!cur) return;
  try {
    const r = await api('/chats/' + cur.chat.id + '/export');
    const blob = await r.blob();
    const cd = r.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="([^"]+)"/);
    const fname = m ? m[1] : 'chat.md';
    await deliverBlob(blob, fname);
  } catch (e) { handleErr(e); }
}

/* Deleting a chat is undoable: it leaves the screen at once, and the DELETE request goes out only after the
   Undo toast has had its time. Leaving the page sends any waiting deletes right away (keepalive). */
const CHAT_UNDO_MS = 8000;
const pendingChatDeletes = new Map();   // chat id -> { timer, commit }
function sendChatDelete(id, keepalive = false) {
  const unlock = sessionStorage.getItem('ag_unlock');
  if (keepalive) {
    return fetch('/api/chats/' + id, {
      method: 'DELETE',
      keepalive: true,
      headers: { Authorization: 'Bearer ' + token, ...(unlock ? { 'X-Unlock': unlock } : {}) },
    }).catch(() => {});
  }
  return api('/chats/' + id, { method: 'DELETE' });
}
function deleteChat(target) {
  const chat = target || (cur && cur.chat);
  if (!chat) return;
  const id = chat.id;
  if (pendingChatDeletes.has(id)) return;
  const wasOpen = !!(cur && cur.chat.id === id);
  const index = state.chats.findIndex((c) => c.id === id);
  const summary = index >= 0 ? state.chats[index] : chat;
  const restore = () => {
    if (!state.chats.some((c) => c.id === id)) {
      state.chats.splice(Math.min(Math.max(index, 0), state.chats.length), 0, summary);
    }
    renderList();
  };
  state.chats = state.chats.filter((c) => c.id !== id);
  if (state.chatCache) state.chatCache.delete(id);
  if (wasOpen) location.hash = '#/';
  renderList();

  const entry = {
    timer: null,
    async commit(keepalive = false) {
      clearTimeout(entry.timer);
      if (!pendingChatDeletes.has(id)) return;
      pendingChatDeletes.delete(id);
      try {
        await sendChatDelete(id, keepalive);
        delete state.drafts[id];
      } catch (e) {
        restore();
        if (e instanceof AuthError) return handleErr(e);
        toast(`Couldn’t delete the chat: ${e.message}`);
        return;
      }
      if (!keepalive) refreshList();
    },
  };
  entry.timer = setTimeout(() => entry.commit(), CHAT_UNDO_MS);
  pendingChatDeletes.set(id, entry);
  toast('Chat deleted', {
    actionLabel: 'Undo',
    duration: CHAT_UNDO_MS,
    onAction: () => {
      if (!pendingChatDeletes.has(id)) return;
      clearTimeout(entry.timer);
      pendingChatDeletes.delete(id);
      restore();
      if (wasOpen) location.hash = '#/c/' + id;
      toast('Chat restored');
    },
  });
}
addEventListener('pagehide', () => {
  for (const entry of [...pendingChatDeletes.values()]) entry.commit(true);
});



/* ---- rendering ---- */
function toolArg(input) {
  input = input || {};
  return input.command || input.CommandLine || input.file_path || input.path || input.pattern || input.url || input.query || input.description
    || (Object.keys(input).length ? JSON.stringify(input) : '');
}

function assistantHTML(events, live, noSpinner) {
  const blocks = [], toolById = {}, approvalById = {}, subToolCounts = {};
  const subUtil = window.SubagentsUtil || (typeof SubagentsUtil !== 'undefined' ? SubagentsUtil : null);
  let foot = '', denials = [];
  for (const ev of events) {
    if (ev.type === 'text') {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'text') last.text += ev.text; else blocks.push({ kind: 'text', text: ev.text });
    } else if (ev.type === 'tool_use') {
      const isSub = !!(subUtil && subUtil.isSubagentTool(ev.name, ev.input));
      const b = { kind: 'tool', id: String(ev.id), name: ev.name, arg: toolArg(ev.input), result: null, isSubagent: isSub, input: ev.input || {} };
      toolById[ev.id] = b; blocks.push(b);
    } else if (ev.type === 'tool_result') {
      if (toolById[ev.id]) toolById[ev.id].result = ev;
    } else if (ev.type === 'subagent_tool_use') {
      const pid = String(ev.parent_id || '');
      if (pid) subToolCounts[pid] = (subToolCounts[pid] || 0) + 1;
    } else if (ev.type === 'subagent_tool_result') {
      // Nested subagent tool results are displayed inside the Subagents Map inspector.
    } else if (ev.type === 'approval') {
      const cmd = ev.command != null ? String(ev.command) : (toolArg(ev.input) || '');
      const b = {
        kind: 'approval',
        id: String(ev.id),
        tool: ev.tool || 'Command',
        command: cmd,
        description: ev.description || '',
        input: (ev.input && typeof ev.input === 'object') ? ev.input : {},
        truncated: !!ev.truncated,
        result: null,
      };
      approvalById[ev.id] = b; blocks.push(b);
    } else if (ev.type === 'approval_result') {
      if (approvalById[ev.id]) {
        approvalById[ev.id].result = ev;
        pendingApprovals.delete(String(ev.id));
      }
    } else if (ev.type === 'done') {
      const bits = [];
      if (ev.stopped) bits.push('Stopped');
      if (ev.duration_ms) bits.push((ev.duration_ms / 1000).toFixed(1) + 's');
      foot = bits.join(' · ');
      denials = [...new Set(ev.denials || [])];
      const hasText = blocks.some((b) => b.kind === 'text');
      if (ev.is_error && ev.result && !(hasText && (ev.result === 'ERROR' || ev.result === 'FAILED'))) {
        blocks.push({ kind: 'error', text: ev.result, action: ev.action });
      }
    } else if (ev.type === 'error') {
      blocks.push({ kind: 'error', text: ev.message, action: ev.action });
    }
  }
  let html = blocks.map((b) => {
    if (b.kind === 'text') return Markdown.render(b.text);
    if (b.kind === 'error') {
      const actionHtml = b.action === 'change_model'
        ? `<div class="err-actions"><button class="btn secondary sm" type="button" data-action="change_model">Change model</button></div>`
        : '';
      return `<div class="errbox">${icon('warn')}<div><span>${esc(b.text)}</span>${actionHtml}</div></div>`;
    }
    if (b.kind === 'approval') {
      let statusHtml = '';
      if (!b.result) {
        if (live) {
          const isPending = pendingApprovals.has(b.id);
          statusHtml = `<div class="approval-actions"><button class="btn" type="button" data-approve="${esc(b.id)}" data-allow="1"${isPending ? ' disabled' : ''}>Allow</button><button class="btn secondary" type="button" data-approve="${esc(b.id)}" data-allow="0"${isPending ? ' disabled' : ''}>Deny</button></div>`;
        } else {
          statusHtml = '<div class="approval-status foot">Stopped</div>';
        }
      } else {
        let label = 'Denied';
        if (b.result.allow) {
          label = b.result.by === 'notification' ? 'Allowed from notification' : 'Allowed';
        } else if (b.result.by === 'notification') {
          label = 'Denied from notification';
        } else if (b.result.by === 'timeout') {
          label = 'No answer in time, so it was denied';
        } else if (b.result.by === 'stopped') {
          label = 'Stopped';
        }
        statusHtml = `<div class="approval-status foot">${esc(label)}</div>`;
      }

      const descHtml = b.description ? `<p class="approval-desc">${esc(b.description)}</p>` : '';

      let cmdHtml = '';
      if (b.command) {
        const lines = b.command.split('\n');
        const lineCount = lines.length;
        const needsClamp = lineCount > 6 || b.command.length > 400;
        const isExpanded = state.expandedApprovals && state.expandedApprovals.has(b.id);
        const clampedCls = (needsClamp && !isExpanded) ? ' clamped' : '';
        const showAllBtn = (needsClamp && !isExpanded)
          ? `<button class="approval-expand" type="button" data-approval-expand="${esc(b.id)}">… Show all (${lineCount} lines)</button>`
          : '';
        const headHtml = `<div class="approval-cmd-head"><span class="tool-name"><span class="ic">${icon('term')}</span>$ ${esc(b.tool)}</span><button class="btn secondary sm approval-copy" type="button" aria-label="Copy command" data-approval-copy>Copy</button></div>`;
        cmdHtml = `<div class="approval-cmd-box">${headHtml}<pre class="approval-cmd${clampedCls}"><code>${esc(b.command)}</code></pre>${showAllBtn}</div>`;
      }

      const isFileEdit = /^(edit|multiedit|write)$/i.test(b.tool);
      const filePath = b.input.file_path || b.input.path || '';
      const fileHtml = (isFileEdit && filePath) ? `<div class="approval-file">File: <code>${esc(filePath)}</code></div>` : '';

      let diffLinesHtml = '';
      if (isFileEdit) {
        const tName = (b.tool || '').toLowerCase();
        if (tName === 'edit') {
          const oldLines = b.input.old_string ? String(b.input.old_string).split('\n') : [];
          const newLines = b.input.new_string ? String(b.input.new_string).split('\n') : [];
          const dls = [
            ...oldLines.map((l) => `<div class="dl del">- ${esc(l)}</div>`),
            ...newLines.map((l) => `<div class="dl add">+ ${esc(l)}</div>`),
          ];
          if (dls.length) diffLinesHtml = `<div class="diff-container diff-lines">${dls.join('')}</div>`;
        } else if (tName === 'multiedit') {
          const edits = Array.isArray(b.input.edits) ? b.input.edits : [];
          const dls = [];
          for (const ed of edits) {
            if (ed.old_string) String(ed.old_string).split('\n').forEach((l) => dls.push(`<div class="dl del">- ${esc(l)}</div>`));
            if (ed.new_string) String(ed.new_string).split('\n').forEach((l) => dls.push(`<div class="dl add">+ ${esc(l)}</div>`));
          }
          if (dls.length) diffLinesHtml = `<div class="diff-container diff-lines">${dls.join('')}</div>`;
        } else if (tName === 'write') {
          if (b.input.content) {
            const contentLines = String(b.input.content).split('\n');
            const first20 = contentLines.slice(0, 20);
            const dls = first20.map((l) => `<div class="dl add">+ ${esc(l)}</div>`);
            if (contentLines.length > 20) {
              dls.push(`<div class="dl meta">… (${contentLines.length - 20} more lines)</div>`);
            }
            diffLinesHtml = `<div class="diff-container diff-lines">${dls.join('')}</div>`;
          }
        }
      }

      const truncHtml = b.truncated ? '<p class="approval-note">Very long. The rest is cut off here; Deny if unsure.</p>' : '';

      const excludeKeys = new Set([
        'command', 'CommandLine', 'cmd', 'file_path', 'path', 'description', 'toolSummary',
        'old_string', 'new_string', 'content', 'edits'
      ]);
      const rest = {};
      for (const [k, v] of Object.entries(b.input || {})) {
        if (!excludeKeys.has(k)) rest[k] = v;
      }
      const detailsHtml = Object.keys(rest).length
        ? `<details class="approval-details"><summary>Details</summary><pre class="approval-details-json"><code>${esc(JSON.stringify(rest, null, 2))}</code></pre></details>`
        : '';

      return `<div class="approval" data-req-id="${esc(b.id)}"><div class="approval-title">Allow this?</div>${descHtml}${cmdHtml}${fileHtml}${diffLinesHtml}${truncHtml}${detailsHtml}${statusHtml}</div>`;
    }
    const status = !b.result ? '<span class="st"><span class="spin"></span></span>'
      : b.result.is_error ? `<span class="st err">${icon('x')}</span>` : `<span class="st">${icon('check')}</span>`;
    if (b.isSubagent) {
      const subCount = subToolCounts[b.id] || 0;
      const countPill = subCount ? `<span class="subagent-pill">${subCount} tool${subCount === 1 ? '' : 's'}</span>` : '';
      const mapBtn = `<button class="btn-sm subagent-map-link" type="button" data-open-subagents="${esc(b.id)}">Map</button>`;
      const head = `<span class="ic">${icon('network')}</span><span class="name">${esc(b.name)}</span><span class="arg">${esc(b.arg)}</span>${countPill}${mapBtn}${status}`;
      const preHtml = (b.result && b.result.text) ? `<pre>${esc(b.result.text)}</pre>` : '';
      return `<details class="tool tool-subagent" data-id="${esc(b.id)}"${state.openTools.has(b.id) ? ' open' : ''}><summary>${head}</summary>${preHtml}</details>`;
    }
    const head = `<span class="ic">${icon('term')}</span><span class="name">${esc(b.name)}</span><span class="arg">${esc(b.arg)}</span>${status}`;
    const preHtml = (b.result && b.result.text) ? `<pre>${esc(b.result.text)}</pre>` : '';
    return `<details class="tool" data-id="${esc(b.id)}"${state.openTools.has(b.id) ? ' open' : ''}><summary>${head}</summary>${preHtml}</details>`;
  }).join('');
  if (live && !noSpinner) {
    html += '<div class="status live-working"><span class="spin" aria-hidden="true"></span></div>';
  }
  if (!live && !html) html = '<p class="foot">No output.</p>';
  if (denials.length) {
    const canFull = state.info && state.info.modes.some((m) => m.id === 'full') && cur && cur.chat.mode !== 'full';
    html += `<div class="foot warn">${icon('warn')}<span>Needs approval, so it was blocked: ${esc(denials.join(', '))}.${canFull ? ' Start a new chat with Full access to let it run commands.' : ''}</span></div>`;
  }
  if (foot) html += `<div class="foot tnum">${esc(foot)}</div>`;
  return html;
}

function backgroundWaitHTML(tasks) {
  const list = (tasks || []).map((t) => (t && t.description) || 'a background task');
  const what = list.length === 1 ? list[0] : `${list.length} background tasks`;
  return `<span class="wait-text">Waiting for ${esc(what)}. You can keep chatting; it reports back when done.</span>`
    + '<button class="btn secondary sm" type="button" data-stop-background>Stop</button>';
}

function msgHTML(m) {
  if (m.role === 'user') {
    let attHtml = '';
    if (m.attachments && m.attachments.length) {
      attHtml = `<div class="msg-attachments">${m.attachments.map((a) => `<span class="msg-att-chip">${icon('clip')}${esc(a)}</span>`).join('')}</div>`;
    }
    return `<div class="msg user"><div class="bubble">${esc(m.text)}${attHtml}</div></div>`;
  }
  return `<div class="msg assistant"><div class="prose">${assistantHTML(m.events || [], false)}</div></div>`;
}

/* ---- sending + streaming ---- */
async function sendMessage(view) {
  if (!view) view = cur;
  if (!view || (view.live && !view.live.waiting) || view.sending) return;
  const followUp = !!view.live;              // the agent is idle but waiting on its background tasks
  if (view.uploading > 0) return;            // wait for attachments to finish uploading
  const input = $('#input');
  let text = input.value.trim();
  const pending = view.pending || [];
  const attachments = pending.filter((p) => !p.loading && p.name).map((p) => p.name);
  const labels = pending.filter((p) => !p.loading && p.name).map((p) => p.label || p.name);
  if (!text && !attachments.length) return;
  if (!text) text = 'See the attached files.';
  pending.forEach((p) => { if (p.url) URL.revokeObjectURL(p.url); });
  view.pending = [];
  const attRow = $('#attachments');
  if (attRow) { attRow.innerHTML = ''; attRow.hidden = true; }
  input.value = '';
  delete state.drafts[view.chat.id];
  autosize();

  const userMsg = { role: 'user', text, attachments: labels };
  view.chat.messages.push(userMsg);
  const slot = view.els.thread && view.els.thread.querySelector('.live-slot');
  if (followUp && slot) {
    // The live reply is still on screen; show the message after it.
    slot.insertAdjacentHTML('afterend', msgHTML(userMsg));
  } else if (slot) {
    const temp = document.createElement('div');
    temp.innerHTML = msgHTML(userMsg);
    while (temp.firstChild) slot.parentNode.insertBefore(temp.firstChild, slot);
  } else {
    view.renderThread();
  }
  view.scrollToEnd(true);

  // Same text and files as a failed send: reuse its key, so if that send did reach the computer it is not run twice.
  const sendSig = JSON.stringify([text, attachments]);
  if (!view.sendKey || view.sendKey.sig !== sendSig) view.sendKey = { sig: sendSig, key: newIdemKey() };
  view.sending = true;
  if (view.els.send) view.els.send.disabled = true;
  try {
    const body = attachments.length ? { text, attachments } : { text };
    await api(`/chats/${view.chat.id}/messages`, { method: 'POST', body: JSON.stringify(body), ...idemHeaders(view.sendKey.key) });
    view.sendKey = null;
    view.sending = false;
    if (view.els.send) view.els.send.disabled = false;
    if (followUp) {
      // The earlier reply was saved when the message went in: end its stream here and show the chat as saved.
      view.gen++;
      if (view.ctrl) { view.ctrl.abort(); view.ctrl = null; }
      view.live = null;
      try { view.chat = await getJSON('/chats/' + view.chat.id); } catch {}
      view.renderThread();
    }
    view.attach();
  } catch (e) {
    view.sending = false;
    if (view.els.send) view.els.send.disabled = false;
    if (e instanceof AuthError) return handleErr(e);
    toast(e.message);
    input.value = text;
    autosize();
    try { view.chat = await getJSON('/chats/' + view.chat.id); view.renderThread(); } catch {}
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) revalidateVisible();
});
window.addEventListener('focus', revalidateVisible);

/* ---- copy buttons on code blocks ---- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-md-copy]'); if (!b) return;
  const ok = await copyText(b.closest('.md-code').querySelector('code').textContent);
  b.textContent = ok ? 'Copied' : 'Copy failed'; b.classList.toggle('done', ok);
  setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600);
});

/* ---- stop an agent that is waiting on its background tasks ---- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-stop-background]');
  if (!b || !cur || !cur.live) return;
  b.disabled = true;
  cur.stop();
});

/* ---- approval copy button ---- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-approval-copy]');
  if (!b) return;
  const box = b.closest('.approval-cmd-box');
  const code = box ? box.querySelector('.approval-cmd code') : null;
  const ok = await copyText(code ? code.textContent : '');
  b.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { b.textContent = 'Copy'; }, 1600);
});

/* ---- approval expand button (Show all) ---- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-approval-expand]');
  if (!b) return;
  const id = b.dataset.approvalExpand;
  state.expandedApprovals.add(id);
  const box = b.closest('.approval-cmd-box');
  if (box) {
    const pre = box.querySelector('.approval-cmd');
    if (pre) pre.classList.remove('clamped');
    b.remove();
  }
});

/* ---- approval buttons (Allow / Deny) ---- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-approve]');
  if (!b || b.disabled) return;
  const reqId = b.dataset.approve;
  const allow = b.dataset.allow === '1';
  // Find the chat this card belongs to:
  const host = b.closest('[data-chat-id]');
  const chatId = host ? host.dataset.chatId : (cur && cur.chat && cur.chat.id);
  if (!chatId) return;

  pendingApprovals.add(reqId);
  const card = b.closest('.approval');
  const allBtns = card ? card.querySelectorAll('[data-approve]') : [b];
  allBtns.forEach((btn) => { btn.disabled = true; });

  try {
    await api(`/chats/${chatId}/approvals/${encodeURIComponent(reqId)}`, {
      method: 'POST',
      body: JSON.stringify({ allow }),
    });
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const notifs = await reg.getNotifications({ tag: `approval:${chatId}:${reqId}` });
        notifs.forEach((n) => n.close());
      } catch {}
    }
  } catch (err) {
    pendingApprovals.delete(reqId);
    allBtns.forEach((btn) => { btn.disabled = false; });
    toast(err.message || 'Approval failed');
  }
});

/* ---- action buttons (e.g. Change model) ---- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action="change_model"]');
  if (!b) return;
  openModelPicker();
});

/* ---- subagent map jump button inside tool card ---- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open-subagents]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  openSubagentsMap(b.dataset.openSubagents);
});

/* ---- tool collapse state ---- */
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d.matches || !d.matches('details.tool')) return;
  if (d.open) state.openTools.add(d.dataset.id);
  else state.openTools.delete(d.dataset.id);
}, true);

/* ---- keep composer and sheets above on-screen keyboard (iOS does not resize layout viewport) ---- */
if (window.visualViewport) {
  const vv = window.visualViewport;
  let lastH = null;
  let lastKh = null;
  let rafId = null;
  const sync = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      const vhVal = vv.scale === 1 ? Math.round(vv.height) + 'px' : '100dvh';
      const khVal = Math.max(0, Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0))) + 'px';
      if (vhVal !== lastH) {
        lastH = vhVal;
        document.documentElement.style.setProperty('--vh', vhVal);
        autosize();
      }
      if (khVal !== lastKh) {
        lastKh = khVal;
        document.documentElement.style.setProperty('--keyboard-h', khVal);
        if (cur && document.activeElement && document.activeElement.id === 'input') {
          setTimeout(() => { if (cur) cur.scrollToEnd(false); }, 50);
        }
      }
      if (vv.scale === 1 && vv.offsetTop) window.scrollTo(0, 0);
    });
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  sync();
}

/* ---- lock again when app has been hidden for longer than lockIdleMinutes ---- */
let appHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    appHiddenAt = Date.now();
  } else if (document.visibilityState === 'visible') {
    if (appHiddenAt > 0 && state.lockIdleMinutes) {
      const elapsedSec = (Date.now() - appHiddenAt) / 1000;
      if (elapsedSec >= state.lockIdleMinutes * 60) {
        sessionStorage.removeItem('ag_unlock');
        if (token) {
          fetch('/api/lock/lock', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }).catch(() => {});
        }
        if (state.lockEnabled) {
          promptUnlock();
        }
      }
    }
    appHiddenAt = 0;
  }
});

function updateSubagentsBadge(view) {
  const badge = $('#subagents-badge');
  const btn = $('#btn-subagents');
  if (!badge || !btn || !view || !view.chat) return;
  const subUtil = window.SubagentsUtil || (typeof SubagentsUtil !== 'undefined' ? SubagentsUtil : null);
  if (!subUtil) return;
  const g = subUtil.buildSubagentGraph(view.chat, view.live ? view.live.events : null);
  const total = g.stats.totalSubagents;
  const running = g.stats.runningCount;
  if (total > 0) {
    badge.hidden = false;
    badge.textContent = total > 99 ? '99+' : String(total);
    btn.classList.toggle('is-running', running > 0);
  } else {
    badge.hidden = true;
    badge.textContent = '';
    btn.classList.remove('is-running');
  }
}

/* xterm.js is ~0.5 MB, so it loads the first time a terminal opens rather than with the app. */
let xtermLoading = null;
function loadXterm() {
  if (window.Terminal && window.FitAddon) return Promise.resolve();
  if (xtermLoading) return xtermLoading;
  if (!document.querySelector('link[data-xterm-css]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/vendor/xterm/xterm.css';
    css.dataset.xtermCss = '1';
    document.head.appendChild(css);
  }
  const load = (src) => new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('Failed to load ' + src));
    document.head.appendChild(el);
  });
  xtermLoading = load('/vendor/xterm/xterm.js')
    .then(() => Promise.all([load('/vendor/xterm/addon-fit.js'), load('/vendor/xterm/addon-web-links.js').catch(() => {})]))
    .catch((e) => { xtermLoading = null; throw e; });
  return xtermLoading;
}

async function openTerminals(defaultProject = '') {
  if (state.info && state.info.terminals === false) {
    return toast('Terminals are disabled in config.json');
  }
  const tUtil = window.TerminalUtil || (typeof TerminalUtil !== 'undefined' ? TerminalUtil : null);
  const dlg = openViewer('Terminals');
  const body = $('.viewer-body', dlg);
  body.classList.add('term-viewer');

  body.innerHTML = `
    <header class="bar viewer-bar term-bar">
      <button type="button" class="icon-btn" id="btn-term-back" aria-label="Close terminals">${icon('back')}</button>
      <div class="term-tabs" role="tablist" aria-label="Terminal sessions"></div>
    </header>
    <div class="term-main" id="term-main"></div>`;
  $('#btn-term-back', dlg).onclick = () => dlg.close();

  const projects = (state.info && state.info.projects) || [];
  const cachedTerm = readCachedJSON('ag_cached_terminals', null);
  const cachedFavs = readCachedJSON('ag_cached_term_favorites', []);
  let shells = (cachedTerm && Array.isArray(cachedTerm.shells))
    ? cachedTerm.shells
    : ((state.info && state.info.terminal_shells) || []);
  let sessions = (cachedTerm && Array.isArray(cachedTerm.sessions)) ? cachedTerm.sessions : [];
  let favorites = Array.isArray(cachedFavs) ? cachedFavs : [];
  state.termFavorites = favorites;
  let activeId = sessions.length ? sessions[0].id : null;
  let showLauncher = sessions.length === 0;
  let selectedProject = (defaultProject && projects.includes(defaultProject))
    ? defaultProject
    : (cur && cur.chat && cur.chat.project && projects.includes(cur.chat.project) ? cur.chat.project : (projects[0] || ''));

  let streamCtrl = null;
  let streamConnectedId = null;
  let refreshFavSheet = null;
  const pendingTermDeletes = new Map();
  const pendingFavDeletes = new Map();

  function flushPendingDeletes(useKeepalive = false) {
    for (const [sid, entry] of pendingTermDeletes.entries()) {
      clearTimeout(entry.timer);
      pendingTermDeletes.delete(sid);
      entry.commit(useKeepalive);
    }
    for (const [fid, entry] of pendingFavDeletes.entries()) {
      clearTimeout(entry.timer);
      pendingFavDeletes.delete(fid);
      entry.commit(useKeepalive);
    }
  }

  function abortStream() {
    if (streamCtrl) {
      streamCtrl.abort();
      streamCtrl = null;
    }
    streamConnectedId = null;
  }

  function termLauncherSkeletonHtml() {
    const cards = Array.from({ length: 4 }, () => `
      <div class="term-shell-card is-skeleton" aria-hidden="true">
        <div class="term-shell-top"><span class="skel-block" style="width:46px;height:20px"></span><span class="skel-block" style="width:40px;height:14px"></span></div>
        <div class="skel-block" style="width:68%;height:18px;margin-top:4px"></div>
        <div class="skel-block" style="width:42%;height:12px"></div>
      </div>`).join('');
    return `<div class="term-launcher"><div class="term-launcher-head"><div><h2>Start a terminal</h2><p class="lede">Loading available shells…</p></div></div><div class="term-shell-grid">${cards}</div></div>`;
  }

  function activeSession() {
    return sessions.find((s) => s.id === activeId) || null;
  }

  function matchingFavorites(sess) {
    if (!tUtil) return favorites;
    return tUtil.filterFavorites(favorites, {
      scope: 'matching',
      shell: sess ? sess.shell : '',
      project: sess ? sess.project : selectedProject,
    });
  }

  async function spawnShell(shellId, project, idemKey = '') {
    const proj = project || selectedProject;
    if (!proj) {
      toast('Pick a project folder first');
      return null;
    }
    const key = idemKey || (tUtil ? tUtil.makeIdempotencyKey() : '');
    const created = await postJSON(
      '/terminals',
      { shell: shellId, project: proj },
      key ? { headers: { 'Idempotency-Key': key } } : {},
    );
    sessions.unshift(created);
    writeCachedJSON('ag_cached_terminals', { shells, sessions, ts: Date.now() });
    showLauncher = false;
    selectSession(created.id);
    return created;
  }

  async function runFavoriteCommand(fav) {
    if (!fav || !fav.command) return;
    let sess = activeSession();
    const targetProj = fav.project && projects.includes(fav.project) ? fav.project : selectedProject;
    if (!sess || showLauncher || (fav.shell && sess.shell !== fav.shell && shells.some((s) => s.id === fav.shell))) {
      const preferredShell = (fav.shell && shells.some((s) => s.id === fav.shell))
        ? fav.shell
        : ((shells.find((s) => s.id === 'powershell') || shells.find((s) => s.id === 'pwsh') || shells[0])?.id || '');
      if (!preferredShell) return toast('No terminal shell available');
      try {
        sess = await spawnShell(preferredShell, targetProj);
      } catch (e) {
        return handleErr(e);
      }
    }
    if (!sess || !sess.alive) {
      return toast('Terminal session is not running');
    }
    const payload = fav.command + (sess.pty ? '\r' : '\n');
    if (xt && xt.sid === sess.id) {
      if (!sess.pty) xt.term.write(fav.command + '\r\n');
      sendRaw(payload);
    } else {
      api(`/terminals/${encodeURIComponent(sess.id)}/input`, {
        method: 'POST',
        body: JSON.stringify({ data: payload }),
      }).catch(handleErr);
    }
    toast(`Ran: ${fav.label}`);
  }

  function renderFavoritesBar() {
    const bar = $('#term-favs-bar', dlg);
    if (!bar) return;
    const sess = activeSession();
    const list = matchingFavorites(sess).filter((f) => f.pinned !== false);
    const countEl = $('#term-fav-count', dlg);
    if (countEl) countEl.textContent = String(matchingFavorites(sess).length);

    if (!list.length) {
      bar.innerHTML = `<button type="button" class="term-fav-chip term-fav-add-chip" id="btn-term-fav-add-empty">${icon('star')}<span>Add favorite command…</span></button>`;
      const addBtn = $('#btn-term-fav-add-empty', bar);
      if (addBtn) addBtn.onclick = () => openFavoritesSheet();
      return;
    }

    bar.innerHTML = list.map((f) =>
      `<button type="button" class="term-fav-chip" data-run-fav="${esc(f.id)}" title="${esc(f.command)}">${icon('star')}<span>${esc(f.label)}</span></button>`
    ).join('') + `<button type="button" class="term-fav-chip term-fav-manage-chip" id="btn-term-fav-manage" title="Manage favorites">Manage</button>`;

    $$('[data-run-fav]', bar).forEach((btn) => {
      btn.onclick = () => {
        const fav = favorites.find((x) => x.id === btn.dataset.runFav);
        if (fav) runFavoriteCommand(fav);
      };
    });
    const mgBtn = $('#btn-term-fav-manage', bar);
    if (mgBtn) mgBtn.onclick = () => openFavoritesSheet();
  }

  function openRenameTabSheet(sess) {
    if (!sess) return;
    const rdlg = openSheet(`
      <form id="f-term-rename">
        <h2>Rename terminal</h2>
        <p class="lede">Give this ${esc(sess.label)} session a clear tab name.</p>
        <label for="term-rename-input">Title</label>
        <input id="term-rename-input" type="text" maxlength="80" value="${esc(sess.title)}" required>
        <div class="actions">
          <button type="button" class="btn secondary" data-close>Cancel</button>
          <button type="submit" class="btn" id="btn-term-rename-go">Save</button>
        </div>
      </form>`, 'Rename terminal');
    const rInp = $('#term-rename-input', rdlg);
    if (rInp) { rInp.focus(); rInp.select(); }
    $('#f-term-rename', rdlg).onsubmit = async (e) => {
      e.preventDefault();
      const nextTitle = (rInp.value || '').trim();
      if (!nextTitle) return;
      const prevTitle = sess.title;
      sess.title = nextTitle;
      renderTabs();
      rdlg.close();
      try {
        const updated = await api(`/terminals/${encodeURIComponent(sess.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: nextTitle }),
        }).then((r) => r.json());
        const idx = sessions.findIndex((x) => x.id === sess.id);
        if (idx >= 0) sessions[idx] = { ...sessions[idx], ...updated };
        renderTabs();
      } catch (err) {
        sess.title = prevTitle;
        renderTabs();
        handleErr(err);
      }
    };
  }

  function openFavoritesSheet(opts = {}) {
    const sess = activeSession();
    const curShell = sess ? sess.shell : '';
    const curProj = sess ? sess.project : selectedProject;
    let scope = 'matching';
    let filterQ = '';
    let editingId = null;

    const shellOptionsHtml = (selVal) => [
      `<option value=""${!selVal ? ' selected' : ''}>Any shell</option>`,
      ...shells.map((s) => `<option value="${esc(s.id)}"${selVal === s.id ? ' selected' : ''}>${esc(s.label)}</option>`),
    ].join('');

    const projOptionsHtml = (selVal) => [
      `<option value=""${!selVal ? ' selected' : ''}>All projects</option>`,
      ...projects.map((p) => `<option value="${esc(p)}"${selVal === p ? ' selected' : ''}>${esc(p)}</option>`),
    ].join('');

    const fdlg = openSheet(`
      <div class="term-favs-sheet">
        <div class="term-favs-head">
          <div>
            <h2>Favorite commands</h2>
            <p class="lede">Save one-tap commands for PowerShell and your shells.</p>
          </div>
          <button type="button" class="icon-btn" data-close aria-label="Close favorites">${icon('x')}</button>
        </div>
        <div class="term-favs-controls">
          <div class="submap-mode-toggle" role="tablist">
            <button type="button" class="btn-sm is-active" data-fav-scope="matching">Matching</button>
            <button type="button" class="btn-sm" data-fav-scope="all">All</button>
          </div>
          <input id="fav-search" type="search" placeholder="Filter favorites…" autocomplete="off">
        </div>
        <div id="fav-list" class="term-fav-list"></div>
        <form id="f-fav-add" class="term-fav-form">
          <h3>Add favorite command</h3>
          <label for="fav-label">Label</label>
          <input id="fav-label" type="text" maxlength="60" placeholder="e.g. Git status" required>
          <label for="fav-cmd">Command</label>
          <textarea id="fav-cmd" rows="2" maxlength="2000" spellcheck="false" placeholder="e.g. Get-ChildItem -Force" required>${esc(opts.prefillCommand || '')}</textarea>
          <div class="term-fav-scopes">
            <div>
              <label for="fav-shell">Shell</label>
              <select id="fav-shell">${shellOptionsHtml(curShell)}</select>
            </div>
            <div>
              <label for="fav-proj">Project</label>
              <select id="fav-proj">${projOptionsHtml(curProj)}</select>
            </div>
          </div>
          <label class="term-fav-pin-check"><input type="checkbox" id="fav-pin" checked> Pin to favorites bar</label>
          <div class="actions">
            <button type="button" class="btn secondary" data-close>Close</button>
            <button type="submit" class="btn" id="btn-fav-submit">Save favorite</button>
          </div>
        </form>
      </div>`, 'Favorite commands');

    function syncFavoritesState(nextList) {
      favorites = nextList;
      state.termFavorites = favorites;
      writeCachedJSON('ag_cached_term_favorites', favorites);
      renderFavoritesBar();
      if (refreshFavSheet) refreshFavSheet();
      else if (fdlg.isConnected) renderFavList();
    }
    refreshFavSheet = () => { if (fdlg.isConnected) renderFavList(); };
    fdlg.addEventListener('close', () => { refreshFavSheet = null; });

    function renderFavList() {
      const box = $('#fav-list', fdlg);
      if (!box) return;
      const visible = tUtil
        ? tUtil.filterFavorites(favorites, { scope, shell: curShell, project: curProj, query: filterQ })
        : favorites;

      if (!visible.length) {
        const starters = tUtil ? tUtil.defaultStarterFavorites(curShell || 'powershell') : [];
        const starterHtml = starters.map((st, idx) =>
          `<button type="button" class="term-fav-chip" data-add-starter="${idx}">${icon('plus')}<span>${esc(st.label)}</span></button>`
        ).join('');
        box.innerHTML = `<div class="term-fav-empty">
          <p class="empty-sub">No matching favorites yet. Quick-add a starter:</p>
          <div class="term-fav-starters">${starterHtml}</div>
        </div>`;
        $$('[data-add-starter]', box).forEach((b) => {
          b.onclick = async () => {
            const st = starters[+b.dataset.addStarter];
            if (!st) return;
            const tempId = tUtil ? tUtil.makeIdempotencyKey().replace(/-/g, '') : String(Date.now());
            const idemKey = tUtil ? tUtil.makeIdempotencyKey() : '';
            const optimistic = {
              id: tempId,
              label: st.label,
              command: st.command,
              shell: st.shell || '',
              project: curProj || '',
              pinned: true,
              created: Date.now() / 1000,
              updated: Date.now() / 1000,
            };
            b.disabled = true;
            syncFavoritesState([optimistic, ...favorites]);
            try {
              const created = await postJSON('/terminals/favorites', {
                label: st.label,
                command: st.command,
                shell: st.shell || '',
                project: curProj || '',
                pinned: true,
              }, idemKey ? { headers: { 'Idempotency-Key': idemKey } } : {});
              syncFavoritesState(favorites.map((x) => x.id === tempId ? created : x));
            } catch (err) {
              syncFavoritesState(favorites.filter((x) => x.id !== tempId));
              handleErr(err);
            } finally {
              b.disabled = false;
            }
          };
        });
        return;
      }

      box.innerHTML = visible.map((f) => {
        if (editingId === f.id) {
          return `<form class="term-fav-edit" data-edit-form="${esc(f.id)}">
            <input type="text" name="label" maxlength="60" value="${esc(f.label)}" required aria-label="Favorite label">
            <textarea name="command" rows="2" maxlength="2000" spellcheck="false" required aria-label="Favorite command">${esc(f.command)}</textarea>
            <div class="term-fav-scopes">
              <select name="shell" aria-label="Shell scope">${shellOptionsHtml(f.shell || '')}</select>
              <select name="project" aria-label="Project scope">${projOptionsHtml(f.project || '')}</select>
            </div>
            <div class="term-fav-edit-actions">
              <button type="button" class="btn secondary btn-sm" data-cancel-edit>Cancel</button>
              <button type="submit" class="btn btn-sm">Update</button>
            </div>
          </form>`;
        }
        const meta = [f.shell || 'any shell', f.project || 'all projects'].join(' · ');
        return `<div class="term-fav-row" data-fav-id="${esc(f.id)}">
          <div class="term-fav-info">
            <div class="term-fav-title-row">
              <span class="term-fav-name">${esc(f.label)}</span>
              <span class="term-fav-meta">${esc(meta)}</span>
            </div>
            <code class="term-fav-cmd">${esc(f.command)}</code>
          </div>
          <div class="term-fav-actions">
            <button type="button" class="btn-sm term-fav-run" data-fav-run="${esc(f.id)}">${icon('play')}<span>Run</span></button>
            <button type="button" class="btn-sm" data-fav-insert="${esc(f.id)}">Insert</button>
            <button type="button" class="icon-btn term-fav-pin${f.pinned !== false ? ' is-pinned' : ''}" data-fav-pin="${esc(f.id)}" aria-label="${f.pinned !== false ? 'Unpin' : 'Pin'}">${icon('star')}</button>
            <button type="button" class="icon-btn" data-fav-edit="${esc(f.id)}" aria-label="Edit ${esc(f.label)}">${icon('edit')}</button>
            <button type="button" class="icon-btn danger" data-fav-del="${esc(f.id)}" aria-label="Delete ${esc(f.label)}">${icon('trash')}</button>
          </div>
        </div>`;
      }).join('');

      $$('[data-fav-run]', box).forEach((b) => {
        b.onclick = () => {
          const fav = favorites.find((x) => x.id === b.dataset.favRun);
          fdlg.close();
          if (fav) runFavoriteCommand(fav);
        };
      });
      $$('[data-fav-insert]', box).forEach((b) => {
        b.onclick = () => {
          const fav = favorites.find((x) => x.id === b.dataset.favInsert);
          if (!fav) return;
          if (xt) {
            fdlg.addEventListener('close', () => { if (xt) xt.term.focus(); }, { once: true });
            fdlg.close();
            handleInput(fav.command);
          } else {
            fdlg.close();
            toast('Start a terminal first');
          }
        };
      });
      $$('[data-fav-pin]', box).forEach((b) => {
        b.onclick = async () => {
          const fav = favorites.find((x) => x.id === b.dataset.favPin);
          if (!fav) return;
          const prevPinned = fav.pinned !== false;
          const nextPinned = !prevPinned;
          syncFavoritesState(favorites.map((x) => x.id === fav.id ? { ...x, pinned: nextPinned } : x));
          try {
            const updated = await api(`/terminals/favorites/${encodeURIComponent(fav.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ pinned: nextPinned }),
            }).then((r) => r.json());
            syncFavoritesState(favorites.map((x) => x.id === fav.id ? updated : x));
          } catch (err) {
            syncFavoritesState(favorites.map((x) => x.id === fav.id ? { ...x, pinned: prevPinned } : x));
            handleErr(err);
          }
        };
      });
      $$('[data-fav-edit]', box).forEach((b) => {
        b.onclick = () => {
          editingId = b.dataset.favEdit;
          renderFavList();
        };
      });
      $$('[data-cancel-edit]', box).forEach((b) => {
        b.onclick = () => {
          editingId = null;
          renderFavList();
        };
      });
      $$('[data-edit-form]', box).forEach((formEl) => {
        formEl.onsubmit = async (e) => {
          e.preventDefault();
          const fid = formEl.dataset.editForm;
          const orig = favorites.find((x) => x.id === fid);
          if (!orig) return;
          const patch = {
            label: formEl.elements.label.value.trim(),
            command: formEl.elements.command.value.trim(),
            shell: formEl.elements.shell.value,
            project: formEl.elements.project.value,
          };
          editingId = null;
          syncFavoritesState(favorites.map((x) => x.id === fid ? { ...x, ...patch } : x));
          try {
            const updated = await api(`/terminals/favorites/${encodeURIComponent(fid)}`, {
              method: 'PATCH',
              body: JSON.stringify(patch),
            }).then((r) => r.json());
            syncFavoritesState(favorites.map((x) => x.id === fid ? updated : x));
          } catch (err) {
            syncFavoritesState(favorites.map((x) => x.id === fid ? orig : x));
            handleErr(err);
          }
        };
      });
      $$('[data-fav-del]', box).forEach((b) => {
        b.onclick = () => {
          const fid = b.dataset.favDel;
          const idx = favorites.findIndex((x) => x.id === fid);
          if (idx < 0) return;
          const removed = favorites[idx];
          syncFavoritesState(favorites.filter((x) => x.id !== fid));
          const commitDelete = (useKeepalive = false) => {
            api(`/terminals/favorites/${encodeURIComponent(fid)}`, {
              method: 'DELETE',
              ...(useKeepalive ? { keepalive: true } : {}),
            }).catch((err) => {
              const restored = favorites.slice();
              restored.splice(Math.min(idx, restored.length), 0, removed);
              syncFavoritesState(restored);
              handleErr(err);
            });
          };
          const timer = setTimeout(() => {
            pendingFavDeletes.delete(fid);
            commitDelete(false);
          }, 6000);
          pendingFavDeletes.set(fid, { timer, commit: commitDelete });
          toast(`Removed "${removed.label}"`, {
            actionLabel: 'Undo',
            duration: 6000,
            onAction: () => {
              const entry = pendingFavDeletes.get(fid);
              if (!entry) return;
              clearTimeout(entry.timer);
              pendingFavDeletes.delete(fid);
              const restored = favorites.slice();
              restored.splice(Math.min(idx, restored.length), 0, removed);
              syncFavoritesState(restored);
            },
          });
        };
      });
    }

    $$('[data-fav-scope]', fdlg).forEach((btn) => {
      btn.onclick = () => {
        scope = btn.dataset.favScope;
        $$('[data-fav-scope]', fdlg).forEach((b) => b.classList.toggle('is-active', b === btn));
        renderFavList();
      };
    });
    const searchEl = $('#fav-search', fdlg);
    if (searchEl) {
      searchEl.oninput = () => {
        filterQ = searchEl.value;
        renderFavList();
      };
    }

    const addForm = $('#f-fav-add', fdlg);
    const submitBtn = $('#btn-fav-submit', fdlg);
    let addIdemKey = tUtil ? tUtil.makeIdempotencyKey() : '';
    addForm.addEventListener('input', () => {
      addIdemKey = tUtil ? tUtil.makeIdempotencyKey() : '';
    });
    addForm.onsubmit = async (e) => {
      e.preventDefault();
      const label = $('#fav-label', fdlg).value.trim();
      const command = $('#fav-cmd', fdlg).value.trim();
      const shell = $('#fav-shell', fdlg).value;
      const project = $('#fav-proj', fdlg).value;
      const pinned = $('#fav-pin', fdlg).checked;
      if (!label || !command) return;
      const key = addIdemKey || (tUtil ? tUtil.makeIdempotencyKey() : '');
      addIdemKey = key;
      const tempId = tUtil ? tUtil.makeIdempotencyKey().replace(/-/g, '') : String(Date.now());
      const optimistic = {
        id: tempId,
        label,
        command,
        shell,
        project,
        pinned,
        created: Date.now() / 1000,
        updated: Date.now() / 1000,
      };
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      syncFavoritesState([optimistic, ...favorites]);
      try {
        const created = await postJSON(
          '/terminals/favorites',
          { label, command, shell, project, pinned },
          key ? { headers: { 'Idempotency-Key': key } } : {},
        );
        syncFavoritesState(favorites.map((x) => x.id === tempId ? created : x));
        addForm.reset();
        $('#fav-shell', fdlg).value = curShell;
        $('#fav-proj', fdlg).value = curProj;
        $('#fav-pin', fdlg).checked = true;
        addIdemKey = tUtil ? tUtil.makeIdempotencyKey() : '';
        toast('Favorite saved');
      } catch (err) {
        syncFavoritesState(favorites.filter((x) => x.id !== tempId));
        handleErr(err);
      } finally {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
      }
    };

    renderFavList();
    if (opts.prefillCommand) {
      const lbl = $('#fav-label', fdlg);
      if (lbl) lbl.focus();
    }
  }

  function renderTabs() {
    const strip = $('.term-tabs', dlg);
    if (!strip) return;
    const tabsHtml = sessions.map((s) => {
      const isActive = !showLauncher && s.id === activeId;
      const dotCls = s.alive ? 'alive' : 'exited';
      const customLabel = s.title && !s.title.startsWith(s.label + ' · ') ? s.title : s.shell;
      return `<div class="term-tab${isActive ? ' is-active' : ''}${tUtil && tUtil.isPowerShell(s.shell) ? ' is-ps' : ''}" data-term-tab="${esc(s.id)}">
        <button type="button" class="term-tab-btn" data-select-term="${esc(s.id)}" title="${esc(s.title || s.label)}">
          <span class="term-dot ${dotCls}" aria-hidden="true"></span>
          <span class="term-tab-shell">${esc(customLabel)}</span>
          <span class="term-tab-proj">${esc(s.project)}</span>
        </button>
        <button type="button" class="term-tab-close" data-close-term="${esc(s.id)}" aria-label="Close ${esc(s.label)}">${icon('x')}</button>
      </div>`;
    }).join('');
    strip.innerHTML = `${tabsHtml}<button type="button" class="term-new-btn${showLauncher ? ' is-active' : ''}" id="btn-term-new">${icon('plus')}<span>New</span></button>`;

    $$('[data-select-term]', strip).forEach((b) => {
      b.onclick = () => {
        showLauncher = false;
        withViewTransition(() => selectSession(b.dataset.selectTerm));
      };
      b.ondblclick = () => {
        const s = sessions.find((x) => x.id === b.dataset.selectTerm);
        if (s) openRenameTabSheet(s);
      };
    });
    $$('[data-close-term]', strip).forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const sid = b.dataset.closeTerm;
        const idx = sessions.findIndex((x) => x.id === sid);
        if (idx < 0) return;
        const removed = sessions[idx];
        const wasActive = activeId === sid;
        if (wasActive) abortStream();
        sessions = sessions.filter((x) => x.id !== sid);
        writeCachedJSON('ag_cached_terminals', { shells, sessions, ts: Date.now() });
        if (wasActive) {
          activeId = sessions.length ? sessions[0].id : null;
          if (!activeId) showLauncher = true;
        }
        if (activeId && !showLauncher && streamConnectedId !== activeId) {
          selectSession(activeId);
        } else {
          renderWorkspace();
        }
        const commitClose = (useKeepalive = false) => {
          api('/terminals/' + encodeURIComponent(sid), {
            method: 'DELETE',
            ...(useKeepalive ? { keepalive: true } : {}),
          }).catch((err) => {
            if (err && /No such terminal/i.test(err.message || '')) return;
            const restored = sessions.slice();
            restored.splice(Math.min(idx, restored.length), 0, removed);
            sessions = restored;
            writeCachedJSON('ag_cached_terminals', { shells, sessions, ts: Date.now() });
            renderWorkspace();
            handleErr(err);
          });
        };
        const timer = setTimeout(() => {
          pendingTermDeletes.delete(sid);
          commitClose(false);
        }, 6000);
        pendingTermDeletes.set(sid, { timer, commit: commitClose });
        toast(`Closed ${removed.label}`, {
          actionLabel: 'Undo',
          duration: 6000,
          onAction: () => {
            const entry = pendingTermDeletes.get(sid);
            if (!entry) return;
            clearTimeout(entry.timer);
            pendingTermDeletes.delete(sid);
            const restored = sessions.slice();
            restored.splice(Math.min(idx, restored.length), 0, removed);
            sessions = restored;
            writeCachedJSON('ag_cached_terminals', { shells, sessions, ts: Date.now() });
            showLauncher = false;
            selectSession(sid);
          },
        });
      };
    });
    const newBtn = $('#btn-term-new', strip);
    if (newBtn) {
      newBtn.onclick = () => {
        showLauncher = !showLauncher || !activeId;
        withViewTransition(() => renderWorkspace());
      };
    }
  }

  /* ---- the terminal itself: xterm.js on a real pseudo-terminal on the host ---- */

  const TERM_THEME = {
    background: '#0c0c0f',
    foreground: '#e4e4e7',
    cursor: '#e4e4e7',
    cursorAccent: '#0c0c0f',
    selectionBackground: 'rgba(96, 165, 250, 0.35)',
    black: '#18181b', red: '#f87171', green: '#4ade80', yellow: '#facc15',
    blue: '#60a5fa', magenta: '#c084fc', cyan: '#22d3ee', white: '#e4e4e7',
    brightBlack: '#71717a', brightRed: '#fca5a5', brightGreen: '#86efac', brightYellow: '#fde047',
    brightBlue: '#93c5fd', brightMagenta: '#d8b4fe', brightCyan: '#67e8f9', brightWhite: '#fafafa',
  };
  const TERM_FONT_KEY = 'ag_term_font';
  const isCoarse = () => matchMedia('(pointer: coarse)').matches;

  // Termux's two rows, plus a scrollable row of the punctuation a phone keyboard hides.
  const EXTRA_KEY_ROWS = [
    [['ESC', 'ESC'], ['/', '/'], ['-', '-'], ['HOME', 'HOME'], ['UP', '↑', 1], ['END', 'END'], ['PGUP', 'PGUP']],
    [['TAB', 'TAB'], ['CTRL', 'CTRL'], ['ALT', 'ALT'], ['LEFT', '←', 1], ['DOWN', '↓', 1], ['RIGHT', '→', 1], ['PGDN', 'PGDN']],
  ];
  const EXTRA_PUNCT = ['|', '~', '`', '\\', ':', ';', '"', "'", '$', '&', '*', '<', '>', '{', '}', '[', ']', '(', ')', '=', '_', '!', '#', '%', '^', '?', '@', '+'];

  let xt = null; // { term, fit, sid, pty, lastSeq, replayUntil, line, outBuf, sending, mods, sentSize, ro, resizeTimer }

  function termFontSize() {
    const saved = parseInt(LS.get(TERM_FONT_KEY) || '', 10);
    if (saved >= 9 && saved <= 24) return saved;
    return isCoarse() ? 13 : 14;
  }

  function setTermFontSize(delta) {
    const next = Math.max(9, Math.min(24, termFontSize() + delta));
    LS.set(TERM_FONT_KEY, String(next));
    if (xt) {
      xt.term.options.fontSize = next;
      fitAndResize(true);
    }
  }

  function disposeXterm() {
    if (!xt) return;
    const x = xt;
    xt = null;
    clearTimeout(x.resizeTimer);
    try { if (x.ro) x.ro.disconnect(); } catch {}
    try { x.term.dispose(); } catch {}
  }

  function fitAndResize(immediate = false) {
    const x = xt;
    if (!x) return;
    try { x.fit.fit(); } catch {}
    const cols = x.term.cols, rows = x.term.rows;
    if (!(cols >= 10 && rows >= 4)) return;
    const size = `${cols}x${rows}`;
    if (size === x.sentSize) return;
    clearTimeout(x.resizeTimer);
    x.resizeTimer = setTimeout(() => {
      if (x !== xt || !dlg.open) return;
      x.sentSize = size;
      api(`/terminals/${encodeURIComponent(x.sid)}/resize`, {
        method: 'POST',
        body: JSON.stringify({ cols, rows }),
      }).catch(() => { x.sentSize = ''; });
    }, immediate ? 0 : 120);
  }

  // Keystrokes go out one request at a time, in order; whatever is typed meanwhile rides along with the next one.
  const inputQueues = new Map(); // session id -> { buf, sending }
  function sendRaw(data, sid = activeId) {
    const sess = sessions.find((s) => s.id === sid);
    if (!data || !sess || !sess.alive) return;
    let q = inputQueues.get(sid);
    if (!q) {
      q = { buf: '', sending: false };
      inputQueues.set(sid, q);
    }
    q.buf += data;
    pumpInput(sid, q);
  }

  async function pumpInput(sid, q) {
    if (q.sending || !q.buf) return;
    const chunk = q.buf;
    q.buf = '';
    q.sending = true;
    try {
      await api(`/terminals/${encodeURIComponent(sid)}/input`, {
        method: 'POST',
        body: JSON.stringify({ data: chunk }),
      });
    } catch (e) {
      if (e instanceof AuthError) handleErr(e);
      else if (!/not running|stdin is closed/i.test(e.message || '')) toast(e.message);
    } finally {
      q.sending = false;
      if (q.buf) pumpInput(sid, q);
      else inputQueues.delete(sid);
    }
  }

  function interruptActive() {
    const sess = activeSession();
    if (!sess || !sess.alive) return;
    if (xt && xt.pty && xt.sid === sess.id) {
      sendRaw('\x03');
    } else {
      if (xt && xt.sid === sess.id) {
        xt.line = '';
        xt.term.write('^C\r\n');
      }
      api(`/terminals/${encodeURIComponent(sess.id)}/interrupt`, { method: 'POST' }).catch(handleErr);
    }
  }

  // Input that already has its modifiers applied.
  function handleInput(data) {
    const x = xt;
    if (!x || !data) return;
    if (x.pty) {
      sendRaw(data);
      return;
    }
    const r = tUtil ? tUtil.pipeLineEdit(x.line, data) : { buf: '', echo: data, submit: [data], interrupt: false };
    x.line = r.buf;
    if (r.echo) x.term.write(r.echo);
    if (r.interrupt) {
      const sess = activeSession();
      if (sess && sess.alive) api(`/terminals/${encodeURIComponent(sess.id)}/interrupt`, { method: 'POST' }).catch(handleErr);
    }
    for (const line of r.submit) sendRaw(line + '\n');
  }

  function renderModKeys() {
    const bar = $('#term-extra-keys', dlg);
    if (!bar || !xt) return;
    for (const m of ['ctrl', 'alt']) {
      const b = $(`[data-xk="${m.toUpperCase()}"]`, bar);
      if (b) {
        b.classList.toggle('is-on', !!xt.mods[m]);
        b.setAttribute('aria-pressed', xt.mods[m] ? 'true' : 'false');
      }
    }
  }

  function clearMods() {
    if (!xt || (!xt.mods.ctrl && !xt.mods.alt)) return;
    xt.mods.ctrl = false;
    xt.mods.alt = false;
    renderModKeys();
  }

  function pressExtraKey(k) {
    const x = xt;
    if (!x) return;
    if (k === 'CTRL' || k === 'ALT') {
      const m = k.toLowerCase();
      x.mods[m] = !x.mods[m];
      renderModKeys();
      return;
    }
    if (k === 'INT') {
      clearMods();
      interruptActive();
      return;
    }
    const seq = tUtil
      ? tUtil.keySequence(k, { ctrl: x.mods.ctrl, alt: x.mods.alt, appCursor: !!(x.term.modes && x.term.modes.applicationCursorKeysMode) })
      : k;
    clearMods();
    if (seq === '\x03') interruptActive();
    else handleInput(seq);
  }

  function bindExtraKeys(bar) {
    if (!bar) return;
    let repeatTimer = null;
    const stopRepeat = () => {
      clearTimeout(repeatTimer);
      clearInterval(repeatTimer);
      repeatTimer = null;
    };
    // Never take focus from the terminal, so the phone keyboard stays up while these are tapped.
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-xk]');
      if (!b) return;
      e.preventDefault();
      stopRepeat();
      if (navigator.vibrate && isCoarse()) { try { navigator.vibrate(8); } catch {} }
      pressExtraKey(b.dataset.xk);
      if (b.dataset.repeat) {
        repeatTimer = setTimeout(() => {
          repeatTimer = setInterval(() => pressExtraKey(b.dataset.xk), 70);
        }, 380);
      }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => bar.addEventListener(t, stopRepeat));
    // Keyboard activation (Enter/Space on a focused key) arrives as a click with no pointer.
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-xk]');
      if (b && e.detail === 0) pressExtraKey(b.dataset.xk);
    });
  }

  function extraKeysHtml() {
    const keyBtn = ([k, label, repeat]) =>
      `<button type="button" class="term-xk${k.length > 1 && label === k ? ' is-word' : ''}" data-xk="${esc(k)}"${repeat ? ' data-repeat="1"' : ''}${k === 'CTRL' || k === 'ALT' ? ' aria-pressed="false"' : ''} aria-label="${esc(k)}">${esc(label)}</button>`;
    const rows = EXTRA_KEY_ROWS.map((row) => `<div class="term-xk-row">${row.map(keyBtn).join('')}</div>`).join('');
    const punct = [['INT', '^C'], ...EXTRA_PUNCT.map((c) => [c, c])].map(keyBtn).join('');
    return `${rows}<div class="term-xk-row term-xk-punct">${punct}</div>`;
  }

  function termBufferText() {
    if (!xt) return '';
    const b = xt.term.buffer.active;
    const lines = [];
    for (let i = 0; i < b.length; i++) {
      const line = b.getLine(i);
      lines.push(line ? line.translateToString(true) : '');
    }
    return lines.join('\n').replace(/\n+$/, '');
  }

  async function pasteIntoTerminal() {
    if (!xt) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        xt.term.paste(text);
        xt.term.focus();
      }
    } catch {
      toast('Paste is blocked here. Long-press the terminal and paste instead.');
    }
  }

  function updateStatusUI() {
    const sess = activeSession();
    if (!sess) return;
    const statusPill = $('#term-status-pill', dlg);
    const restartBtn = $('#btn-term-restart', dlg);
    const exited = $('#term-exited', dlg);
    if (statusPill) {
      statusPill.textContent = sess.alive ? 'Running' : `Exited (${sess.exit_code ?? '?'})`;
      statusPill.className = 'term-status-pill ' + (sess.alive ? 'alive' : 'exited');
    }
    if (restartBtn) restartBtn.hidden = !!sess.alive;
    if (exited) {
      exited.hidden = !!sess.alive;
      const label = $('.term-exited-label', exited);
      if (label) label.textContent = `Process exited with code ${sess.exit_code ?? '?'}`;
    }
  }

  function handleTermEvent(sess, x, ev, out) {
    if (typeof ev.seq === 'number') {
      if (ev.seq <= x.lastSeq) return out;
      x.lastSeq = ev.seq;
    }
    if (ev.type === 'output') return out + (ev.data || '');
    if (ev.type === 'input') {
      // Pipe mode echoes typing locally, so only replayed history needs the input written back.
      return (!x.pty && ev.seq < x.replayUntil) ? out + (ev.data || '') : out;
    }
    const curSess = sessions.find((s) => s.id === x.sid) || sess;
    if (ev.type === 'exit') {
      curSess.alive = false;
      curSess.exit_code = ev.exit_code;
      renderTabs();
      updateStatusUI();
      return out + `\r\n\x1b[2m[process exited with code ${ev.exit_code ?? '?'}]\x1b[0m\r\n`;
    }
    if (ev.type === 'meta') {
      curSess.alive = true;
      curSess.exit_code = null;
      curSess.pid = ev.pid;
      if (typeof ev.pty === 'boolean' && ev.pty !== x.pty) {
        x.pty = ev.pty;
        curSess.pty = ev.pty;
        x.term.options.convertEol = !ev.pty;
      }
      renderTabs();
      updateStatusUI();
    }
    return out;
  }

  async function startStream(sess) {
    abortStream();
    const x = xt;
    if (!x || x.sid !== sess.id) return;
    const ctrl = new AbortController();
    streamCtrl = ctrl;
    streamConnectedId = sess.id;
    let failures = 0;
    while (!ctrl.signal.aborted && dlg.open && xt === x) {
      try {
        const r = await api(`/terminals/${encodeURIComponent(sess.id)}/stream?start=${x.lastSeq + 1}`, { signal: ctrl.signal });
        failures = 0;
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let out = '';
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            let ev;
            try { ev = JSON.parse(line); } catch { continue; }
            if (ev.type === 'ping') continue;
            out = handleTermEvent(sess, x, ev, out);
          }
          if (out && xt === x) x.term.write(out);
        }
      } catch (e) {
        if (ctrl.signal.aborted || e.name === 'AbortError') break;
        if (e instanceof AuthError) { handleErr(e); break; }
        if (/No such terminal|404/i.test(e.message || '')) break;
        failures++;
      }
      if (ctrl.signal.aborted || !dlg.open || xt !== x) break;
      await new Promise((res) => setTimeout(res, Math.min(10000, 800 * 2 ** Math.min(failures, 4))));
    }
    if (streamCtrl === ctrl) {
      streamCtrl = null;
      streamConnectedId = null;
    }
  }

  async function mountXterm(sess, host) {
    disposeXterm();
    abortStream();
    try {
      await loadXterm();
    } catch (e) {
      host.innerHTML = `<p class="term-load-err">Could not load the terminal: ${esc(e.message || String(e))}</p>`;
      return;
    }
    if (!dlg.open || activeId !== sess.id || !host.isConnected) return;
    const term = new window.Terminal({
      fontFamily: 'ui-monospace, "SF Mono", Menlo, "Cascadia Mono", Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace',
      fontSize: termFontSize(),
      lineHeight: 1.12,
      cursorBlink: true,
      scrollback: 5000,
      convertEol: !sess.pty,
      macOptionIsMeta: true,
      theme: TERM_THEME,
    });
    const fit = new window.FitAddon.FitAddon();
    term.loadAddon(fit);
    if (window.WebLinksAddon && window.WebLinksAddon.WebLinksAddon) {
      term.loadAddon(new window.WebLinksAddon.WebLinksAddon((ev, uri) => window.open(uri, '_blank', 'noopener')));
    }
    term.open(host);
    const x = {
      term, fit, sid: sess.id, pty: !!sess.pty,
      lastSeq: -1, replayUntil: Number(sess.seq) || 0,
      line: '',
      mods: { ctrl: false, alt: false },
      sentSize: '', ro: null, resizeTimer: null,
    };
    xt = x;
    term.onData((data) => {
      if (xt !== x) return;
      let d = data;
      if (x.mods.ctrl || x.mods.alt) {
        d = tUtil ? tUtil.applyModifiers(d, x.mods) : d;
        clearMods();
      }
      if (!x.pty && d === '\x03') interruptActive();
      else handleInput(d);
    });
    term.onBinary((data) => { if (xt === x && x.pty) sendRaw(data); });
    fitAndResize(true);
    x.ro = new ResizeObserver(() => fitAndResize());
    x.ro.observe(host);
    renderModKeys();
    startStream(sess);
    if (!isCoarse()) term.focus();
  }

  function selectSession(sid) {
    activeId = sid;
    renderWorkspace();
  }

  async function clearActive() {
    const sess = activeSession();
    if (!sess) return;
    try {
      await api(`/terminals/${encodeURIComponent(sess.id)}/clear`, { method: 'POST' });
    } catch (err) {
      return handleErr(err);
    }
    if (xt && xt.sid === sess.id) {
      xt.term.reset();
      if (xt.pty && sess.alive) sendRaw('\x0c'); // the shell redraws its prompt on a clean screen
    }
  }

  async function restartActive() {
    const sess = activeSession();
    if (!sess) return;
    try {
      const updated = await postJSON(`/terminals/${encodeURIComponent(sess.id)}/restart`, {});
      const idx = sessions.findIndex((x) => x.id === sess.id);
      if (idx >= 0) sessions[idx] = updated;
      selectSession(sess.id);
    } catch (e) {
      handleErr(e);
    }
  }

  async function sendTermInput(rawText) {
    handleInput(rawText);
  }

  function renderWorkspace() {
    renderTabs();
    const content = $('#term-main', dlg);
    if (!content) return;

    if (showLauncher || !activeSession()) {
      disposeXterm();
      abortStream();
      const projOpts = projects.map((p) => `<option value="${esc(p)}"${p === selectedProject ? ' selected' : ''}>${esc(p)}</option>`).join('');
      const shellCards = shells.map((sh) => `
        <button type="button" class="term-shell-card${tUtil && tUtil.isPowerShell(sh.id) ? ' is-ps' : ''}" data-spawn-shell="${esc(sh.id)}">
          <div class="term-shell-top">
            <span class="term-shell-prompt">${esc(sh.prompt)}</span>
            <span class="term-shell-cat">${esc(sh.category === 'repl' ? 'REPL' : (sh.category === 'custom' ? 'Custom' : 'Shell'))}</span>
          </div>
          <div class="term-shell-name">${esc(sh.label)}</div>
          <div class="term-shell-id">${esc(sh.id)}</div>
        </button>`).join('');

      content.innerHTML = `
        <div class="term-launcher">
          <div class="term-launcher-head">
            <div>
              <h2>Start a terminal</h2>
              <p class="lede">Pick a project folder and shell or REPL on the host machine.</p>
            </div>
            <button type="button" class="btn secondary btn-sm" id="btn-term-favs-launcher">${icon('star')}<span>Favorites</span><span class="term-fav-count">${favorites.length}</span></button>
          </div>
          <div class="term-proj-row">
            <label for="term-proj-sel">Project folder</label>
            <select id="term-proj-sel">${projOpts || '<option value="">No projects available</option>'}</select>
          </div>
          <div class="term-shell-grid">${shellCards || '<p class="empty-sub">No shells detected on host.</p>'}</div>
          ${sessions.length ? '<div class="actions"><button type="button" class="btn secondary" id="btn-term-cancel-new">Back to active terminal</button></div>' : ''}
        </div>`;

      const favLauncherBtn = $('#btn-term-favs-launcher', content);
      if (favLauncherBtn) favLauncherBtn.onclick = () => openFavoritesSheet();
      const projSel = $('#term-proj-sel', content);
      if (projSel) {
        projSel.onchange = () => { selectedProject = projSel.value; };
      }
      const cancelBtn = $('#btn-term-cancel-new', content);
      if (cancelBtn) {
        cancelBtn.onclick = () => { showLauncher = false; renderWorkspace(); };
      }
      $$('[data-spawn-shell]', content).forEach((card) => {
        let spawnKey = tUtil ? tUtil.makeIdempotencyKey() : '';
        card.onclick = async () => {
          if (!selectedProject) return toast('Pick a project folder first');
          card.disabled = true;
          card.setAttribute('aria-busy', 'true');
          try {
            await spawnShell(card.dataset.spawnShell, selectedProject, spawnKey);
            spawnKey = tUtil ? tUtil.makeIdempotencyKey() : '';
          } catch (e) {
            handleErr(e);
          } finally {
            card.disabled = false;
            card.removeAttribute('aria-busy');
          }
        };
      });
      return;
    }

    const sess = activeSession();
    if (xt && xt.sid === sess.id && $('#term-xterm', content) && xt.term.element && xt.term.element.isConnected) {
      // Same session already on screen: only refresh the chrome around it.
      updateStatusUI();
      renderFavoritesBar();
      return;
    }
    const cwd = sess.cwd || '';
    const favCount = matchingFavorites(sess).length;

    content.innerHTML = `
      <div class="term-workspace">
        <div class="term-toolbar">
          <div class="term-meta-info">
            <span class="term-shell-badge">${esc(sess.label)}</span>
            <span class="term-cwd" title="${esc(cwd)}">${esc(sess.project)}</span>
          </div>
          <div class="term-toolbar-actions">
            <span class="term-status-pill ${sess.alive ? 'alive' : 'exited'}" id="term-status-pill">${sess.alive ? 'Running' : `Exited (${sess.exit_code ?? '?'})`}</span>
            <button type="button" class="btn-sm" id="btn-term-restart" title="Restart shell"${sess.alive ? ' hidden' : ''}>${icon('play')}<span>Restart</span></button>
            <button type="button" class="btn-sm" id="btn-term-favs" title="Favorite commands (${esc(fmtKey('Mod+Shift+F'))})" aria-label="Favorite commands">${icon('star')}<span class="term-fav-count" id="term-fav-count">${favCount}</span></button>
            <button type="button" class="btn-sm" id="btn-term-copy" title="Copy output" aria-label="Copy terminal output">${icon('copy')}</button>
            <button type="button" class="btn-sm" id="btn-term-more" title="Terminal options" aria-label="Terminal options" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
          </div>
        </div>
        <div class="term-favs-bar" id="term-favs-bar" role="toolbar" aria-label="Favorite commands"></div>
        <div class="term-screen-wrap">
          <div class="term-xterm" id="term-xterm"></div>
          <div class="term-exited" id="term-exited"${sess.alive ? ' hidden' : ''}>
            <span class="term-exited-label">Process exited with code ${esc(String(sess.exit_code ?? '?'))}</span>
            <button type="button" class="btn secondary sm" id="btn-term-inline-restart">Restart</button>
          </div>
        </div>
        <div class="term-extra-keys" id="term-extra-keys" role="toolbar" aria-label="Extra keys">${extraKeysHtml()}</div>
      </div>`;

    $('#btn-term-favs', content).onclick = () => openFavoritesSheet();
    const termMoreBtn = $('#btn-term-more', content);
    if (termMoreBtn) {
      termMoreBtn.onclick = (e) => {
        if ($('#menu')) return closeMenu();
        openMenu(e.currentTarget, [
          { icon: 'copy', label: 'Paste', run: () => pasteIntoTerminal() },
          { icon: 'zap', label: 'Send Ctrl+C', run: () => interruptActive() },
          { icon: 'trash', label: 'Clear screen', shortcut: 'Ctrl+L', run: () => clearActive() },
          { icon: 'plus', label: 'Bigger text', run: () => setTermFontSize(1) },
          { icon: 'minus', label: 'Smaller text', run: () => setTermFontSize(-1) },
          {
            icon: 'star',
            label: 'Run favorite',
            submenu: () => ({
              label: 'Run favorite',
              plain: true,
              items: matchingFavorites(sess).map((fav) => ({
                icon: 'play',
                label: fav.label,
                run: () => runFavoriteCommand(fav),
              })),
              footer: { icon: 'star', label: 'Manage favorites…', run: () => openFavoritesSheet() },
            }),
          },
          {
            icon: 'plus',
            label: 'New shell',
            submenu: () => ({
              label: 'New shell',
              plain: true,
              items: shells.map((sh) => ({
                icon: 'term',
                label: `${sh.label} (${sess.project})`,
                run: () => spawnShell(sh.id, sess.project).catch(handleErr),
              })),
            }),
          },
          { icon: 'edit', label: 'Rename tab', run: () => openRenameTabSheet(sess) },
          { icon: 'play', label: 'Restart shell', run: () => restartActive() },
          { icon: 'search', label: 'Command menu…', shortcut: 'Mod+K', run: () => openCommandMenu() },
        ]);
      };
    }
    $('#btn-term-copy', content).onclick = async () => {
      const sel = xt && xt.sid === sess.id ? xt.term.getSelection() : '';
      if (await copyText(sel || termBufferText())) toast(sel ? 'Selection copied' : 'Terminal output copied');
    };
    $('#btn-term-restart', content).onclick = restartActive;
    $('#btn-term-inline-restart', content).onclick = restartActive;
    bindExtraKeys($('#term-extra-keys', content));

    renderFavoritesBar();
    mountXterm(sess, $('#term-xterm', content));
  }

  state.termViewer = {
    dlg,
    runFavorite: (fav) => runFavoriteCommand(fav),
    openFavorites: () => openFavoritesSheet(),
    clearActive: () => clearActive(),
    interruptActive: () => interruptActive(),
    restartActive: () => restartActive(),
    showLauncher: () => { showLauncher = true; renderWorkspace(); },
    selectSession: (sid) => { showLauncher = false; selectSession(sid); },
    renameActive: () => openRenameTabSheet(activeSession()),
    getContext: () => ({
      sessions,
      activeId,
      showLauncher,
      favorites,
      shells,
      selectedProject,
    }),
  };

  async function revalidateTerminals(isInitial = false) {
    const mainEl = $('#term-main', dlg);
    const shouldShowSkel = isInitial && !shells.length && !sessions.length && mainEl;
    const cancelSkel = shouldShowSkel ? scheduleDelayedSkeleton(mainEl, termLauncherSkeletonHtml, 300) : () => {};
    try {
      const [termData, favData] = await Promise.all([
        getJSON('/terminals'),
        getJSON('/terminals/favorites').catch(() => null),
      ]);
      cancelSkel();
      if (!dlg.open) return;
      shells = termData.shells || [];
      sessions = (termData.sessions || []).filter((s) => !pendingTermDeletes.has(s.id));
      writeCachedJSON('ag_cached_terminals', { shells, sessions, ts: Date.now() });
      if (favData && Array.isArray(favData.favorites)) {
        favorites = favData.favorites.filter((f) => !pendingFavDeletes.has(f.id));
        state.termFavorites = favorites;
        writeCachedJSON('ag_cached_term_favorites', favorites);
      }
      if (activeId && !sessions.some((s) => s.id === activeId)) {
        activeId = sessions.length ? sessions[0].id : null;
        if (!activeId) showLauncher = true;
      } else if (!activeId && sessions.length && isInitial) {
        activeId = sessions[0].id;
        showLauncher = false;
      }
      if (!showLauncher && activeId && streamConnectedId !== activeId) {
        selectSession(activeId);
      } else {
        renderWorkspace();
      }
    } catch (e) {
      cancelSkel();
      if (isInitial && !shells.length && !sessions.length) {
        dlg.close();
        handleErr(e);
      }
    }
  }

  dlg.addEventListener('cancel', (e) => {
    const ae = document.activeElement;
    if (ae && ae.closest && ae.closest('.xterm')) e.preventDefault();
  });

  const onTermRevalidate = () => { if (dlg.open) revalidateTerminals(false); };
  const onPageHideFlush = () => flushPendingDeletes(true);
  window.addEventListener('focus', onTermRevalidate);
  window.addEventListener('online', onTermRevalidate);
  window.addEventListener('pagehide', onPageHideFlush);
  dlg.addEventListener('close', () => {
    window.removeEventListener('focus', onTermRevalidate);
    window.removeEventListener('online', onTermRevalidate);
    window.removeEventListener('pagehide', onPageHideFlush);
    flushPendingDeletes(false);
    abortStream();
    disposeXterm();
    if (state.termViewer && state.termViewer.dlg === dlg) state.termViewer = null;
  });

  if (shells.length || sessions.length) {
    if (activeId && !showLauncher) {
      renderWorkspace();
    } else {
      renderWorkspace();
    }
  }
  revalidateTerminals(true);
}

async function openSubagentsMap(focusNodeId = null) {
  const subUtil = window.SubagentsUtil || (typeof SubagentsUtil !== 'undefined' ? SubagentsUtil : null);
  if (!subUtil) return toast('Subagents map utility unavailable');

  const dlg = openViewer('Subagents map');
  const body = $('.viewer-body', dlg);
  body.classList.add('submap-viewer');

  const gest = window.Gestures || (typeof Gestures !== 'undefined' ? Gestures : null);
  let viewMode = window.innerWidth >= 700 ? 'map' : 'tree';
  let statusFilter = 'all';
  let selectedId = focusNodeId || null;
  let inspectorOpen = window.innerWidth >= 860 || !!focusNodeId;
  let targetChat = (cur && cur.chat) ? cur.chat : null;
  const cachedSubagents = readCachedJSON('ag_cached_subagents', []);
  let allChatsList = Array.isArray(cachedSubagents) ? cachedSubagents : [];
  let zoom = 1;
  let panX = 24;
  let panY = 24;
  let needsAutoFit = true;

  const panXSpring = (gest && gest.createSpring)
    ? gest.createSpring(panX, { stiffness: 340, damping: 30, onUpdate: (v) => { panX = v; applyTransform(); } })
    : null;
  const panYSpring = (gest && gest.createSpring)
    ? gest.createSpring(panY, { stiffness: 340, damping: 30, onUpdate: (v) => { panY = v; applyTransform(); } })
    : null;
  const zoomSpring = (gest && gest.createSpring)
    ? gest.createSpring(zoom, { stiffness: 340, damping: 30, precision: 0.002, onUpdate: (v) => { zoom = v; applyTransform(); } })
    : null;

  function setCanvasTransform(nextX, nextY, nextZ, animate = true) {
    if (animate && panXSpring && panYSpring && zoomSpring) {
      panXSpring.setTarget(nextX);
      panYSpring.setTarget(nextY);
      zoomSpring.setTarget(nextZ);
    } else {
      panX = nextX;
      panY = nextY;
      zoom = nextZ;
      if (panXSpring) panXSpring.snap(nextX);
      if (panYSpring) panYSpring.snap(nextY);
      if (zoomSpring) zoomSpring.snap(nextZ);
      applyTransform();
    }
  }

  function submapSkeletonHtml(mode) {
    if (mode === 'tree') {
      const rows = Array.from({ length: 4 }, (_, idx) => `
        <div class="submap-tree-row is-skeleton" style="--tree-depth:${idx === 0 ? 0 : 1}" aria-hidden="true">
          <span class="skel-block" style="width:10px;height:10px;border-radius:50%"></span>
          <div class="submap-tree-info">
            <span class="skel-block" style="width:45%;height:15px"></span>
            <span class="skel-block" style="width:65%;height:12px;margin-top:6px"></span>
          </div>
        </div>`).join('');
      return `<div class="submap-tree">${rows}</div>`;
    }
    return `<div class="submap-canvas-wrap" aria-hidden="true">
      <div class="submap-node is-skeleton" style="left:60px;top:36px;width:224px;height:96px">
        <div class="skel-block" style="width:50%;height:12px"></div>
        <div class="skel-block" style="width:80%;height:16px"></div>
        <div class="skel-block" style="width:40%;height:12px"></div>
      </div>
      <div class="submap-node is-skeleton" style="left:60px;top:196px;width:224px;height:96px">
        <div class="skel-block" style="width:50%;height:12px"></div>
        <div class="skel-block" style="width:74%;height:16px"></div>
        <div class="skel-block" style="width:36%;height:12px"></div>
      </div>
    </div>`;
  }

  function submapInspectorSkeletonHtml() {
    return `<div class="submap-insp-head is-skeleton" aria-hidden="true">
      <div style="flex:1">
        <div class="skel-block" style="width:55%;height:18px"></div>
        <div class="skel-block" style="width:70%;height:14px;margin-top:8px"></div>
      </div>
    </div>`;
  }

  async function revalidateSubagents(isInitial = false) {
    const vp = $('#submap-viewport', dlg);
    const insp = $('#submap-inspector', dlg);
    const cancelVp = (!targetChat && vp) ? scheduleDelayedSkeleton(vp, () => submapSkeletonHtml(viewMode), 300) : () => {};
    const cancelInsp = (!targetChat && insp) ? scheduleDelayedSkeleton(insp, submapInspectorSkeletonHtml, 300) : () => {};
    try {
      const res = await getJSON('/subagents');
      if (!dlg.open) {
        cancelVp(); cancelInsp();
        return;
      }
      allChatsList = Array.isArray(res.chats) ? res.chats : [];
      writeCachedJSON('ag_cached_subagents', allChatsList);
      renderChatSwitcher();

      if (!targetChat && allChatsList.length) {
        targetChat = await getJSON('/chats/' + encodeURIComponent(allChatsList[0].chat_id));
        if (state.subagentsViewer) state.subagentsViewer.chatId = targetChat.id;
        needsAutoFit = true;
      } else if (targetChat && (!cur || !cur.chat || cur.chat.id !== targetChat.id) && !isInitial) {
        targetChat = await getJSON('/chats/' + encodeURIComponent(targetChat.id));
      }
      cancelVp(); cancelInsp();
      renderChatSwitcher();
      renderBody();
    } catch (e) {
      cancelVp(); cancelInsp();
      if (isInitial && !targetChat && !allChatsList.length) handleErr(e);
    }
  }

  const onSubmapRevalidate = () => { if (dlg.open) revalidateSubagents(false); };
  window.addEventListener('focus', onSubmapRevalidate);
  window.addEventListener('online', onSubmapRevalidate);
  dlg.addEventListener('close', () => {
    window.removeEventListener('focus', onSubmapRevalidate);
    window.removeEventListener('online', onSubmapRevalidate);
    if (panXSpring) panXSpring.stop();
    if (panYSpring) panYSpring.stop();
    if (zoomSpring) zoomSpring.stop();
    if (state.subagentsViewer && state.subagentsViewer.dlg === dlg) {
      state.subagentsViewer = null;
    }
  });

  function currentGraph() {
    if (!targetChat) return null;
    const liveEvs = (cur && cur.chat && cur.chat.id === targetChat.id && cur.live) ? cur.live.events : null;
    const baseChat = (cur && cur.chat && cur.chat.id === targetChat.id) ? cur.chat : targetChat;
    return subUtil.buildSubagentGraph(baseChat, liveEvs);
  }

  function renderChatSwitcher() {
    const sel = $('#submap-chat-sel', dlg);
    if (!sel) return;
    const items = [...allChatsList];
    if (targetChat && !items.some((x) => x.chat_id === targetChat.id)) {
      items.unshift({ chat_id: targetChat.id, title: targetChat.title, provider: targetChat.provider, total: 0 });
    }
    if (!items.length) {
      sel.hidden = true;
      return;
    }
    sel.hidden = false;
    sel.innerHTML = items.map((c) => `<option value="${esc(c.chat_id)}"${targetChat && c.chat_id === targetChat.id ? ' selected' : ''}>${esc(c.title || 'Chat')} (${c.total ?? 0})</option>`).join('');
  }

  function statusLabel(st) {
    if (st === 'running') return 'Running';
    if (st === 'error') return 'Error';
    if (st === 'killed') return 'Killed';
    if (st === 'stopped') return 'Stopped';
    return 'Done';
  }

  function renderInspector(graph) {
    const panel = $('#submap-inspector', dlg);
    const reopenBtn = $('#btn-submap-reopen-insp', dlg);
    if (!panel || !graph) return;
    panel.classList.toggle('is-mobile-open', !!inspectorOpen);
    if (reopenBtn) reopenBtn.hidden = !!inspectorOpen;

    const node = (selectedId && graph.nodeById[selectedId]) || graph.root;
    if (!node) {
      panel.innerHTML = '<div class="grab submap-insp-grab" aria-hidden="true"></div><div class="submap-insp-empty">Select a node to inspect tools and output.</div>';
      return;
    }
    selectedId = node.id;

    const toolsHtml = (node.tools || []).map((t) => {
      const st = !t.result ? '<span class="st"><span class="spin"></span></span>'
        : t.result.is_error ? `<span class="st err">${icon('x')}</span>` : `<span class="st">${icon('check')}</span>`;
      const pre = (t.result && t.result.text) ? `<pre>${esc(t.result.text)}</pre>` : '';
      return `<details class="tool submap-tool"><summary><span class="ic">${icon('term')}</span><span class="name">${esc(t.name)}</span><span class="arg">${esc(t.arg)}</span>${st}</summary>${pre}</details>`;
    }).join('');

    const msgsHtml = (node.messages || []).length
      ? `<div class="submap-insp-sec"><h4>Messages (${node.messages.length})</h4>${node.messages.map((m) => `<div class="submap-msg-item"><b>From ${esc((graph.nodeById[m.from] && graph.nodeById[m.from].name) || m.from)}:</b> ${esc(m.text)}</div>`).join('')}</div>`
      : '';

    const promptHtml = node.prompt
      ? `<div class="submap-insp-sec"><div class="submap-sec-head"><h4>Prompt</h4><button type="button" class="btn-sm" id="btn-submap-copy-prompt">Copy</button></div><pre class="submap-pre">${esc(node.prompt)}</pre></div>`
      : '';

    const outHtml = node.output
      ? `<div class="submap-insp-sec"><div class="submap-sec-head"><h4>Output</h4><button type="button" class="btn-sm" id="btn-submap-copy-out">Copy</button></div><pre class="submap-pre">${esc(node.output)}</pre></div>`
      : '';

    const metaBits = [
      `<span class="submap-status-pill status-${esc(node.status)}">${esc(statusLabel(node.status))}</span>`,
      node.type ? `<span class="submap-meta-pill">${esc(node.type)}</span>` : '',
      node.model ? `<span class="submap-meta-pill">${esc(node.model)}</span>` : '',
      node.isolation ? `<span class="submap-meta-pill">${esc(node.isolation)}</span>` : '',
    ].filter(Boolean).join('');

    panel.innerHTML = `
      <div class="grab submap-insp-grab" aria-hidden="true"></div>
      <div class="submap-insp-head">
        <div>
          <h3>${esc(node.name)}</h3>
          <div class="submap-insp-pills">${metaBits}</div>
        </div>
        <button type="button" class="icon-btn submap-insp-close" id="btn-submap-insp-close" aria-label="Close inspector">${icon('x')}</button>
      </div>
      <div class="submap-insp-body">
        ${promptHtml}
        <div class="submap-insp-sec">
          <h4>Tool calls (${(node.tools || []).length})</h4>
          ${toolsHtml || '<p class="empty-sub">No tool calls recorded.</p>'}
        </div>
        ${msgsHtml}
        ${outHtml}
      </div>`;

    const cpPrompt = $('#btn-submap-copy-prompt', panel);
    if (cpPrompt) cpPrompt.onclick = () => copyText(node.prompt, cpPrompt);
    const cpOut = $('#btn-submap-copy-out', panel);
    if (cpOut) cpOut.onclick = () => copyText(node.output, cpOut);
    const clBtn = $('#btn-submap-insp-close', panel);
    if (clBtn) {
      clBtn.onclick = () => {
        if (window.innerWidth < 860) {
          inspectorOpen = false;
          panel.classList.remove('is-mobile-open');
          if (reopenBtn) reopenBtn.hidden = false;
        } else {
          selectedId = 'root';
          withViewTransition(() => renderBody());
        }
      };
    }

    // Swipe-to-dismiss bottom sheet behavior on mobile inspector (< 860px)
    let inspY0 = null;
    let inspT0 = 0;
    let inspLastY = 0;
    let inspLastT = 0;
    let inspVel = 0;
    const inspSpring = (gest && gest.createSpring)
      ? gest.createSpring(0, {
          stiffness: 380,
          damping: 32,
          onUpdate: (y) => {
            if (inspY0 === null) panel.style.transform = y > 0.5 ? `translateY(${y.toFixed(1)}px)` : '';
          },
          onRest: () => {
            if (inspY0 === null) panel.style.transform = '';
          },
        })
      : null;

    const headEl = $('.submap-insp-head', panel);
    const grabEl = $('.submap-insp-grab', panel);
    const onInspDown = (e) => {
      if (window.innerWidth >= 860) return;
      if (e.target.closest('button')) return;
      const curY = inspSpring ? inspSpring.getState().value : 0;
      if (inspSpring) inspSpring.stop();
      inspY0 = e.clientY - curY;
      inspT0 = performance.now();
      inspLastY = e.clientY;
      inspLastT = inspT0;
      inspVel = 0;
      panel.setPointerCapture(e.pointerId);
      panel.style.transition = 'none';
    };
    const onInspMove = (e) => {
      if (inspY0 === null) return;
      const now = performance.now();
      inspVel = (e.clientY - inspLastY) / Math.max(1, now - inspLastT);
      inspLastY = e.clientY;
      inspLastT = now;
      const dy = Math.max(0, e.clientY - inspY0);
      if (inspSpring) inspSpring.snap(dy);
      panel.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
    };
    const onInspEnd = (e) => {
      if (inspY0 === null) return;
      const dy = Math.max(0, e.clientY - inspY0);
      const dt = Math.max(1, performance.now() - inspT0);
      const velocity = Math.max(dy / dt, inspVel);
      inspY0 = null;
      panel.style.transition = '';
      if (dy > 70 || (velocity >= 0.45 && dy > 16)) {
        if (inspSpring) inspSpring.stop();
        panel.style.transform = '';
        inspectorOpen = false;
        panel.classList.remove('is-mobile-open');
        if (reopenBtn) reopenBtn.hidden = false;
      } else if (inspSpring) {
        inspSpring.setTarget(0);
      } else {
        panel.style.transform = '';
      }
    };
    if (grabEl) grabEl.onpointerdown = onInspDown;
    if (headEl) headEl.onpointerdown = onInspDown;
    panel.onpointermove = onInspMove;
    panel.onpointerup = onInspEnd;
    panel.onpointercancel = onInspEnd;
  }

  function applyTransform() {
    const stage = $('#submap-stage', dlg);
    if (stage) {
      stage.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    }
    const pct = $('#submap-zoom-pct', dlg);
    if (pct) pct.textContent = `${Math.round(zoom * 100)}%`;
  }

  function fitLayout(layout, animate = true) {
    const wrap = $('#submap-canvas-wrap', dlg);
    if (!wrap || !layout) return;
    const rect = wrap.getBoundingClientRect();
    const availW = Math.max(240, rect.width - 32);
    const availH = Math.max(200, rect.height - 32);
    const nextZoom = Math.max(0.45, Math.min(1.05, Math.min(availW / layout.width, availH / layout.height)));
    const nextPanX = Math.max(12, Math.round((rect.width - layout.width * nextZoom) / 2));
    const nextPanY = 20;
    setCanvasTransform(nextPanX, nextPanY, nextZoom, animate);
  }

  function renderTreeRows(graph, parentId, depth, out) {
    const children = graph.nodes.filter((n) => !n.isRoot && n.parentId === parentId);
    for (const n of children) {
      const matches = statusFilter === 'all'
        || (statusFilter === 'error' ? (n.status === 'error' || n.status === 'killed' || n.status === 'stopped') : n.status === statusFilter);
      if (matches) {
        out.push(`<button type="button" class="submap-tree-row${selectedId === n.id ? ' is-selected' : ''} status-${esc(n.status)}" style="--tree-depth:${depth}" data-pick-node="${esc(n.id)}">
          <span class="submap-node-dot status-${esc(n.status)}"></span>
          <div class="submap-tree-info">
            <span class="submap-tree-name">${esc(n.name)}</span>
            <span class="submap-tree-meta">${esc(n.type)}${n.model ? ' · ' + esc(n.model) : ''} · ${n.toolCount} tool${n.toolCount === 1 ? '' : 's'}</span>
          </div>
          <span class="submap-status-pill status-${esc(n.status)}">${esc(statusLabel(n.status))}</span>
        </button>`);
      }
      renderTreeRows(graph, n.id, depth + 1, out);
    }
  }

  function renderBody() {
    const graph = currentGraph();
    const sub = $('#submap-subtitle', dlg);
    const stageHost = $('#submap-viewport', dlg);
    if (!stageHost) return;

    if (!graph) {
      if (sub) sub.textContent = 'No subagents spawned yet';
      stageHost.innerHTML = `<div class="empty">${icon('network')}<b>No subagents found</b><p class="empty-sub">Start an agent chat that delegates work to subagents or a swarm, then open this map.</p></div>`;
      return;
    }

    const s = graph.stats;
    if (sub) {
      sub.textContent = `${s.totalSubagents} subagent${s.totalSubagents === 1 ? '' : 's'} · ${s.runningCount} running · ${s.totalTools} tools`;
    }

    if (viewMode === 'tree') {
      const rows = [
        `<button type="button" class="submap-tree-row${selectedId === 'root' || !selectedId ? ' is-selected' : ''} status-${esc(graph.root.status)}" style="--tree-depth:0" data-pick-node="root">
          <span class="submap-node-dot status-${esc(graph.root.status)}"></span>
          <div class="submap-tree-info">
            <span class="submap-tree-name">${esc(graph.root.name)}</span>
            <span class="submap-tree-meta">Coordinator · ${esc(graph.root.type)} · ${graph.root.toolCount} direct tools</span>
          </div>
          <span class="submap-status-pill status-${esc(graph.root.status)}">${esc(statusLabel(graph.root.status))}</span>
        </button>`,
      ];
      renderTreeRows(graph, 'root', 1, rows);
      stageHost.innerHTML = `<div class="submap-tree">${rows.join('')}${s.totalSubagents === 0 ? '<p class="empty-sub submap-empty-hint">This chat has not spawned any subagents yet.</p>' : ''}</div>`;
    } else {
      const layout = subUtil.layoutSubagentGraph(graph, { statusFilter });
      const edgesSvg = layout.edges.map((e) => {
        const cls = ['submap-edge', e.kind, e.running ? 'running' : ''].filter(Boolean).join(' ');
        return `<path class="${cls}" d="${e.path}"/>`;
      }).join('');
      const nodesHtml = layout.nodes.map((n) => {
        const isSel = selectedId === n.id || (!selectedId && n.isRoot);
        return `<button type="button" class="submap-node status-${esc(n.status)}${n.isRoot ? ' is-root' : ''}${isSel ? ' is-selected' : ''}" data-pick-node="${esc(n.id)}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px">
          <div class="submap-node-top">
            <span class="submap-node-dot status-${esc(n.status)}"></span>
            <span class="submap-node-type">${esc(n.isRoot ? 'Coordinator' : n.type)}</span>
            <span class="submap-node-tools">${n.toolCount}t</span>
          </div>
          <div class="submap-node-title">${esc(n.name)}</div>
          <div class="submap-node-foot">
            <span>${esc(statusLabel(n.status))}</span>
            ${n.model ? `<span>${esc(n.model)}</span>` : ''}
          </div>
        </button>`;
      }).join('');

      stageHost.innerHTML = `
        <div class="submap-canvas-wrap" id="submap-canvas-wrap">
          <div class="submap-stage" id="submap-stage" style="width:${layout.width}px;height:${layout.height}px">
            <svg class="submap-edges" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">${edgesSvg}</svg>
            ${nodesHtml}
          </div>
          <div class="submap-zoom-controls">
            <button type="button" class="btn-sm" id="btn-submap-zout" aria-label="Zoom out" title="Zoom out (-)">-</button>
            <span class="submap-zoom-pct" id="submap-zoom-pct">${Math.round(zoom * 100)}%</span>
            <button type="button" class="btn-sm" id="btn-submap-fit" title="Fit to screen (F)">Fit <kbd class="kbd-hint">F</kbd></button>
            <button type="button" class="btn-sm" id="btn-submap-zin" aria-label="Zoom in" title="Zoom in (+)">+</button>
          </div>
        </div>`;

      const wrap = $('#submap-canvas-wrap', stageHost);
      let drag = null;
      wrap.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.submap-node, .submap-zoom-controls')) return;
        setCanvasTransform(panX, panY, zoom, false);
        drag = { x: e.clientX, y: e.clientY, px: panX, py: panY };
        wrap.setPointerCapture(e.pointerId);
      });
      wrap.addEventListener('pointermove', (e) => {
        if (!drag) return;
        setCanvasTransform(drag.px + (e.clientX - drag.x), drag.py + (e.clientY - drag.y), zoom, false);
      });
      const endDrag = () => { drag = null; };
      wrap.addEventListener('pointerup', endDrag);
      wrap.addEventListener('pointercancel', endDrag);
      wrap.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const nextZ = Math.max(0.35, Math.min(1.8, zoom * factor));
        setCanvasTransform(panX, panY, nextZ, false);
      }, { passive: false });

      $('#btn-submap-zin', wrap).onclick = () => setCanvasTransform(panX, panY, Math.min(1.8, zoom * 1.18), true);
      $('#btn-submap-zout', wrap).onclick = () => setCanvasTransform(panX, panY, Math.max(0.35, zoom / 1.18), true);
      $('#btn-submap-fit', wrap).onclick = () => fitLayout(layout, true);

      if (needsAutoFit) {
        needsAutoFit = false;
        requestAnimationFrame(() => fitLayout(layout, false));
      } else {
        applyTransform();
      }
    }

    $$('[data-pick-node]', stageHost).forEach((btn) => {
      btn.onclick = () => {
        selectedId = btn.dataset.pickNode;
        inspectorOpen = true;
        withViewTransition(() => renderBody());
      };
    });

    renderInspector(graph);
  }

  body.innerHTML = `
    <header class="bar viewer-bar submap-bar">
      <button type="button" class="icon-btn" id="btn-submap-back" aria-label="Close subagents map">${icon('back')}</button>
      <div class="titles">
        <h2>Subagents map</h2>
        <span class="sub" id="submap-subtitle">Loading…</span>
      </div>
      <select class="submap-chat-sel" id="submap-chat-sel" aria-label="Select chat" hidden></select>
      <div class="submap-mode-toggle" role="tablist">
        <button type="button" class="btn-sm${viewMode === 'map' ? ' is-active' : ''}" data-submap-mode="map" title="Map view (1)">Map <kbd class="kbd-hint">1</kbd></button>
        <button type="button" class="btn-sm${viewMode === 'tree' ? ' is-active' : ''}" data-submap-mode="tree" title="Tree view (2)">Tree <kbd class="kbd-hint">2</kbd></button>
      </div>
      <button type="button" class="btn-sm submap-cmdk-btn" id="btn-submap-cmdk" title="Command menu (${esc(fmtKey('Mod+K'))})"><kbd class="kbd-hint">${esc(fmtKey('Mod+K'))}</kbd></button>
    </header>
    <div class="submap-filters">
      <button type="button" class="submap-filter is-active" data-submap-filter="all">All</button>
      <button type="button" class="submap-filter" data-submap-filter="running">Running</button>
      <button type="button" class="submap-filter" data-submap-filter="done">Done</button>
      <button type="button" class="submap-filter" data-submap-filter="error">Errors</button>
      <button type="button" class="submap-filter submap-reopen-insp" id="btn-submap-reopen-insp"${inspectorOpen ? ' hidden' : ''}>Inspector</button>
    </div>
    <div class="submap-body">
      <div class="submap-viewport" id="submap-viewport"></div>
      <aside class="submap-inspector" id="submap-inspector" aria-label="Subagent inspector"></aside>
    </div>`;

  $('#btn-submap-back', dlg).onclick = () => dlg.close();
  const chatSel = $('#submap-chat-sel', dlg);
  if (chatSel) {
    chatSel.onchange = async () => {
      const vp = $('#submap-viewport', dlg);
      const insp = $('#submap-inspector', dlg);
      const cancelVp = vp ? scheduleDelayedSkeleton(vp, () => submapSkeletonHtml(viewMode), 300) : () => {};
      const cancelInsp = insp ? scheduleDelayedSkeleton(insp, submapInspectorSkeletonHtml, 300) : () => {};
      try {
        targetChat = await getJSON('/chats/' + encodeURIComponent(chatSel.value));
        cancelVp(); cancelInsp();
        selectedId = null;
        needsAutoFit = true;
        if (state.subagentsViewer) state.subagentsViewer.chatId = targetChat.id;
        renderBody();
      } catch (e) {
        cancelVp(); cancelInsp();
        handleErr(e);
      }
    };
  }

  $$('[data-submap-mode]', dlg).forEach((btn) => {
    btn.onclick = () => {
      viewMode = btn.dataset.submapMode;
      $$('[data-submap-mode]', dlg).forEach((b) => b.classList.toggle('is-active', b === btn));
      needsAutoFit = viewMode === 'map';
      withViewTransition(() => renderBody());
    };
  });

  $$('[data-submap-filter]:not(#btn-submap-reopen-insp)', dlg).forEach((btn) => {
    btn.onclick = () => {
      statusFilter = btn.dataset.submapFilter;
      $$('[data-submap-filter]:not(#btn-submap-reopen-insp)', dlg).forEach((b) => b.classList.toggle('is-active', b === btn));
      needsAutoFit = viewMode === 'map';
      withViewTransition(() => renderBody());
    };
  });

  const reopenInspBtn = $('#btn-submap-reopen-insp', dlg);
  if (reopenInspBtn) {
    reopenInspBtn.onclick = () => {
      inspectorOpen = true;
      const panel = $('#submap-inspector', dlg);
      if (panel) panel.classList.add('is-mobile-open');
      reopenInspBtn.hidden = true;
    };
  }

  state.subagentsViewer = {
    dlg,
    chatId: targetChat ? targetChat.id : '',
    refresh: () => renderBody(),
    setMode: (mode) => {
      if (mode !== 'map' && mode !== 'tree') return;
      viewMode = mode;
      $$('[data-submap-mode]', dlg).forEach((b) => b.classList.toggle('is-active', b.dataset.submapMode === mode));
      needsAutoFit = viewMode === 'map';
      withViewTransition(() => renderBody());
    },
    setFilter: (f) => {
      statusFilter = f;
      $$('[data-submap-filter]:not(#btn-submap-reopen-insp)', dlg).forEach((b) => b.classList.toggle('is-active', b.dataset.submapFilter === f));
      needsAutoFit = viewMode === 'map';
      withViewTransition(() => renderBody());
    },
    fit: () => {
      const g = currentGraph();
      if (g && viewMode === 'map') fitLayout(subUtil.layoutSubagentGraph(g, { statusFilter }), true);
    },
    zoomIn: () => setCanvasTransform(panX, panY, Math.min(1.8, zoom * 1.18), true),
    zoomOut: () => setCanvasTransform(panX, panY, Math.max(0.35, zoom / 1.18), true),
    selectNode: (id) => { selectedId = id; inspectorOpen = true; withViewTransition(() => renderBody()); },
    getGraph: () => currentGraph(),
  };

  const subCmdk = $('#btn-submap-cmdk', dlg);
  if (subCmdk) subCmdk.onclick = () => openCommandMenu();

  renderChatSwitcher();
  if (targetChat) {
    renderBody();
  }
  revalidateSubagents(true);
}

/* ===================== routing ===================== */
async function route() {
  if (!token) return showLogin();
  if (!state.lockChecked) {
    state.lockChecked = true;
    if (localStorage.getItem('ag_lock_enabled') === '1' && !sessionStorage.getItem('ag_unlock')) {
      promptUnlock();
    }
    getJSON('/lock/status').then((lk) => {
      state.lockEnabled = !!lk.enabled && lk.available !== false;   // never trap the user behind a lock the server cannot verify
      state.lockIdleMinutes = lk.idle_minutes || 5;
      if (state.lockEnabled) {
        try { localStorage.setItem('ag_lock_enabled', '1'); } catch {}
        if (!sessionStorage.getItem('ag_unlock')) {
          promptUnlock();
        }
      } else {
        try { localStorage.removeItem('ag_lock_enabled'); } catch {}
        document.body.classList.remove('is-locked');
        const ov = $('#lock-overlay');
        if (ov && ov.open) ov.close();
        if (unlockResolve) {
          unlockResolve(null);
          activeUnlockPromise = null;
        }
      }
    }).catch(() => {});
  }
  mountShell();
  const shell = $('.shell');
  if (!state.chats.length) {
    try {
      const cachedFolders = localStorage.getItem('ag_cached_folders');
      if (cachedFolders) {
        const parsedF = JSON.parse(cachedFolders);
        if (parsedF && typeof parsedF === 'object') state.folders = parsedF;
      }
      const cached = localStorage.getItem('ag_cached_chats');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length) {
          state.chats = parsed;
          renderList();
        }
      }
    } catch {}
  }
  const mc = location.hash.match(/^#\/c\/([0-9a-f]{32})(?:\?(.*))?$/);
  const nextId = mc ? mc[1] : null;
  const prevId = cur && cur.chat ? cur.chat.id : null;
  const swap = () => {
    if (mc) {
      shell.dataset.view = 'chat';
      const params = new URLSearchParams(mc[2] || '');
      return openChat(mc[1], params.get('approval'));
    }
    shell.dataset.view = 'list';
    teardownChat();
    showEmptyPane();
    renderList();
    return null;
  };
  // Moving between the list and a chat (or between chats) cross-fades, and the chat's title moves from its row in
  // the list to the header (and back). Skipped on first load and with reduced motion (see withViewTransition).
  const moving = state.routedOnce && (nextId ? nextId !== prevId : !!prevId);
  state.routedOnce = true;
  if (!moving || typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    await swap();
  } else {
    const rowTitle = (id) => {
      const el = id && document.querySelector(`.chat-item[data-chat-id="${CSS.escape(id)}"] .title`);
      return el && el.getClientRects().length ? el : null;
    };
    const fromEl = nextId ? rowTitle(nextId) : $('#title');
    let toEl = null;
    if (fromEl) fromEl.style.viewTransitionName = 'chat-title';
    let opened = null;
    const vt = withViewTransition(() => {
      if (fromEl) fromEl.style.viewTransitionName = '';
      opened = swap();
      toEl = nextId ? $('#title') : rowTitle(prevId);
      if (fromEl && toEl) toEl.style.viewTransitionName = 'chat-title';
    });
    const clearNames = () => {
      if (fromEl) fromEl.style.viewTransitionName = '';
      if (toEl) toEl.style.viewTransitionName = '';
    };
    if (vt && vt.updateCallbackDone) {
      vt.finished.then(clearNames, clearNames);
      await vt.updateCallbackDone.catch(() => {});
    }
    await opened;
  }
  refreshList();
}
addEventListener('hashchange', route);
route();

document.addEventListener('click', (e) => {
  if (e.target.closest('#btn-side-expand')) {
    toggleSidebar(false);
  } else if (e.target.closest('#btn-side-hide')) {
    toggleSidebar(true);
  }
});

function openCommandMenu() {
  const existing = $('#cmdk-dialog');
  if (existing) {
    existing.close();
    return;
  }
  const tUtil = window.TerminalUtil || (typeof TerminalUtil !== 'undefined' ? TerminalUtil : null);
  const originEl = document.activeElement;

  const items = [];
  const tv = state.termViewer && state.termViewer.dlg && state.termViewer.dlg.open ? state.termViewer : null;
  const sv = state.subagentsViewer && state.subagentsViewer.dlg && state.subagentsViewer.dlg.open ? state.subagentsViewer : null;

  if (tv) {
    const ctx = tv.getContext();
    items.push(
      { group: 'Terminal', label: 'New terminal session', icon: 'plus', keywords: 'powershell shell spawn', run: () => tv.showLauncher() },
      { group: 'Terminal', label: 'Manage favorite commands', icon: 'star', shortcut: 'Mod+Shift+F', keywords: 'favorites presets', run: () => tv.openFavorites() },
      { group: 'Terminal', label: 'Clear terminal output', icon: 'trash', shortcut: 'Ctrl+L', keywords: 'cls clear screen', run: () => tv.clearActive() },
      { group: 'Terminal', label: 'Send interrupt (Ctrl+C)', icon: 'zap', keywords: 'sigint stop cancel', run: () => tv.interruptActive() },
      { group: 'Terminal', label: 'Rename active terminal tab', icon: 'edit', keywords: 'title tab', run: () => tv.renameActive() },
      { group: 'Terminal', label: 'Restart active terminal', icon: 'play', keywords: 'rerun reboot', run: () => tv.restartActive() },
    );
    for (const sess of (ctx.sessions || [])) {
      items.push({
        group: 'Terminal Tabs',
        label: `Switch to ${sess.title || sess.label}`,
        subtitle: `${sess.shell} · ${sess.project}`,
        icon: 'term',
        keywords: `${sess.shell} ${sess.project} tab`,
        run: () => tv.selectSession(sess.id),
      });
    }
    for (const fav of (ctx.favorites || [])) {
      items.push({
        group: 'Favorite Commands',
        label: `Run: ${fav.label}`,
        subtitle: fav.command,
        icon: 'star',
        keywords: `favorite command ${fav.command} ${fav.shell || ''}`,
        run: () => tv.runFavorite(fav),
      });
    }
  }

  if (sv) {
    items.push(
      { group: 'Subagents Map', label: 'Switch to Map view', icon: 'network', shortcut: '1', keywords: 'graph canvas', run: () => sv.setMode('map') },
      { group: 'Subagents Map', label: 'Switch to Tree view', icon: 'outline', shortcut: '2', keywords: 'list hierarchy', run: () => sv.setMode('tree') },
      { group: 'Subagents Map', label: 'Fit graph to screen', icon: 'grid', shortcut: 'F', keywords: 'center reset zoom', run: () => sv.fit() },
      { group: 'Subagents Map', label: 'Zoom in', icon: 'plus', shortcut: '+', keywords: 'magnify', run: () => sv.zoomIn() },
      { group: 'Subagents Map', label: 'Zoom out', icon: 'back', shortcut: '-', keywords: 'shrink', run: () => sv.zoomOut() },
      { group: 'Subagents Map', label: 'Filter: All subagents', icon: 'network', keywords: 'status', run: () => sv.setFilter('all') },
      { group: 'Subagents Map', label: 'Filter: Running only', icon: 'play', keywords: 'active status', run: () => sv.setFilter('running') },
      { group: 'Subagents Map', label: 'Filter: Errors & stopped', icon: 'warn', keywords: 'failed status', run: () => sv.setFilter('error') },
    );
    const graph = sv.getGraph();
    if (graph && Array.isArray(graph.nodes)) {
      for (const n of graph.nodes) {
        items.push({
          group: 'Subagent Nodes',
          label: `Inspect: ${n.name}`,
          subtitle: `${n.isRoot ? 'Coordinator' : n.type} · ${n.status} · ${n.toolCount} tools`,
          icon: 'network',
          keywords: `${n.type} ${n.model || ''} ${n.status}`,
          run: () => sv.selectNode(n.id),
        });
      }
    }
  }

  if (!tv && (!state.info || state.info.terminals !== false)) {
    items.push({ group: 'Navigation', label: 'Open Terminals (PowerShell & shells)', icon: 'term', shortcut: 'Mod+Shift+T', keywords: 'powershell cmd bash repl', run: () => openTerminals() });
    const knownFavs = (state.termFavorites && state.termFavorites.length)
      ? state.termFavorites
      : readCachedJSON('ag_cached_term_favorites', []);
    for (const fav of knownFavs.slice(0, 12)) {
      items.push({
        group: 'Favorite Commands',
        label: `Terminal favorite: ${fav.label}`,
        subtitle: fav.command,
        icon: 'star',
        keywords: `powershell terminal ${fav.command}`,
        run: async () => {
          await openTerminals(fav.project || '');
          if (state.termViewer && state.termViewer.runFavorite) {
            state.termViewer.runFavorite(fav);
          }
        },
      });
    }
  }
  if (!sv) {
    items.push({ group: 'Navigation', label: 'Open Subagents map', icon: 'network', shortcut: 'Mod+Shift+M', keywords: 'swarm tree graph', run: () => openSubagentsMap() });
  }
  items.push(
    { group: 'Actions', label: 'New chat', icon: 'plus', keywords: 'create agent conversation', run: () => openNewChat() },
    { group: 'Actions', label: 'Usage limits', icon: 'gauge', keywords: 'quota claude codex', run: () => openLimits() },
    { group: 'Actions', label: 'Toggle sidebar', icon: 'sidebar', shortcut: 'Mod+B', keywords: 'collapse expand', run: () => toggleSidebar() },
  );
  if (state.info && state.info.file_viewer !== false && state.info.projects && state.info.projects.length) {
    items.push({ group: 'Navigation', label: 'Browse project files', icon: 'folder', keywords: 'files explorer', run: () => openProjectFilesPicker() });
  }
  const closeViewers = () => {
    if (tv) tv.dlg.close();
    if (sv) sv.dlg.close();
  };
  if (cur && cur.chat && !tv && !sv) {
    const c = cur.chat;
    items.push(
      { group: 'This chat', label: 'Rename chat', icon: 'edit', keywords: 'title name', run: () => renameChat() },
      { group: 'This chat', label: c.pinned ? 'Unpin chat' : 'Pin chat', icon: 'pin', keywords: 'favorite top', run: () => togglePin() },
      { group: 'This chat', label: 'Change model', icon: 'chev', keywords: 'model opus sonnet gpt', run: () => openModelPicker() },
      { group: 'This chat', label: 'Changes', icon: 'diff', keywords: 'git diff uncommitted', run: () => openChanges() },
      { group: 'This chat', label: 'Export as Markdown', icon: 'download', keywords: 'save download md', run: () => exportChat() },
    );
    if (state.info && state.info.file_viewer) {
      items.push({ group: 'This chat', label: 'Files in this project', icon: 'folder', keywords: 'browse explorer', run: () => openFiles() });
    }
    if ((state.quick[c.project] || []).length) {
      items.push({ group: 'This chat', label: 'Quick commands', icon: 'term', keywords: 'run script', run: () => openQuickCommands() });
    }
    if (c.provider === 'claude' && c.session_id) {
      items.push({ group: 'This chat', label: 'Continue on the computer', icon: 'term', keywords: 'desktop resume', run: () => openContinueDeskCmd() });
    }
    items.push({ group: 'This chat', label: 'Delete chat', icon: 'trash', keywords: 'remove', run: () => deleteChat() });
  }
  if (location.hash.startsWith('#/c/')) {
    items.push({ group: 'Navigation', label: 'All chats', icon: 'back', keywords: 'home list back', run: () => { closeViewers(); location.hash = '#/'; } });
  }
  if (state.info && state.info.has_schedules) {
    items.push({ group: 'Navigation', label: 'Schedules', icon: 'clock', keywords: 'cron scheduled jobs', run: () => openSchedules() });
  }
  if (!state.info || state.info.allow_open_folder !== false) {
    items.push({ group: 'Settings', label: 'Open folder…', icon: 'folderPlus', keywords: 'project add', run: () => openFolderFromSidebar() });
  }
  const pushOn = LS.get('ag_push') === '1';
  const enterOn = isEnterToSend();
  items.push(
    { group: 'Settings', label: 'Pair a device', icon: 'qr', keywords: 'qr phone link', run: () => openPair() },
    { group: 'Settings', label: 'Devices', icon: 'phone', keywords: 'paired tokens revoke', run: () => openDevices() },
    { group: 'Settings', label: 'App lock', icon: 'lock', keywords: 'passkey face id security', run: () => openAppLock() },
    { group: 'Settings', label: pushOn ? 'Turn off notifications' : 'Turn on notifications', icon: 'bell', keywords: 'push alerts', run: () => (pushOn ? disablePush() : enablePush()) },
    {
      group: 'Settings',
      label: `Enter sends: turn ${enterOn ? 'off' : 'on'}`,
      icon: 'up',
      keywords: 'keyboard composer return',
      run: () => {
        LS.set('ag_enter_to_send', enterOn ? '0' : '1');
        updateComposerEnterHint();
        toast(`Enter to send ${enterOn ? 'off' : 'on'}`);
      },
    },
  );
  if (state.info && state.info.cloud) {
    items.push({ group: 'Settings', label: 'Cloud machine', icon: 'cloud', keywords: 'vm azure start stop', run: () => openCloud() });
  }
  // The newest chats show with an empty search; every chat is searchable by name, project or agent.
  for (const [ci, c] of (state.chats || []).entries()) {
    items.push({
      searchOnly: ci >= 12,
      group: ci >= 12 ? 'Chats' : 'Recent Chats',
      label: c.title || 'Chat',
      subtitle: `${providerLabel(c.provider)} · ${c.project}`,
      icon: 'chat',
      keywords: `${c.project} ${c.provider}`,
      run: () => {
        closeViewers();
        location.hash = '#/c/' + c.id;
      },
    });
  }

  const dlg = document.createElement('dialog');
  dlg.id = 'cmdk-dialog';
  dlg.className = 'cmdk-dialog';
  dlg.setAttribute('aria-label', 'Command menu');
  dlg.innerHTML = `
    <div class="cmdk-head">
      ${icon('search')}
      <input id="cmdk-input" type="search" placeholder="Type a command, favorite, node, or chat…" autocomplete="off" spellcheck="false" aria-autocomplete="list" aria-controls="cmdk-list">
      <kbd class="kbd-hint">Esc</kbd>
      <button type="button" class="icon-btn cmdk-close" data-close aria-label="Close command menu">${icon('x')}</button>
    </div>
    <div class="cmdk-list" id="cmdk-list" role="listbox"></div>`;
  document.body.appendChild(dlg);

  const browseItems = items.filter((it) => !it.searchOnly);
  let filtered = browseItems.slice();
  let activeIdx = 0;
  const inp = $('#cmdk-input', dlg);
  const listEl = $('#cmdk-list', dlg);

  function closeCmdk() {
    dlg.close();
  }

  function runItem(it) {
    closeCmdk();
    if (it && typeof it.run === 'function') it.run();
  }

  function renderCmdk() {
    if (!filtered.length) {
      listEl.innerHTML = '<div class="cmdk-empty">No matching commands.</div>';
      inp.removeAttribute('aria-activedescendant');
      return;
    }
    if (activeIdx < 0) activeIdx = 0;
    if (activeIdx >= filtered.length) activeIdx = filtered.length - 1;

    let lastGroup = '';
    const html = [];
    filtered.forEach((it, idx) => {
      if (it.group && it.group !== lastGroup) {
        lastGroup = it.group;
        html.push(`<div class="cmdk-group">${esc(it.group)}</div>`);
      }
      const isAct = idx === activeIdx;
      const kbd = it.shortcut ? `<kbd class="kbd-hint">${esc(fmtKey(it.shortcut))}</kbd>` : '';
      const sub = it.subtitle ? `<span class="cmdk-sub">${esc(it.subtitle)}</span>` : '';
      html.push(`<button type="button" id="cmdk-opt-${idx}" role="option" aria-selected="${isAct ? 'true' : 'false'}" class="cmdk-row${isAct ? ' is-active' : ''}" data-cmdk-i="${idx}">
        ${icon(it.icon || 'term')}
        <span class="cmdk-text"><span class="cmdk-label">${esc(it.label)}</span>${sub}</span>
        ${kbd}
      </button>`);
    });
    listEl.innerHTML = html.join('');
    inp.setAttribute('aria-activedescendant', `cmdk-opt-${activeIdx}`);
    const actEl = $(`#cmdk-opt-${activeIdx}`, listEl);
    if (actEl && actEl.scrollIntoView) actEl.scrollIntoView({ block: 'nearest' });

    $$('[data-cmdk-i]', listEl).forEach((btn) => {
      btn.onclick = () => runItem(filtered[+btn.dataset.cmdkI]);
    });
  }

  inp.oninput = () => {
    filtered = inp.value.trim() ? (tUtil ? tUtil.filterCommandItems(items, inp.value) : items) : browseItems.slice();
    activeIdx = 0;
    renderCmdk();
  };

  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length) activeIdx = (activeIdx + 1) % filtered.length;
      renderCmdk();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length) activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
      renderCmdk();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeIdx]) runItem(filtered[activeIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCmdk();
    }
  });

  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) closeCmdk();
  });

  dlg.addEventListener('close', () => {
    dlg.remove();
    updateSheetOpen();
    if (originEl && originEl.focus) {
      try { originEl.focus(); } catch {}
    }
  });

  dlg.showModal();
  updateSheetOpen();
  renderCmdk();
  inp.focus();
}

window.addEventListener('keydown', (e) => {
  const tUtil = window.TerminalUtil || (typeof TerminalUtil !== 'undefined' ? TerminalUtil : null);
  const mod = e.ctrlKey || e.metaKey;
  const key = (e.key || '').toLowerCase();
  const typing = tUtil ? tUtil.isTypingInField(e.target) : false;

  if (e.ctrlKey && !e.metaKey && e.target && e.target.closest && e.target.closest('.xterm')) return;

  if (mod && !e.shiftKey && key === 'k') {
    e.preventDefault();
    openCommandMenu();
    return;
  }

  const tv = state.termViewer && state.termViewer.dlg && state.termViewer.dlg.open ? state.termViewer : null;
  if (tv) {
    if (e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'l') {
      e.preventDefault();
      tv.clearActive();
      return;
    }
    if (mod && e.shiftKey && key === 'f') {
      e.preventDefault();
      tv.openFavorites();
      return;
    }
  }

  if (typing) return;

  if (mod && !e.shiftKey && key === 'b') {
    e.preventDefault();
    toggleSidebar();
    return;
  }
  if (mod && e.shiftKey && key === 't') {
    e.preventDefault();
    openTerminals();
    return;
  }
  if (mod && e.shiftKey && key === 'm') {
    e.preventDefault();
    openSubagentsMap();
    return;
  }

  const sv = state.subagentsViewer && state.subagentsViewer.dlg && state.subagentsViewer.dlg.open ? state.subagentsViewer : null;
  if (sv && !mod && !e.altKey) {
    if (e.key === '1') { e.preventDefault(); sv.setMode('map'); }
    else if (e.key === '2') { e.preventDefault(); sv.setMode('tree'); }
    else if (key === 'f') { e.preventDefault(); sv.fit(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); sv.zoomIn(); }
    else if (e.key === '-') { e.preventDefault(); sv.zoomOut(); }
  }
});

window.addEventListener('online', () => {
  const b = $('#offline-banner');
  if (b) b.hidden = true;
  lastRevalidate = 0;
  revalidateVisible();
});
window.addEventListener('offline', () => {
  const b = $('#offline-banner');
  if (b) b.hidden = false;
});

if ('serviceWorker' in navigator) {
  // When an updated service worker takes over, reload once so the new UI files are used
  // right away instead of on the next launch. Skipped on the very first install.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloadedForUpdate) return;
    if (document.querySelector('dialog[open]') || (cur && cur.live)) {
      swReloadPending = true;
      return;
    }
    swReloadedForUpdate = true;
    location.reload();
  });
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
}
