'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP_JS = fs.readFileSync(path.join(__dirname, '../../agents_dialpad/static/app.js'), 'utf8');

function loadOptimistic(getJSONImpl) {
  const start = APP_JS.indexOf('function applyChatFields(chatId, fields) {');
  const end = APP_JS.indexOf('\nasync function togglePin(target) {', start);
  assert.ok(start !== -1 && end !== -1, 'optimistic helpers should be located');
  const calls = { toasts: [], renders: 0, refreshes: 0, headers: 0 };
  const sandbox = {
    state: { chats: [{ id: 'a', title: 'Old', pinned: false, folder: '' }], pendingMutations: 0 },
    cur: null,
    AuthError: class AuthError extends Error {},
    getJSON: getJSONImpl,
    renderList: () => { calls.renders++; },
    refreshList: () => { calls.refreshes++; },
    updateHeader: () => { calls.headers++; },
    toast: (m) => calls.toasts.push(m),
    handleErr: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_JS.slice(start, end), sandbox);
  return { sandbox, calls };
}

test('optimistic rename shows the new title before the request finishes', async () => {
  let resolve;
  const { sandbox } = loadOptimistic(() => new Promise((r) => { resolve = r; }));
  const p = sandbox.optimisticChatUpdate('a', { title: 'New' }, { title: 'Old' }, (r) => ({ title: r.title }), 'fail');
  assert.equal(sandbox.state.chats[0].title, 'New');
  assert.equal(sandbox.state.pendingMutations, 1);
  resolve({ title: 'New (server)' });
  await p;
  assert.equal(sandbox.state.chats[0].title, 'New (server)');
  assert.equal(sandbox.state.pendingMutations, 0);
});

test('optimistic pin rolls back and shows an error toast when the request fails', async () => {
  const { sandbox, calls } = loadOptimistic(async () => { throw new Error('offline'); });
  const r = await sandbox.optimisticChatUpdate('a', { pinned: true }, { pinned: false }, (x) => x, 'Couldn’t pin the chat');
  assert.equal(r, null);
  assert.equal(sandbox.state.chats[0].pinned, false);
  assert.equal(sandbox.state.pendingMutations, 0);
  assert.deepEqual(calls.toasts, ['Couldn’t pin the chat: offline']);
});

test('optimistic update also changes the open chat header', async () => {
  const { sandbox, calls } = loadOptimistic(async () => ({ folder: 'Bugs' }));
  sandbox.cur = { chat: { id: 'a', folder: '' } };
  await sandbox.optimisticChatUpdate('a', { folder: 'Bugs' }, { folder: '' }, (r) => ({ folder: r.folder }), 'fail');
  assert.equal(sandbox.cur.chat.folder, 'Bugs');
  assert.ok(calls.headers >= 1);
});
