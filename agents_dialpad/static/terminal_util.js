'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TerminalUtil = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const FG_CLASSES = {
    30: 'ansi-fg-black',
    31: 'ansi-fg-red',
    32: 'ansi-fg-green',
    33: 'ansi-fg-yellow',
    34: 'ansi-fg-blue',
    35: 'ansi-fg-magenta',
    36: 'ansi-fg-cyan',
    37: 'ansi-fg-white',
    90: 'ansi-fg-bright-black',
    91: 'ansi-fg-bright-red',
    92: 'ansi-fg-bright-green',
    93: 'ansi-fg-bright-yellow',
    94: 'ansi-fg-bright-blue',
    95: 'ansi-fg-bright-magenta',
    96: 'ansi-fg-bright-cyan',
    97: 'ansi-fg-bright-white',
  };

  const BG_CLASSES = {
    40: 'ansi-bg-black',
    41: 'ansi-bg-red',
    42: 'ansi-bg-green',
    43: 'ansi-bg-yellow',
    44: 'ansi-bg-blue',
    45: 'ansi-bg-magenta',
    46: 'ansi-bg-cyan',
    47: 'ansi-bg-white',
    100: 'ansi-bg-bright-black',
    101: 'ansi-bg-bright-red',
    102: 'ansi-bg-bright-green',
    103: 'ansi-bg-bright-yellow',
    104: 'ansi-bg-bright-blue',
    105: 'ansi-bg-bright-magenta',
    106: 'ansi-bg-bright-cyan',
    107: 'ansi-bg-bright-white',
  };

  const BASE16_RGB = [
    'rgb(24, 24, 27)',
    'rgb(220, 38, 38)',
    'rgb(22, 163, 74)',
    'rgb(202, 138, 4)',
    'rgb(37, 99, 235)',
    'rgb(147, 51, 234)',
    'rgb(8, 145, 178)',
    'rgb(228, 228, 231)',
    'rgb(113, 113, 122)',
    'rgb(248, 113, 113)',
    'rgb(74, 222, 128)',
    'rgb(250, 204, 21)',
    'rgb(96, 165, 250)',
    'rgb(192, 132, 252)',
    'rgb(34, 211, 238)',
    'rgb(250, 250, 250)',
  ];

  function color256ToRgb(n) {
    const idx = Number(n);
    if (!Number.isInteger(idx) || idx < 0 || idx > 255) return null;
    if (idx < 16) return BASE16_RGB[idx];
    if (idx >= 232) {
      const v = 8 + (idx - 232) * 10;
      return `rgb(${v}, ${v}, ${v})`;
    }
    const c = idx - 16;
    const r = Math.floor(c / 36);
    const g = Math.floor((c % 36) / 6);
    const b = c % 6;
    const step = (k) => (k === 0 ? 0 : 55 + k * 40);
    return `rgb(${step(r)}, ${step(g)}, ${step(b)})`;
  }

  function resolveCarriageReturns(text) {
    const normalized = String(text ?? '').replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');
    return lines.map((line) => {
      if (!line.includes('\r')) return line;
      const parts = line.split('\r');
      let out = '';
      for (const p of parts) {
        if (p.length >= out.length) {
          out = p;
        } else {
          out = p + out.slice(p.length);
        }
      }
      return out;
    }).join('\n');
  }

  function stripNonSgrEscapes(text) {
    // Strip OSC sequences (\x1b]...\x07 or \x1b]...\x1b\\)
    let clean = text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');
    // Strip non-SGR CSI sequences (ending in letters other than 'm')
    clean = clean.replace(/\x1b\[[0-9;?]*[A-LN-Za-ln-z~@`]/g, '');
    // Strip single-char ESC sequences (e.g. ESC =, ESC >, ESC ( B)
    clean = clean.replace(/\x1b[()#][A-Za-z0-9]/g, '');
    clean = clean.replace(/\x1b[=><A-Za-z]/g, '');
    return clean;
  }

  function styleAttrs(st) {
    const classes = [];
    if (st.bold) classes.push('ansi-bold');
    if (st.dim) classes.push('ansi-dim');
    if (st.italic) classes.push('ansi-italic');
    if (st.underline) classes.push('ansi-underline');
    if (st.fgClass) classes.push(st.fgClass);
    if (st.bgClass) classes.push(st.bgClass);

    const styles = [];
    if (st.fgRgb) styles.push(`color:${st.fgRgb}`);
    if (st.bgRgb) styles.push(`background-color:${st.bgRgb}`);

    if (!classes.length && !styles.length) return '';
    let attr = '';
    if (classes.length) attr += ` class="${classes.join(' ')}"`;
    if (styles.length) attr += ` style="${styles.join(';')}"`;
    return attr;
  }

  function applySgrCodes(st, paramStr) {
    const rawParts = paramStr === '' ? [0] : paramStr.split(';').map((x) => parseInt(x, 10));
    let i = 0;
    while (i < rawParts.length) {
      const code = Number.isNaN(rawParts[i]) ? 0 : rawParts[i];
      if (code === 0) {
        st.bold = false;
        st.dim = false;
        st.italic = false;
        st.underline = false;
        st.fgClass = '';
        st.bgClass = '';
        st.fgRgb = '';
        st.bgRgb = '';
      } else if (code === 1) {
        st.bold = true;
      } else if (code === 2) {
        st.dim = true;
      } else if (code === 3) {
        st.italic = true;
      } else if (code === 4) {
        st.underline = true;
      } else if (code === 22) {
        st.bold = false;
        st.dim = false;
      } else if (code === 23) {
        st.italic = false;
      } else if (code === 24) {
        st.underline = false;
      } else if (code === 39) {
        st.fgClass = '';
        st.fgRgb = '';
      } else if (code === 49) {
        st.bgClass = '';
        st.bgRgb = '';
      } else if (FG_CLASSES[code]) {
        st.fgClass = FG_CLASSES[code];
        st.fgRgb = '';
      } else if (BG_CLASSES[code]) {
        st.bgClass = BG_CLASSES[code];
        st.bgRgb = '';
      } else if (code === 38 && rawParts[i + 1] === 5 && i + 2 < rawParts.length) {
        const rgb = color256ToRgb(rawParts[i + 2]);
        if (rgb) {
          st.fgClass = '';
          st.fgRgb = rgb;
        }
        i += 2;
      } else if (code === 48 && rawParts[i + 1] === 5 && i + 2 < rawParts.length) {
        const rgb = color256ToRgb(rawParts[i + 2]);
        if (rgb) {
          st.bgClass = '';
          st.bgRgb = rgb;
        }
        i += 2;
      } else if (code === 38 && rawParts[i + 1] === 2 && i + 4 < rawParts.length) {
        const r = Math.max(0, Math.min(255, rawParts[i + 2] || 0));
        const g = Math.max(0, Math.min(255, rawParts[i + 3] || 0));
        const b = Math.max(0, Math.min(255, rawParts[i + 4] || 0));
        st.fgClass = '';
        st.fgRgb = `rgb(${r}, ${g}, ${b})`;
        i += 4;
      } else if (code === 48 && rawParts[i + 1] === 2 && i + 4 < rawParts.length) {
        const r = Math.max(0, Math.min(255, rawParts[i + 2] || 0));
        const g = Math.max(0, Math.min(255, rawParts[i + 3] || 0));
        const b = Math.max(0, Math.min(255, rawParts[i + 4] || 0));
        st.bgClass = '';
        st.bgRgb = `rgb(${r}, ${g}, ${b})`;
        i += 4;
      }
      i++;
    }
  }

  function ansiToHtml(raw) {
    const clean = stripNonSgrEscapes(resolveCarriageReturns(raw));
    const sgrRe = /\x1b\[([0-9;]*)m/g;
    const st = {
      bold: false,
      dim: false,
      italic: false,
      underline: false,
      fgClass: '',
      bgClass: '',
      fgRgb: '',
      bgRgb: '',
    };

    let html = '';
    let lastIdx = 0;
    let match;

    while ((match = sgrRe.exec(clean)) !== null) {
      if (match.index > lastIdx) {
        const chunk = escapeHtml(clean.slice(lastIdx, match.index));
        const attrs = styleAttrs(st);
        html += attrs ? `<span${attrs}>${chunk}</span>` : chunk;
      }
      applySgrCodes(st, match[1]);
      lastIdx = sgrRe.lastIndex;
    }

    if (lastIdx < clean.length) {
      const chunk = escapeHtml(clean.slice(lastIdx));
      const attrs = styleAttrs(st);
      html += attrs ? `<span${attrs}>${chunk}</span>` : chunk;
    }

    return html;
  }

  function pushHistory(history, cmd, max = 100) {
    const list = Array.isArray(history) ? history.slice() : [];
    const trimmed = String(cmd ?? '').replace(/\r?\n$/, '');
    if (!trimmed.trim()) return list;
    if (list.length && list[list.length - 1] === trimmed) return list;
    list.push(trimmed);
    if (list.length > max) {
      return list.slice(list.length - max);
    }
    return list;
  }

  function navigateHistory(history, cursor, direction, draft = '') {
    const list = Array.isArray(history) ? history : [];
    const cur = typeof cursor === 'number' ? cursor : list.length;
    if (!list.length) {
      return { cursor: 0, value: draft };
    }
    if (direction < 0) {
      const next = Math.max(0, cur - 1);
      return { cursor: next, value: list[next] };
    }
    if (direction > 0) {
      const next = Math.min(list.length, cur + 1);
      return { cursor: next, value: next === list.length ? draft : list[next] };
    }
    return { cursor: cur, value: cur >= list.length ? draft : list[cur] };
  }

  function isPowerShell(shellId) {
    return shellId === 'powershell' || shellId === 'pwsh';
  }

  function shellTheme(shellId) {
    if (shellId === 'powershell') return 'powershell';
    if (shellId === 'pwsh') return 'pwsh';
    if (shellId === 'cmd') return 'cmd';
    return 'default';
  }

  function formatPrompt(shellId, cwd, fallbackPrompt = '>') {
    if (isPowerShell(shellId)) {
      return cwd ? `PS ${cwd}>` : 'PS>';
    }
    if (shellId === 'cmd') {
      return cwd ? `${cwd}>` : 'CMD>';
    }
    return fallbackPrompt || '>';
  }

  function resolveCwdChange(shellId, currentCwd, command) {
    const cwd = String(currentCwd || '').trim();
    const cmd = String(command || '').trim();
    if (!cmd || /[\r\n;|&]/.test(cmd)) return cwd;

    // PowerShell bare drive switch like "D:" or "Set-Location D:"
    if (isPowerShell(shellId) && /^[A-Za-z]:$/.test(cmd)) {
      return cmd.toUpperCase() + '\\';
    }

    const m = cmd.match(/^(?:cd|set-location|sl|chdir|pushd)\s+(.+)$/i);
    if (!m) return cwd;
    let rawTarget = m[1].trim();
    if (!rawTarget || rawTarget.startsWith('-')) return cwd;
    if ((rawTarget.startsWith('"') && rawTarget.endsWith('"')) || (rawTarget.startsWith("'") && rawTarget.endsWith("'"))) {
      rawTarget = rawTarget.slice(1, -1).trim();
    }
    if (!rawTarget || rawTarget === '~' || rawTarget.startsWith('$') || rawTarget.startsWith('%')) {
      return cwd;
    }

    const isWin = /^[A-Za-z]:/.test(cwd) || cwd.includes('\\') || shellId === 'powershell' || shellId === 'pwsh' || shellId === 'cmd';
    if (isWin) {
      const sep = '\\';
      if (/^[A-Za-z]:(?:[\\/]|$)/.test(rawTarget)) {
        const cleaned = rawTarget.replace(/\//g, sep).replace(/\\+$/, '');
        return /^[A-Za-z]:$/.test(cleaned) ? cleaned + sep : cleaned;
      }
      if (!cwd) return cwd;
      const driveMatch = cwd.match(/^([A-Za-z]:)(.*)$/);
      const drive = driveMatch ? driveMatch[1] : '';
      const baseParts = (driveMatch ? driveMatch[2] : cwd).split(/[\\/]+/).filter(Boolean);
      if (rawTarget === '\\' || rawTarget === '/') {
        return drive ? drive + sep : sep;
      }
      const relParts = rawTarget.split(/[\\/]+/).filter(Boolean);
      for (const seg of relParts) {
        if (seg === '.') continue;
        if (seg === '..') {
          if (baseParts.length) baseParts.pop();
        } else {
          baseParts.push(seg);
        }
      }
      return (drive ? drive + sep : sep) + baseParts.join(sep);
    }

    if (!cwd) return rawTarget.startsWith('/') ? rawTarget : cwd;
    const baseParts = rawTarget.startsWith('/') ? [] : cwd.split('/').filter(Boolean);
    for (const seg of rawTarget.split('/').filter(Boolean)) {
      if (seg === '.') continue;
      if (seg === '..') {
        if (baseParts.length) baseParts.pop();
      } else {
        baseParts.push(seg);
      }
    }
    return '/' + baseParts.join('/');
  }

  function isClearCommand(_shellId, cmd) {
    const clean = String(cmd || '').trim().toLowerCase();
    return clean === 'cls' || clean === 'clear' || clean === 'clear-host';
  }

  const PS_ALIASES = new Set([
    'ls', 'dir', 'cd', 'cls', 'clear', 'pwd', 'cat', 'echo', 'rm', 'cp', 'mv', 'mkdir',
    'gi', 'gci', 'gc', 'sc', 'sl', 'gl', 'ps', 'kill', 'man', 'help',
    'git', 'pytest', 'python', 'node', 'npm', 'uv', 'docker', 'kubectl',
  ]);

  function highlightPowerShellCommand(cmd) {
    const src = String(cmd ?? '');
    if (!src) return '';
    // Tokenize comments, quoted strings, variables, params, Verb-Noun cmdlets, and common commands.
    const tokRe = /(#.*$)|("(?:[^"\\]|\\.|`.)*"|'(?:[^']*)'?)|(\$[A-Za-z_][A-Za-z0-9_:]*)|(\s-[A-Za-z][A-Za-z0-9-]*)|(\b[A-Z][a-z]+-[A-Za-z0-9]+\b)|(\b[A-Za-z_][A-Za-z0-9_-]*\b)/gm;
    let out = '';
    let last = 0;
    let m;
    while ((m = tokRe.exec(src)) !== null) {
      if (m.index > last) {
        out += escapeHtml(src.slice(last, m.index));
      }
      if (m[1]) {
        out += `<span class="ps-tok-comment">${escapeHtml(m[1])}</span>`;
      } else if (m[2]) {
        out += `<span class="ps-tok-str">${escapeHtml(m[2])}</span>`;
      } else if (m[3]) {
        out += `<span class="ps-tok-var">${escapeHtml(m[3])}</span>`;
      } else if (m[4]) {
        const lead = m[4][0];
        const flag = m[4].slice(1);
        out += `${escapeHtml(lead)}<span class="ps-tok-param">${escapeHtml(flag)}</span>`;
      } else if (m[5]) {
        out += `<span class="ps-tok-cmdlet">${escapeHtml(m[5])}</span>`;
      } else if (m[6]) {
        const word = m[6];
        if (PS_ALIASES.has(word.toLowerCase())) {
          out += `<span class="ps-tok-cmdlet">${escapeHtml(word)}</span>`;
        } else {
          out += escapeHtml(word);
        }
      }
      last = tokRe.lastIndex;
    }
    if (last < src.length) {
      out += escapeHtml(src.slice(last));
    }
    return out;
  }

  function isPowerShellErrorLine(text) {
    const s = String(text || '');
    return /(?:CategoryInfo|FullyQualifiedErrorId|At line:\d+|is not recognized as the name of a cmdlet|ParserError|CommandNotFoundException)/i.test(s);
  }

  function filterFavorites(favorites, opts = {}) {
    const list = Array.isArray(favorites) ? favorites.slice() : [];
    const scope = opts.scope || 'matching';
    const shell = String(opts.shell || '');
    const project = String(opts.project || '');
    const query = String(opts.query || '').trim().toLowerCase();

    const filtered = list.filter((fav) => {
      if (!fav || typeof fav !== 'object') return false;
      if (scope === 'matching') {
        if (fav.shell && shell && fav.shell !== shell) return false;
        if (fav.project && project && fav.project !== project) return false;
      }
      if (query) {
        const hay = `${fav.label || ''} ${fav.command || ''} ${fav.shell || ''} ${fav.project || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base' });
    });
    return filtered;
  }

  function defaultStarterFavorites(shellId) {
    if (isPowerShell(shellId)) {
      return [
        { label: 'Git status', command: 'git status -sb', shell: shellId },
        { label: 'List files', command: 'Get-ChildItem -Force', shell: shellId },
        { label: 'Process top CPU', command: 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 Name, Id, CPU', shell: shellId },
        { label: 'Run pytest', command: 'pytest -q', shell: '' },
      ];
    }
    return [
      { label: 'Git status', command: 'git status -sb', shell: '' },
      { label: 'List files', command: 'ls -la', shell: shellId || '' },
      { label: 'Run pytest', command: 'pytest -q', shell: '' },
    ];
  }

  function makeIdempotencyKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function formatShortcut(spec, isMac = false) {
    const raw = String(spec || '').trim();
    if (!raw) return '';
    const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
    const out = parts.map((p) => {
      const low = p.toLowerCase();
      if (low === 'mod') return isMac ? '⌘' : 'Ctrl';
      if (low === 'ctrl' || low === 'control') return isMac ? '⌃' : 'Ctrl';
      if (low === 'shift') return isMac ? '⇧' : 'Shift';
      if (low === 'alt' || low === 'option') return isMac ? '⌥' : 'Alt';
      if (low === 'escape' || low === 'esc') return 'Esc';
      if (low === 'enter' || low === 'return') return '↵';
      return p.length === 1 ? p.toUpperCase() : p;
    });
    return isMac ? out.join('') : out.join('+');
  }

  function isTypingInField(target) {
    if (!target || typeof target !== 'object') return false;
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    if (typeof target.closest === 'function') {
      return !!target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
    }
    return false;
  }

  function filterCommandItems(items, query) {
    const list = Array.isArray(items) ? items : [];
    const q = String(query || '').trim().toLowerCase();
    if (!q) return list.slice();
    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it) continue;
      const label = String(it.label || '').toLowerCase();
      const group = String(it.group || '').toLowerCase();
      const subtitle = String(it.subtitle || '').toLowerCase();
      const keywords = String(it.keywords || '').toLowerCase();
      const hay = `${label} ${group} ${subtitle} ${keywords}`;
      if (!tokens.every((t) => hay.includes(t))) continue;
      let score = 0;
      if (label.startsWith(q)) score += 100;
      else if (label.includes(q)) score += 60;
      if (subtitle.includes(q)) score += 20;
      scored.push({ item: it, score, idx: i });
    }
    scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
    return scored.map((s) => s.item);
  }

  /* ---- Termux-style extra keys for a real (xterm.js) terminal ---- */

  const CURSOR_KEYS = { UP: 'A', DOWN: 'B', RIGHT: 'C', LEFT: 'D', HOME: 'H', END: 'F' };
  const TILDE_KEYS = { INS: 2, DEL: 3, PGUP: 5, PGDN: 6 };

  // Ctrl turns a key into its control character (Ctrl+C -> \x03); Alt prefixes ESC, as xterm does.
  function applyModifiers(data, mods = {}) {
    let out = String(data ?? '');
    if (!out) return out;
    if (mods.ctrl && [...out].length === 1) {
      const ch = out;
      const up = ch.toUpperCase();
      if (up >= 'A' && up <= 'Z') out = String.fromCharCode(up.charCodeAt(0) - 64);
      else if (ch === ' ' || ch === '@' || ch === '2') out = '\x00';
      else if (ch === '[' || ch === '3') out = '\x1b';
      else if (ch === '\\' || ch === '4') out = '\x1c';
      else if (ch === ']' || ch === '5') out = '\x1d';
      else if (ch === '^' || ch === '6') out = '\x1e';
      else if (ch === '_' || ch === '/' || ch === '-' || ch === '7') out = '\x1f';
      else if (ch === '?' || ch === '8') out = '\x7f';
    }
    if (mods.alt) out = '\x1b' + out;
    return out;
  }

  // The bytes a real terminal sends for a named key, with xterm's modifier encoding (Ctrl+Left -> ESC[1;5D).
  function keySequence(key, opts = {}) {
    const k = String(key || '');
    const modCode = 1 + (opts.shift ? 1 : 0) + (opts.alt ? 2 : 0) + (opts.ctrl ? 4 : 0);
    if (Object.prototype.hasOwnProperty.call(CURSOR_KEYS, k)) {
      const c = CURSOR_KEYS[k];
      if (modCode > 1) return `\x1b[1;${modCode}${c}`;
      return opts.appCursor ? `\x1bO${c}` : `\x1b[${c}`;
    }
    if (Object.prototype.hasOwnProperty.call(TILDE_KEYS, k)) {
      const n = TILDE_KEYS[k];
      return modCode > 1 ? `\x1b[${n};${modCode}~` : `\x1b[${n}~`;
    }
    switch (k) {
      case 'ESC': return opts.alt ? '\x1b\x1b' : '\x1b';
      case 'TAB': return opts.shift ? '\x1b[Z' : (opts.alt ? '\x1b\t' : '\t');
      case 'ENTER': return opts.alt ? '\x1b\r' : '\r';
      case 'BKSP': return opts.ctrl ? '\x08' : (opts.alt ? '\x1b\x7f' : '\x7f');
      default: return applyModifiers(k, opts);
    }
  }

  /* Line editing for the pipe fallback (no pseudo-terminal on the host): the browser echoes and edits the
     line itself and sends it whole on Enter. Returns the new line buffer, what to echo, completed lines and
     whether Ctrl+C was pressed. */
  function pipeLineEdit(buf, data) {
    let line = String(buf ?? '');
    let echo = '';
    const submit = [];
    let interrupt = false;
    const s = String(data ?? '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\r' || ch === '\n') {
        if (ch === '\n' && i > 0 && s[i - 1] === '\r') continue;
        echo += '\r\n';
        submit.push(line);
        line = '';
      } else if (ch === '\x7f' || ch === '\b') {
        if (line) {
          const chars = [...line];
          chars.pop();
          line = chars.join('');
          echo += '\b \b';
        }
      } else if (ch === '\x03') {
        interrupt = true;
        line = '';
        echo += '^C\r\n';
      } else if (ch === '\x15') {
        echo += '\b \b'.repeat([...line].length);
        line = '';
      } else if (ch === '\x1b') {
        // Skip escape sequences (arrows and the like): no cursor movement in a plain line editor.
        if (s[i + 1] === '[' || s[i + 1] === 'O') {
          i += 2;
          while (i < s.length && !/[A-Za-z~]/.test(s[i])) i++;
        } else {
          i += 1;
        }
      } else if (ch === '\t') {
        line += '    ';
        echo += '    ';
      } else if (ch >= ' ') {
        line += ch;
        echo += ch;
      }
    }
    return { buf: line, echo, submit, interrupt };
  }

  return {
    applyModifiers,
    keySequence,
    pipeLineEdit,
    escapeHtml,
    ansiToHtml,
    pushHistory,
    navigateHistory,
    isPowerShell,
    shellTheme,
    formatPrompt,
    resolveCwdChange,
    isClearCommand,
    highlightPowerShellCommand,
    isPowerShellErrorLine,
    filterFavorites,
    defaultStarterFavorites,
    makeIdempotencyKey,
    formatShortcut,
    isTypingInField,
    filterCommandItems,
  };
});
