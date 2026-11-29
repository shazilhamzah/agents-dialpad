'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isSubagentTool, extractConversationId, buildSubagentGraph, layoutSubagentGraph } = require('../../agents_dialpad/static/subagents_util.js');

test('isSubagentTool detects Claude, Antigravity, and swarm worker spawns', () => {
  assert.equal(isSubagentTool('Agent', { description: 'Explore' }), true);
  assert.equal(isSubagentTool('Task', { prompt: 'Run' }), true);
  assert.equal(isSubagentTool('invoke_subagent', { Role: 'Debugger' }), true);
  assert.equal(isSubagentTool('swarm', { action: 'add', name: 'worker-a' }), true);
  assert.equal(isSubagentTool('swarm', { action: 'status' }), false);
  assert.equal(isSubagentTool('Bash', { command: 'ls' }), false);
});

test('buildSubagentGraph models Claude nested subagent tools and multi-level nesting', () => {
  const chat = {
    id: 'c1',
    title: 'Refactor auth',
    provider: 'claude',
    model: 'claude-sonnet-5-5',
    messages: [
      {
        role: 'assistant',
        events: [
          { type: 'tool_use', id: 'root_tool', name: 'Read', input: { file_path: 'README.md' } },
          { type: 'tool_result', id: 'root_tool', text: 'hi', is_error: false },
          { type: 'tool_use', id: 'sub1', name: 'Agent', input: { description: 'Auth auditor', subagent_type: 'Explore', prompt: 'Audit auth.py' } },
          { type: 'subagent_tool_use', parent_id: 'sub1', id: 't_nested', name: 'Grep', input: { pattern: 'jwt' } },
          { type: 'subagent_tool_result', parent_id: 'sub1', id: 't_nested', text: 'line 10', is_error: false },
          { type: 'subagent_tool_use', parent_id: 'sub1', id: 'sub2', name: 'Agent', input: { description: 'Deep helper', subagent_type: 'Plan' } },
          { type: 'subagent_tool_result', parent_id: 'sub1', id: 'sub2', text: 'planned', is_error: false },
          { type: 'tool_result', id: 'sub1', text: 'Audit complete', is_error: false },
          { type: 'done', is_error: false },
        ],
      },
    ],
  };

  const g = buildSubagentGraph(chat);
  assert.equal(g.stats.totalSubagents, 2);
  assert.equal(g.stats.doneCount, 2);
  assert.equal(g.stats.maxDepth, 2);
  assert.equal(g.stats.rootTools, 1);
  assert.deepEqual(g.root.tools[0].result, { text: 'hi', is_error: false });
  assert.equal(g.nodeById.sub1.tools.length, 1);
  assert.equal(g.nodeById.sub2.parentId, 'sub1');
  assert.equal(g.nodeById.sub1.output, 'Audit complete');
});

test('buildSubagentGraph scopes repeated tool IDs per turn and finalizes finished turns', () => {
  const chat = {
    id: 'c_turns',
    title: 'Multi-turn Antigravity',
    provider: 'antigravity',
    messages: [
      {
        role: 'assistant',
        events: [
          { type: 'tool_use', id: '1', name: 'read_file', input: { Path: 'a.py' } },
          { type: 'tool_result', id: '1', text: 'turn0', is_error: false },
          { type: 'done', is_error: false },
        ],
      },
      {
        role: 'assistant',
        events: [
          { type: 'tool_use', id: '1', name: 'run_command', input: { CommandLine: 'pytest' } },
          { type: 'tool_result', id: '1', text: 'turn1-err', is_error: true },
          { type: 'tool_use', id: '2', name: 'list_dir', input: { Path: '.' } },
          { type: 'done', is_error: false },
        ],
      },
    ],
  };

  const live = [
    { type: 'tool_use', id: '1', name: 'grep_search', input: { Query: 'foo' } },
  ];

  const g = buildSubagentGraph(chat, live);
  assert.equal(g.root.tools.length, 4);
  assert.deepEqual(g.root.tools[0].result, { text: 'turn0', is_error: false });
  assert.deepEqual(g.root.tools[1].result, { text: 'turn1-err', is_error: true });
  assert.deepEqual(g.root.tools[2].result, { text: '', is_error: false, stopped: false });
  assert.equal(g.root.tools[3].result, null);
});

test('buildSubagentGraph models Antigravity invoke_subagent, send_message, and swarm shards', () => {
  const chat = {
    id: 'c2',
    title: 'Swarm job',
    provider: 'antigravity',
    messages: [
      {
        role: 'assistant',
        events: [
          { type: 'tool_use', id: 'inv1', name: 'invoke_subagent', input: { Role: 'Researcher', TypeName: 'research', Prompt: 'Survey repo' } },
          { type: 'tool_result', id: 'inv1', text: 'Started conversationId: conv-abc-123', is_error: false },
          { type: 'tool_use', id: 'msg1', name: 'send_message', input: { Recipient: 'conv-abc-123', Message: 'Check tests too' } },
          { type: 'tool_result', id: 'msg1', text: 'sent', is_error: false },
          { type: 'tool_use', id: 'sw1', name: 'swarm', input: { action: 'add', name: 'fixer', tasks: ['a.py', 'b.py'], brief: 'Fix lint' } },
          { type: 'done', is_error: false },
        ],
      },
    ],
  };

  const live = [
    { type: 'tool_use', id: 'live_sub', name: 'invoke_subagent', input: { Role: 'Verifier', Prompt: 'Run tests' } },
  ];

  const g = buildSubagentGraph(chat, live);
  assert.equal(extractConversationId('conversationId: conv-abc-123'), 'conv-abc-123');
  assert.equal(g.stats.totalSubagents, 4); // inv1 + 2 swarm shards + live_sub
  assert.equal(g.stats.runningCount, 1);
  assert.equal(g.stats.messageCount, 1);
  assert.equal(g.nodeById.inv1.messages.length, 1);
  assert.equal(g.nodeById['sw1__1'].name, 'fixer-1');
  assert.equal(g.nodeById['sw1__2'].name, 'fixer-2');

  const layout = layoutSubagentGraph(g);
  assert.ok(layout.width >= 400);
  assert.ok(layout.height >= 260);
  assert.equal(layout.nodes.length, 5);
  for (const e of layout.edges) {
    assert.match(e.path, /^M /);
  }

  // Ensure sibling nodes at the same depth never overlap horizontally
  const depth1 = layout.nodes.filter((n) => n.depth === 1).sort((a, b) => a.x - b.x);
  for (let i = 1; i < depth1.length; i++) {
    assert.ok(depth1[i].x >= depth1[i - 1].x + depth1[i - 1].w);
  }

  // Status filter keeps only running subtree
  const runningLayout = layoutSubagentGraph(g, { statusFilter: 'running' });
  assert.equal(runningLayout.nodes.length, 2); // root + live_sub
});
