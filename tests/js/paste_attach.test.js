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

function mountBuildPane() {
  const fnStart = APP_JS.indexOf('function buildPane(chat) {');
  const fnEnd = APP_JS.indexOf('\nfunction updateHeader(chat)', fnStart);
  assert.ok(fnStart !== -1 && fnEnd !== -1, 'buildPane function should be located');
  const buildPaneSrc = APP_JS.slice(fnStart, fnEnd);

  const makeEl = () => {
    const listeners = {};
    const classes = new Set();
    return {
      value: '',
      hidden: true,
      innerHTML: '',
      disabled: false,
      style: {},
      scrollHeight: 24,
      listeners,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      addEventListener(type, fn) {
        (listeners[type] = listeners[type] || []).push(fn);
      },
      async trigger(type, ev) {
        for (const fn of listeners[type] || []) {
          await fn(ev);
        }
      },
      setAttribute() {},
      contains: () => false,
      onclick: null,
      onsubmit: null,
      onchange: null,
    };
  };

  const elements = {
    '#pane': makeEl(),
    '#btn-clip': makeEl(),
    '#file-input': makeEl(),
    '#input': makeEl(),
    '#btn-model': makeEl(),
    '#btn-more': makeEl(),
    '#composer': makeEl(),
    '.field': makeEl(),
    '#attachments': makeEl(),
    '#send': makeEl(),
  };

  const uploaded = [];
  const chat = {
    id: '0123456789abcdef0123456789abcdef',
    title: 'Test chat',
    provider: 'claude',
    project: 'workspace',
    mode: 'readonly',
    model: '',
  };

  const sandbox = {
    state: { info: { disabled_agents: [] }, quick: {}, drafts: {} },
    cur: { chat, pending: [], uploading: 0 },
    LS: { get: () => null, set() {}, del() {} },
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
    toast() {},
    api: async () => ({}),
    uploadFile: async (chatId, file) => {
      uploaded.push({ chatId, name: file.name, type: file.type });
      return { name: `abcd1234-${file.name}` };
    },
    handleErr(e) { throw e; },
    sendMessage() {},
    isEnterToSend: () => true,
    composerHintText: () => "Enter to send",
    fmtKey: (k) => k,
    IS_MAC: false,
    window: { innerHeight: 800 },
    File,
    Blob,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
  };

  vm.createContext(sandbox);
  vm.runInContext(buildPaneSrc, sandbox);
  sandbox.buildPane(chat);
  return { elements, uploaded, sandbox };
}

test('pasting an unnamed/blob screenshot in #input normalizes to .png and uploads', async () => {
  const { elements, uploaded, sandbox } = mountBuildPane();
  const blobFile = new Blob(['pngdata'], { type: 'image/png' });
  blobFile.name = 'blob';

  let prevented = false;
  await elements['#input'].trigger('paste', {
    preventDefault() { prevented = true; },
    clipboardData: {
      items: [{ kind: 'file', getAsFile: () => blobFile }],
      files: [],
      getData: () => '',
    },
  });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(prevented, true);
  assert.equal(uploaded.length, 1);
  assert.match(uploaded[0].name, /^pasted-\d+\.png$/);
  assert.equal(sandbox.cur.pending.length, 1);
  assert.equal(sandbox.cur.pending[0].loading, false);
});

test('pasting plain text without files leaves default paste untouched', async () => {
  const { elements, uploaded } = mountBuildPane();
  let prevented = false;
  await elements['#input'].trigger('paste', {
    preventDefault() { prevented = true; },
    clipboardData: {
      items: [{ kind: 'string', getAsFile: () => null }],
      files: [],
      getData: () => 'hello world',
    },
  });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(prevented, false);
  assert.equal(uploaded.length, 0);
});

test('pasting a file whose filename matches text/plain prevents default and uploads', async () => {
  const { elements, uploaded } = mountBuildPane();
  const file = new File(['abc'], 'notes.md', { type: 'text/markdown' });
  let prevented = false;
  await elements['#input'].trigger('paste', {
    preventDefault() { prevented = true; },
    clipboardData: {
      items: [{ kind: 'file', getAsFile: () => file }],
      files: [file],
      getData: () => 'notes.md',
    },
  });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(prevented, true);
  assert.equal(uploaded.length, 1);
  assert.equal(uploaded[0].name, 'notes.md');
});

test('dropping a file onto #composer prevents default and uploads', async () => {
  const { elements, uploaded } = mountBuildPane();
  const file = new File(['{}'], 'data.json', { type: 'application/json' });
  let prevented = false;
  await elements['#composer'].trigger('drop', {
    preventDefault() { prevented = true; },
    dataTransfer: { files: [file], types: ['Files'] },
  });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(prevented, true);
  assert.equal(uploaded.length, 1);
  assert.equal(uploaded[0].name, 'data.json');
});
