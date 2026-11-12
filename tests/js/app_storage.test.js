'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP_JS = fs.readFileSync(
  path.join(__dirname, '../../agents_dialpad/static/app.js'),
  'utf8'
);

test('app.js does not reference undefined store or LS.remove', () => {
  assert.doesNotMatch(APP_JS, /\bstore\.get\b/);
  assert.doesNotMatch(APP_JS, /\bLS\.remove\b/);
});

test('buildPane renders chat composer without ReferenceError when LS has ag_enter_to_send', () => {
  const fnStart = APP_JS.indexOf('function buildPane(chat) {');
  const fnEnd = APP_JS.indexOf('\nfunction updateHeader(chat)', fnStart);
  assert.ok(fnStart !== -1 && fnEnd !== -1, 'buildPane function should be located');
  const buildPaneSrc = APP_JS.slice(fnStart, fnEnd);

  const pane = { innerHTML: '' };
  const stubEl = () => ({
    value: '',
    style: {},
    scrollHeight: 24,
    addEventListener() {},
    setAttribute() {},
    onclick: null,
    onsubmit: null,
    onchange: null,
  });
  const elements = {
    '#pane': pane,
    '#btn-clip': stubEl(),
    '#file-input': stubEl(),
    '#input': stubEl(),
    '#btn-model': stubEl(),
    '#btn-more': stubEl(),
    '#composer': stubEl(),
    '.field': stubEl(),
  };

  const sandbox = {
    state: { info: { disabled_agents: [] }, quick: {}, drafts: {}, enterToSend: false },
    cur: null,
    LS: {
      get: (k) => (k === 'ag_enter_to_send' ? '1' : null),
      set() {},
      del() {},
    },
    esc: (s) => String(s ?? ''),
    providerLabel: (p) => p,
    icon: (n) => `<svg data-icon="${n}"></svg>`,
    $: (sel) => elements[sel] || null,
    $$: () => [],
    updateHeader() {},
    autosize() {},
    openModelPicker() {},
    openMenu() {},
    closeMenu() {},
    uploadFile: async () => ({ name: 'x' }),
    handleErr() {},
    sendMessage() {},
    window: { innerHeight: 800 },
  };

  vm.createContext(sandbox);
  vm.runInContext(buildPaneSrc, sandbox);
  sandbox.buildPane({
    id: '0123456789abcdef0123456789abcdef',
    title: 'Test chat',
    provider: 'claude',
    project: 'workspace',
    mode: 'readonly',
    model: '',
  });

  assert.match(pane.innerHTML, /id="thread"/);
  assert.match(pane.innerHTML, /enterkeyhint="send"/);
});
