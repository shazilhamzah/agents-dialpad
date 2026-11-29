'use strict';
// The chat view's end-of-reply paths: a reply must be put on screen once, even when the stream ending and a
// recover() (phone unlocked, app refocused) both try to finish it, and stale recover() results are ignored.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP_JS = fs.readFileSync(path.join(__dirname, '../../agents_dialpad/static/app.js'), 'utf8');

// Just enough DOM: nodes that carry their HTML and live in a parent's child list.
class Node {
  constructor(html = '', cls = '') { this.html = html; this.className = cls; this.children = []; this.parentNode = null; }
  set innerHTML(html) {
    this.children = [];
    for (const part of html.split(/(?=<div class="live-slot">)|(?<=<div class="live-slot"><\/div>)/)) {
      if (!part) continue;
      const n = part.startsWith('<div class="live-slot">') ? new Node('', 'live-slot') : new Node(part);
      n.parentNode = this;
      this.children.push(n);
    }
  }
  get firstChild() { return this.children[0] || null; }
  insertBefore(node, ref) {
    if (node.parentNode) node.parentNode.children.splice(node.parentNode.children.indexOf(node), 1);
    node.parentNode = this;
    this.children.splice(this.children.indexOf(ref), 0, node);
  }
  remove() { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }
  querySelector(sel) { return sel === '.live-slot' ? this.children.find((c) => c.className === 'live-slot') || null : null; }
  setAttribute() {}
  get classList() { return { toggle() {} }; }
}

function loadView() {
  const start = APP_JS.indexOf('function createChatView(chat, els) {');
  const end = APP_JS.indexOf('\nfunction ', start + 10);
  assert.ok(start !== -1 && end !== -1, 'createChatView should be located');
  const sandbox = {
    document: { createElement: () => new Node() },
    msgHTML: (m) => `<div class="msg ${m.role}">${m.text || m.run_id}</div>`,
    $: () => null,
    cur: null,
    state: {},
    updateHeader() {},
    updateSubagentsBadge() {},
    maybeReloadForSwUpdate() {},
    getJSON: null,
    AuthError: class AuthError extends Error {},
    handleErr() {},
    setTimeout,
    clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_JS.slice(start, end) + '\nthis.createChatView = createChatView;', sandbox);
  const thread = new Node();
  thread.innerHTML = '<div class="msg user">hi</div><div class="live-slot"></div>';
  const chat = { id: 'c1', messages: [{ role: 'user', text: 'hi' }, { role: 'assistant', run_id: 'r1' }] };
  const view = sandbox.createChatView(chat, { thread, msgs: null, send: null });
  view.renderLive = () => {};
  view.scrollToEnd = () => {};
  let fullRenders = 0;
  view.renderThread = () => { fullRenders++; };
  return { view, thread, sandbox, renders: () => fullRenders };
}

const replies = (thread) => thread.children.filter((c) => c.html.includes('r1')).length;

test('finishing the same reply twice shows it once', () => {
  const { view, thread } = loadView();
  view.live = { events: [] };
  view.finishLiveInPlace();
  view.finishLiveInPlace();                       // e.g. recover() after the stream already finished it
  assert.equal(replies(thread), 1);
  assert.ok(thread.querySelector('.live-slot'), 'a fresh live slot stays for the next reply');
});

test('recover() for an idle chat with nothing live re-renders instead of inserting the reply', async () => {
  const { view, thread, sandbox, renders } = loadView();
  view.live = null;
  sandbox.getJSON = async () => ({ ...view.chat, running: false });
  await view.recover();
  assert.equal(replies(thread), 0);
  assert.equal(renders(), 1);
});

test('a recover() that finishes the reply stops the stream it replaces from finishing it again', async () => {
  const { view, thread, sandbox } = loadView();
  view.live = { events: [] };
  const genBefore = view.gen;
  let aborted = false;
  view.ctrl = { abort() { aborted = true; } };
  sandbox.getJSON = async () => ({ ...view.chat, running: false });
  await view.recover();
  assert.ok(view.gen > genBefore, 'the old stream sees a new generation and returns');
  assert.ok(aborted);
  assert.equal(replies(thread), 1);
});

test('a stale recover() result is ignored', async () => {
  const { view, thread, sandbox } = loadView();
  view.live = { events: [] };
  let resolve;
  sandbox.getJSON = () => new Promise((r) => { resolve = r; });
  const p = view.recover();
  view.gen++;                                     // the stream finished or reattached meanwhile
  view.live = null;
  resolve({ ...view.chat, running: false });
  await p;
  assert.equal(replies(thread), 0);
});
