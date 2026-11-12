const test = require('node:test');
const assert = require('node:assert/strict');
const { chatListSignature, splitLiveEvents } = require('../../agents_dialpad/static/render_util.js');

test('chatListSignature generates signature based on key chat attributes', () => {
  const chats = [
    { id: 'chat1', title: 'First chat', updated: 1000, pinned: false, running: false },
    { id: 'chat2', title: 'Second chat', updated_at: 2000, pinned: true, running: false },
  ];
  const sig1 = chatListSignature(chats, null);
  assert.equal(sig1, 'chat1:First chat:1000:0:0|chat2:Second chat:2000:1:0');

  // Same chats with no changes produce identical signature
  const sig2 = chatListSignature(chats, null);
  assert.equal(sig1, sig2);

  // Changing title changes signature
  const chatsTitleChanged = [
    { id: 'chat1', title: 'First chat edited', updated: 1000, pinned: false, running: false },
    { id: 'chat2', title: 'Second chat', updated_at: 2000, pinned: true, running: false },
  ];
  assert.notEqual(chatListSignature(chatsTitleChanged, null), sig1);

  // Running chat id changes signature
  const sigRunning = chatListSignature(chats, 'chat1');
  assert.equal(sigRunning, 'chat1:First chat:1000:0:1|chat2:Second chat:2000:1:0');
  assert.notEqual(sigRunning, sig1);

  // Pin change alters signature
  const chatsPinChanged = [
    { id: 'chat1', title: 'First chat', updated: 1000, pinned: true, running: false },
    { id: 'chat2', title: 'Second chat', updated_at: 2000, pinned: true, running: false },
  ];
  assert.notEqual(chatListSignature(chatsPinChanged, null), sig1);

  // Non-array input produces empty string
  assert.equal(chatListSignature(null), '');
});

test('splitLiveEvents marks trailing text events as pending until non-text event follows', () => {
  const events = [
    { type: 'text', text: 'Hello ' },
    { type: 'text', text: 'world!' },
  ];
  const split1 = splitLiveEvents(events, 0);
  assert.equal(split1.completedBlocks.length, 0);
  assert.equal(split1.renderedIndex, 0);
  assert.deepEqual(split1.pending, {
    kind: 'text',
    startIndex: 0,
    endIndex: 2,
    text: 'Hello world!',
  });

  // When a non-text event (e.g. tool_use) arrives, the text block completes
  events.push({ type: 'tool_use', id: 'tool-1', name: 'bash', input: { cmd: 'ls' } });
  const split2 = splitLiveEvents(events, 0);
  assert.equal(split2.completedBlocks.length, 1);
  assert.deepEqual(split2.completedBlocks[0], {
    kind: 'text',
    startIndex: 0,
    endIndex: 2,
    text: 'Hello world!',
  });
  assert.equal(split2.renderedIndex, 2);
  assert.equal(split2.pending.kind, 'tool');
  assert.equal(split2.pending.useEvent.id, 'tool-1');
});

test('splitLiveEvents marks tool as completed when tool_result is present', () => {
  const events = [
    { type: 'text', text: 'Listing files...' },
    { type: 'tool_use', id: 't1', name: 'bash', input: {} },
    { type: 'tool_result', id: 't1', text: 'file1.txt\nfile2.txt', is_error: false },
    { type: 'text', text: 'Found 2 files.' },
  ];

  // Starting from renderedIndex 0
  const split = splitLiveEvents(events, 0);
  assert.equal(split.completedBlocks.length, 2);
  assert.equal(split.completedBlocks[0].kind, 'text');
  assert.equal(split.completedBlocks[0].text, 'Listing files...');
  assert.equal(split.completedBlocks[1].kind, 'tool');
  assert.equal(split.completedBlocks[1].useEvent.id, 't1');
  assert.equal(split.completedBlocks[1].resultEvent.text, 'file1.txt\nfile2.txt');
  assert.equal(split.renderedIndex, 3);
  assert.equal(split.pending.kind, 'text');
  assert.equal(split.pending.text, 'Found 2 files.');

  // Advancing renderedIndex to 3
  const splitAfter = splitLiveEvents(events, 3);
  assert.equal(splitAfter.completedBlocks.length, 0);
  assert.equal(splitAfter.renderedIndex, 3);
  assert.equal(splitAfter.pending.text, 'Found 2 files.');
});
