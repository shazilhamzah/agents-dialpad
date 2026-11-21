const test = require('node:test');
const assert = require('node:assert/strict');
const { chatListSignature, groupChatsByProject, flattenFolderTree, splitLiveEvents } = require('../../agents_dialpad/static/render_util.js');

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

  // Folder changes alter signature
  const chatsWithFolder = [
    { id: 'chat1', title: 'First chat', updated: 1000, pinned: false, running: false, folder: 'Auth' },
    { id: 'chat2', title: 'Second chat', updated_at: 2000, pinned: true, running: false },
  ];
  assert.notEqual(chatListSignature(chatsWithFolder, null), sig1);

  // Empty configured folders map changes signature when folders are added/removed
  const sigWithFolders = chatListSignature(chats, null, { dialtone: ['UI'] });
  const sigWithoutFolders = chatListSignature(chats, null, {});
  assert.notEqual(sigWithFolders, sigWithoutFolders);
});

test('groupChatsByProject separates pinned, sorts project folders, and preserves empty folders', () => {
  const chats = [
    { id: 'p1', title: 'Pinned chat', project: 'dialtone', folder: 'UI', pinned: true },
    { id: 'c1', title: 'Root chat', project: 'dialtone', folder: '', pinned: false },
    { id: 'c2', title: 'UI chat', project: 'dialtone', folder: 'UI', pinned: false },
    { id: 'c3', title: 'Auth chat', project: 'dialtone', folder: 'Auth', pinned: false },
    { id: 'c4', title: 'Other proj', project: 'workspace', pinned: false },
  ];
  const folders = {
    dialtone: ['Empty Folder', 'UI', 'Auth'],
    extra: ['OnlyFolder'],
  };

  const grouped = groupChatsByProject(chats, folders);
  assert.deepEqual(grouped.pinned.map((c) => c.id), ['p1']);
  assert.deepEqual(grouped.projects.map((p) => p.project), ['dialtone', 'workspace', 'extra']);

  const dialtone = grouped.projects[0];
  assert.equal(dialtone.totalCount, 3);
  assert.deepEqual(dialtone.folders.map((f) => f.name), ['Auth', 'Empty Folder', 'UI']);
  assert.deepEqual(dialtone.folders[0].chats.map((c) => c.id), ['c3']);
  assert.deepEqual(dialtone.folders[1].chats, []);
  assert.deepEqual(dialtone.folders[2].chats.map((c) => c.id), ['c2']);
  assert.deepEqual(dialtone.rootChats.map((c) => c.id), ['c1']);

  const extra = grouped.projects[2];
  assert.equal(extra.totalCount, 0);
  assert.deepEqual(extra.folders.map((f) => f.name), ['OnlyFolder']);
});

test('groupChatsByProject and flattenFolderTree build nested folder hierarchy', () => {
  const chats = [
    { id: 'c1', title: 'OAuth fix', project: 'dialtone', folder: 'Backend/Auth/OAuth', pinned: false },
    { id: 'c2', title: 'JWT', project: 'dialtone', folder: 'Backend/Auth', pinned: false },
    { id: 'c3', title: 'Root', project: 'dialtone', folder: '', pinned: false },
  ];
  const folders = {
    dialtone: ['Backend', 'Backend/Auth', 'Backend/Auth/OAuth', 'UI'],
  };

  const grouped = groupChatsByProject(chats, folders);
  const dialtone = grouped.projects[0];
  assert.equal(dialtone.totalCount, 3);
  assert.deepEqual(dialtone.folders.map((f) => f.name), ['Backend', 'UI']);

  const backend = dialtone.folders[0];
  assert.equal(backend.totalCount, 2);
  assert.deepEqual(backend.chats, []);
  assert.deepEqual(backend.folders.map((f) => f.name), ['Auth']);
  assert.equal(backend.folders[0].totalCount, 2);
  assert.deepEqual(backend.folders[0].chats.map((c) => c.id), ['c2']);
  assert.deepEqual(backend.folders[0].folders[0].chats.map((c) => c.id), ['c1']);

  const flat = flattenFolderTree(dialtone.folders);
  assert.deepEqual(flat, [
    { name: 'Backend', path: 'Backend', depth: 0 },
    { name: 'Auth', path: 'Backend/Auth', depth: 1 },
    { name: 'OAuth', path: 'Backend/Auth/OAuth', depth: 2 },
    { name: 'UI', path: 'UI', depth: 0 },
  ]);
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
