'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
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
} = require('../../agents_dialpad/static/terminal_util.js');

test('ansiToHtml escapes HTML and renders SGR colors and reset', () => {
  const raw = '\x1b[1;32mOK\x1b[0m <script>alert(1)</script>';
  const html = ansiToHtml(raw);
  assert.equal(
    html,
    '<span class="ansi-bold ansi-fg-green">OK</span> &lt;script&gt;alert(1)&lt;/script&gt;'
  );
});

test('ansiToHtml supports 256-color and strips OSC/cursor escapes', () => {
  const raw = '\x1b]0;Title\x07\x1b[2K\x1b[38;5;196mERR\x1b[0m';
  const html = ansiToHtml(raw);
  assert.equal(html, '<span style="color:rgb(255, 0, 0)">ERR</span>');
});

test('ansiToHtml resolves carriage-return overwrites on the same line', () => {
  const raw = 'loading 10%\rloading 100%\ndone';
  const html = ansiToHtml(raw);
  assert.equal(html, 'loading 100%\ndone');
});

test('pushHistory and navigateHistory maintain deduplicated history and draft', () => {
  let hist = [];
  hist = pushHistory(hist, '   ');
  assert.deepEqual(hist, []);
  hist = pushHistory(hist, 'git status\n');
  hist = pushHistory(hist, 'git status');
  hist = pushHistory(hist, 'pytest');
  assert.deepEqual(hist, ['git status', 'pytest']);

  let cur = hist.length;
  const draft = 'echo hi';
  let nav = navigateHistory(hist, cur, -1, draft);
  assert.deepEqual(nav, { cursor: 1, value: 'pytest' });
  nav = navigateHistory(hist, nav.cursor, -1, draft);
  assert.deepEqual(nav, { cursor: 0, value: 'git status' });
  nav = navigateHistory(hist, nav.cursor, 1, draft);
  assert.deepEqual(nav, { cursor: 1, value: 'pytest' });
  nav = navigateHistory(hist, nav.cursor, 1, draft);
  assert.deepEqual(nav, { cursor: 2, value: 'echo hi' });
});

test('PowerShell helpers format prompts, track cwd, detect cls/errors, and highlight syntax', () => {
  assert.equal(isPowerShell('powershell'), true);
  assert.equal(isPowerShell('pwsh'), true);
  assert.equal(isPowerShell('bash'), false);
  assert.equal(shellTheme('powershell'), 'powershell');
  assert.equal(shellTheme('pwsh'), 'pwsh');
  assert.equal(shellTheme('cmd'), 'cmd');

  assert.equal(formatPrompt('powershell', 'C:\\Users\\dev'), 'PS C:\\Users\\dev>');
  assert.equal(formatPrompt('pwsh', ''), 'PS>');
  assert.equal(formatPrompt('cmd', 'C:\\repo'), 'C:\\repo>');

  assert.equal(resolveCwdChange('powershell', 'C:\\Users\\dev\\dialtone', 'cd ..'), 'C:\\Users\\dev');
  assert.equal(resolveCwdChange('powershell', 'C:\\Users\\dev', 'Set-Location "dialtone\\tests"'), 'C:\\Users\\dev\\dialtone\\tests');
  assert.equal(resolveCwdChange('powershell', 'C:\\Users\\dev', 'D:'), 'D:\\');
  assert.equal(resolveCwdChange('bash', '/home/user/app', 'cd ../other'), '/home/user/other');

  assert.equal(isClearCommand('powershell', 'cls'), true);
  assert.equal(isClearCommand('powershell', 'Clear-Host'), true);
  assert.equal(isClearCommand('powershell', 'Get-ChildItem'), false);

  const hl = highlightPowerShellCommand('Get-ChildItem -Path "src" $env:HOME # list');
  assert.match(hl, /class="ps-tok-cmdlet">Get-ChildItem</);
  assert.match(hl, /class="ps-tok-param">-Path</);
  assert.match(hl, /class="ps-tok-str">&quot;src&quot;</);
  assert.match(hl, /class="ps-tok-var">\$env:HOME</);
  assert.match(hl, /class="ps-tok-comment"># list</);

  assert.equal(isPowerShellErrorLine('At line:1 char:1\n+ CategoryInfo : ObjectNotFound'), true);
  assert.equal(isPowerShellErrorLine('Directory: C:\\Users\\dev'), false);
});

test('filterFavorites, idempotency keys, shortcuts, typing guard, and command filtering', () => {
  const favs = [
    { id: '1', label: 'Zebra', command: 'echo z', shell: '', project: '', pinned: false },
    { id: '2', label: 'PS Status', command: 'git status', shell: 'powershell', project: 'dialtone', pinned: true },
    { id: '3', label: 'Bash Only', command: 'ls -la', shell: 'bash', project: 'other', pinned: true },
  ];
  const matching = filterFavorites(favs, { scope: 'matching', shell: 'powershell', project: 'dialtone' });
  assert.deepEqual(matching.map((f) => f.id), ['2', '1']);
  const allSearch = filterFavorites(favs, { scope: 'all', query: 'bash' });
  assert.deepEqual(allSearch.map((f) => f.id), ['3']);
  assert.ok(defaultStarterFavorites('powershell').some((f) => f.command.includes('Get-ChildItem')));

  const k1 = makeIdempotencyKey();
  const k2 = makeIdempotencyKey();
  assert.notEqual(k1, k2);
  assert.match(k1, /^[0-9a-f-]{36}$/i);

  assert.equal(formatShortcut('Mod+K', true), '⌘K');
  assert.equal(formatShortcut('Mod+K', false), 'Ctrl+K');
  assert.equal(formatShortcut('Mod+Shift+T', true), '⌘⇧T');
  assert.equal(formatShortcut('Mod+Shift+T', false), 'Ctrl+Shift+T');

  assert.equal(isTypingInField({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingInField({ tagName: 'INPUT' }), true);
  assert.equal(isTypingInField({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingInField({ tagName: 'BUTTON', isContentEditable: false }), false);

  const items = [
    { label: 'New chat', group: 'Global', keywords: 'create' },
    { label: 'Open Terminals', group: 'Tools', keywords: 'powershell shell' },
    { label: 'Subagents map', group: 'Tools', keywords: 'graph tree' },
  ];
  assert.equal(filterCommandItems(items, 'powershell').length, 1);
  assert.equal(filterCommandItems(items, 'powershell')[0].label, 'Open Terminals');
});

test('applyModifiers encodes Ctrl, Alt, and combined modifiers', () => {
  assert.equal(applyModifiers('', { ctrl: true, alt: true }), '');
  assert.equal(applyModifiers(null, { ctrl: true }), '');
  assert.equal(applyModifiers('c', { ctrl: true }), '\x03');
  assert.equal(applyModifiers('C', { ctrl: true }), '\x03');
  assert.equal(applyModifiers('l', { ctrl: true }), '\x0c');
  assert.equal(applyModifiers('z', { ctrl: true }), '\x1a');

  assert.equal(applyModifiers(' ', { ctrl: true }), '\x00');
  assert.equal(applyModifiers('@', { ctrl: true }), '\x00');
  assert.equal(applyModifiers('2', { ctrl: true }), '\x00');
  assert.equal(applyModifiers('[', { ctrl: true }), '\x1b');
  assert.equal(applyModifiers('3', { ctrl: true }), '\x1b');
  assert.equal(applyModifiers('\\', { ctrl: true }), '\x1c');
  assert.equal(applyModifiers('4', { ctrl: true }), '\x1c');
  assert.equal(applyModifiers(']', { ctrl: true }), '\x1d');
  assert.equal(applyModifiers('5', { ctrl: true }), '\x1d');
  assert.equal(applyModifiers('^', { ctrl: true }), '\x1e');
  assert.equal(applyModifiers('6', { ctrl: true }), '\x1e');
  assert.equal(applyModifiers('_', { ctrl: true }), '\x1f');
  assert.equal(applyModifiers('/', { ctrl: true }), '\x1f');
  assert.equal(applyModifiers('-', { ctrl: true }), '\x1f');
  assert.equal(applyModifiers('7', { ctrl: true }), '\x1f');
  assert.equal(applyModifiers('?', { ctrl: true }), '\x7f');
  assert.equal(applyModifiers('8', { ctrl: true }), '\x7f');

  assert.equal(applyModifiers('ab', { ctrl: true }), 'ab');
  assert.equal(applyModifiers('x', { alt: true }), '\x1bx');
  assert.equal(applyModifiers('c', { ctrl: true, alt: true }), '\x1b\x03');
  assert.equal(applyModifiers('ab', { ctrl: true, alt: true }), '\x1bab');
});

test('keySequence produces xterm sequences for cursor, tilde, special, and modified keys', () => {
  assert.equal(keySequence('UP'), '\x1b[A');
  assert.equal(keySequence('DOWN'), '\x1b[B');
  assert.equal(keySequence('RIGHT'), '\x1b[C');
  assert.equal(keySequence('LEFT'), '\x1b[D');
  assert.equal(keySequence('HOME'), '\x1b[H');
  assert.equal(keySequence('END'), '\x1b[F');

  assert.equal(keySequence('UP', { appCursor: true }), '\x1bOA');
  assert.equal(keySequence('HOME', { appCursor: true }), '\x1bOH');
  assert.equal(keySequence('LEFT', { shift: true }), '\x1b[1;2D');
  assert.equal(keySequence('RIGHT', { alt: true }), '\x1b[1;3C');
  assert.equal(keySequence('LEFT', { ctrl: true }), '\x1b[1;5D');
  assert.equal(keySequence('UP', { ctrl: true, alt: true, shift: true }), '\x1b[1;8A');

  assert.equal(keySequence('INS'), '\x1b[2~');
  assert.equal(keySequence('DEL'), '\x1b[3~');
  assert.equal(keySequence('PGUP'), '\x1b[5~');
  assert.equal(keySequence('PGDN'), '\x1b[6~');
  assert.equal(keySequence('PGUP', { ctrl: true }), '\x1b[5;5~');
  assert.equal(keySequence('DEL', { alt: true }), '\x1b[3;3~');

  assert.equal(keySequence('ESC'), '\x1b');
  assert.equal(keySequence('ESC', { alt: true }), '\x1b\x1b');
  assert.equal(keySequence('TAB'), '\t');
  assert.equal(keySequence('TAB', { shift: true }), '\x1b[Z');
  assert.equal(keySequence('TAB', { alt: true }), '\x1b\t');
  assert.equal(keySequence('ENTER'), '\r');
  assert.equal(keySequence('ENTER', { alt: true }), '\x1b\r');
  assert.equal(keySequence('BKSP'), '\x7f');
  assert.equal(keySequence('BKSP', { ctrl: true }), '\x08');
  assert.equal(keySequence('BKSP', { alt: true }), '\x1b\x7f');

  assert.equal(keySequence('c', { ctrl: true }), '\x03');
  assert.equal(keySequence('/'), '/');
});

test('pipeLineEdit handles typing, submit, backspace, ctrl-c, ctrl-u, tab, and escapes', () => {
  let r = pipeLineEdit('', 'echo hi');
  assert.deepEqual(r, { buf: 'echo hi', echo: 'echo hi', submit: [], interrupt: false });

  r = pipeLineEdit(r.buf, '\r\n');
  assert.deepEqual(r, { buf: '', echo: '\r\n', submit: ['echo hi'], interrupt: false });

  r = pipeLineEdit('', 'a\r\nb\nc\r');
  assert.deepEqual(r, { buf: '', echo: 'a\r\nb\r\nc\r\n', submit: ['a', 'b', 'c'], interrupt: false });

  r = pipeLineEdit('ab😀', '\x7f\b');
  assert.deepEqual(r, { buf: 'a', echo: '\b \b\b \b', submit: [], interrupt: false });

  r = pipeLineEdit('', '\x7f');
  assert.deepEqual(r, { buf: '', echo: '', submit: [], interrupt: false });

  r = pipeLineEdit('sleep 10', '\x03');
  assert.deepEqual(r, { buf: '', echo: '^C\r\n', submit: [], interrupt: true });

  r = pipeLineEdit('clearme', '\x15ok');
  assert.deepEqual(r, { buf: 'ok', echo: '\b \b'.repeat(7) + 'ok', submit: [], interrupt: false });

  r = pipeLineEdit('x', '\t');
  assert.deepEqual(r, { buf: 'x    ', echo: '    ', submit: [], interrupt: false });

  r = pipeLineEdit('ls', '\x1b[A\x1b[1;5D\x1bOA\x1bx -la');
  assert.deepEqual(r, { buf: 'ls -la', echo: ' -la', submit: [], interrupt: false });
});
