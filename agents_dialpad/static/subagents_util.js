'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SubagentsUtil = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const SPAWN_TOOL_NAMES = new Set([
    'agent',
    'task',
    'invoke_subagent',
    'spawn_agent',
    'run_workflow',
    'dispatch_agent',
    'subagent',
    'call_agent',
  ]);

  function isSubagentTool(name, input) {
    const low = String(name || '').trim().toLowerCase();
    if (SPAWN_TOOL_NAMES.has(low)) return true;
    if (low === 'swarm' && input && typeof input === 'object' && String(input.action || '').toLowerCase() === 'add') {
      return true;
    }
    return false;
  }

  function extractConversationId(text) {
    const raw = String(text || '');
    const m = raw.match(/(?:conversationId|conversation_id)["'\s:=]+([A-Za-z0-9_-]{4,80})/i);
    return m ? m[1] : '';
  }

  function shortText(val, max = 140) {
    const str = String(val ?? '').trim();
    if (!str) return '';
    return str.length <= max ? str : str.slice(0, max - 1) + '…';
  }

  function pickLabel(name, inp) {
    if (inp && typeof inp === 'object') {
      for (const k of ['name', 'Role', 'role', 'description', 'Description', 'subagent_type', 'TypeName', 'type']) {
        if (typeof inp[k] === 'string' && inp[k].trim()) {
          return shortText(inp[k].trim(), 44);
        }
      }
    }
    return String(name || 'Subagent');
  }

  function pickType(name, inp) {
    const low = String(name || '').trim().toLowerCase();
    if (low === 'swarm') return 'swarm';
    if (inp && typeof inp === 'object') {
      const t = inp.subagent_type || inp.TypeName || inp.type || inp.Role || inp.role;
      if (typeof t === 'string' && t.trim()) return shortText(t.trim(), 28);
    }
    return String(name || 'subagent');
  }

  function pickPrompt(inp) {
    if (!inp || typeof inp !== 'object') return '';
    return String(inp.prompt || inp.Prompt || inp.brief || inp.task || inp.Script || inp.Description || '');
  }

  function pickModel(inp, fallbackModel = '') {
    if (!inp || typeof inp !== 'object') return fallbackModel || '';
    return String(inp.model || inp.Model || fallbackModel || '');
  }

  function pickIsolation(inp) {
    if (!inp || typeof inp !== 'object') return '';
    return String(inp.isolation || inp.Workspace || inp.workspace || '');
  }

  function toolArgSummary(input) {
    if (!input || typeof input !== 'object') return '';
    for (const k of ['command', 'CommandLine', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'Recipient']) {
      if (input[k]) return shortText(input[k], 90);
    }
    const keys = Object.keys(input);
    return keys.length ? shortText(JSON.stringify(input), 90) : '';
  }

  function buildSubagentGraph(chat, liveEvents = null) {
    const safeChat = chat && typeof chat === 'object' ? chat : {};
    const rootId = 'root';
    const rootNode = {
      id: rootId,
      parentId: null,
      name: safeChat.title || 'Coordinator',
      type: safeChat.provider || 'agent',
      status: 'done',
      model: safeChat.model || '',
      isolation: '',
      prompt: '',
      output: '',
      tools: [],
      toolCount: 0,
      messages: [],
      conversationId: safeChat.session_id || '',
      turnIndex: 0,
      isRoot: true,
    };

    const nodes = [rootNode];
    const nodeById = { [rootId]: rootNode };
    const convToNodeId = {};
    const nameToNodeId = {};
    const edges = [];
    const rootTools = [];

    const turns = [];
    for (const m of safeChat.messages || []) {
      if (m && m.role === 'assistant') {
        turns.push({ isLive: false, events: Array.isArray(m.events) ? m.events : [] });
      }
    }
    if (Array.isArray(liveEvents) && liveEvents.length) {
      turns.push({ isLive: true, events: liveEvents });
    }

    let anyTurnLive = false;
    let messageCount = 0;

    function resolveNode(ref) {
      if (!ref) return null;
      const key = String(ref).trim();
      if (nodeById[key]) return nodeById[key];
      if (convToNodeId[key] && nodeById[convToNodeId[key]]) return nodeById[convToNodeId[key]];
      const low = key.toLowerCase();
      if (nameToNodeId[low] && nodeById[nameToNodeId[low]]) return nodeById[nameToNodeId[low]];
      return null;
    }

    function registerNode(node) {
      nodes.push(node);
      nodeById[node.id] = node;
      nameToNodeId[node.name.toLowerCase()] = node.id;
      if (node.rawName) nameToNodeId[node.rawName.toLowerCase()] = node.id;
      if (node.conversationId) convToNodeId[node.conversationId] = node.id;
      edges.push({
        from: node.parentId,
        to: node.id,
        kind: 'spawn',
        label: node.type,
        running: node.status === 'running',
      });
    }

    function addToolToNode(nodeId, ev) {
      const target = nodeById[nodeId];
      if (!target) return null;
      const toolEntry = {
        id: String(ev.id || ''),
        name: String(ev.name || 'tool'),
        arg: toolArgSummary(ev.input),
        input: ev.input || {},
        result: null,
      };
      target.tools.push(toolEntry);
      target.toolCount = target.tools.length;
      return toolEntry;
    }

    const subToolById = {};
    const msgToolById = {};

    turns.forEach((turn, turnIndex) => {
      if (turn.isLive) anyTurnLive = true;
      let sawDone = false;
      let wasStopped = false;
      const turnSpawnIds = [];
      const turnRootToolsById = {};
      const turnRootTools = [];
      const turnSubToolsById = {};
      const turnSubTools = [];

      for (const ev of turn.events) {
        if (!ev || typeof ev !== 'object') continue;
        const t = ev.type;

        if (t === 'tool_use') {
          const tid = String(ev.id || `tool_${turnIndex}_${nodes.length}`);
          const tname = String(ev.name || '');
          const low = tname.toLowerCase();
          const tinp = (ev.input && typeof ev.input === 'object') ? ev.input : {};

          if (isSubagentTool(tname, tinp)) {
            if (low === 'swarm' && Array.isArray(tinp.tasks) && tinp.tasks.length > 0) {
              const base = String(tinp.name || 'worker');
              tinp.tasks.forEach((sliceTarget, idx) => {
                const wName = `${base}-${idx + 1}`;
                const wid = `${tid}__${idx + 1}`;
                if (!nodeById[wid]) {
                  registerNode({
                    id: wid,
                    parentId: rootId,
                    name: wName,
                    rawName: wName,
                    type: 'swarm',
                    status: turn.isLive ? 'running' : 'done',
                    model: pickModel(tinp, safeChat.model),
                    isolation: pickIsolation(tinp),
                    prompt: `${sliceTarget}\n\n${pickPrompt(tinp)}`.trim(),
                    output: '',
                    tools: [],
                    toolCount: 0,
                    messages: [],
                    conversationId: '',
                    turnIndex,
                    isRoot: false,
                  });
                  turnSpawnIds.push(wid);
                }
              });
            } else if (low === 'swarm' && typeof tinp.n === 'number' && tinp.n > 1) {
              const base = String(tinp.name || 'worker');
              for (let idx = 0; idx < tinp.n; idx++) {
                const wName = `${base}-${idx + 1}`;
                const wid = `${tid}__${idx + 1}`;
                if (!nodeById[wid]) {
                  registerNode({
                    id: wid,
                    parentId: rootId,
                    name: wName,
                    rawName: wName,
                    type: 'swarm',
                    status: turn.isLive ? 'running' : 'done',
                    model: pickModel(tinp, safeChat.model),
                    isolation: pickIsolation(tinp),
                    prompt: pickPrompt(tinp),
                    output: '',
                    tools: [],
                    toolCount: 0,
                    messages: [],
                    conversationId: '',
                    turnIndex,
                    isRoot: false,
                  });
                  turnSpawnIds.push(wid);
                }
              }
            } else if (!nodeById[tid]) {
              const rawName = typeof tinp.name === 'string' ? tinp.name.trim() : '';
              const parentId = (tinp.fork && resolveNode(tinp.fork)) ? resolveNode(tinp.fork).id : rootId;
              registerNode({
                id: tid,
                parentId,
                name: pickLabel(tname, tinp),
                rawName,
                type: pickType(tname, tinp),
                status: turn.isLive ? 'running' : 'done',
                model: pickModel(tinp, safeChat.model),
                isolation: pickIsolation(tinp),
                prompt: pickPrompt(tinp),
                output: '',
                tools: [],
                toolCount: 0,
                messages: [],
                conversationId: '',
                turnIndex,
                isRoot: false,
              });
              turnSpawnIds.push(tid);
            }
          } else if (low === 'send_message') {
            const rec = tinp.Recipient || tinp.recipient || '';
            const msg = tinp.Message || tinp.message || '';
            const target = resolveNode(rec);
            messageCount += 1;
            if (target) {
              target.messages.push({ from: rootId, text: String(msg) });
              edges.push({
                from: rootId,
                to: target.id,
                kind: 'message',
                label: shortText(msg, 36) || 'message',
                running: false,
              });
            }
            msgToolById[tid] = { from: rootId, recipient: rec };
          } else if (low === 'swarm' && String(tinp.action || '').toLowerCase() === 'kill') {
            const target = resolveNode(tinp.name);
            if (target) target.status = 'killed';
          } else if (low === 'swarm' && String(tinp.action || '').toLowerCase() === 'model') {
            const target = resolveNode(tinp.name);
            if (target && tinp.model) target.model = String(tinp.model);
          } else if (low === 'manage_subagents' && String(tinp.Action || '').toLowerCase() === 'kill') {
            const ids = Array.isArray(tinp.ConversationIds) ? tinp.ConversationIds : [];
            for (const cid of ids) {
              const target = resolveNode(cid);
              if (target) target.status = 'killed';
            }
          } else if (low === 'manage_subagents' && String(tinp.Action || '').toLowerCase() === 'kill_all') {
            for (const n of nodes) {
              if (!n.isRoot && n.status === 'running') n.status = 'killed';
            }
          } else {
            const rtEntry = {
              id: tid,
              name: tname,
              arg: toolArgSummary(tinp),
              input: tinp,
              result: null,
              isError: false,
            };
            rootTools.push(rtEntry);
            turnRootTools.push(rtEntry);
            turnRootToolsById[tid] = rtEntry;
          }
        } else if (ev.type === 'tool_result') {
          const tid = String(ev.id || '');
          const text = String(ev.text || '');
          const isErr = !!ev.is_error;
          const node = nodeById[tid];
          if (node) {
            node.status = isErr ? 'error' : (node.status === 'killed' ? 'killed' : 'done');
            if (text) node.output = text;
            const convId = extractConversationId(text);
            if (convId) {
              node.conversationId = convId;
              convToNodeId[convId] = node.id;
            }
          }
          // Check sharded swarm workers spawned under tid__k
          for (const spawnId of turnSpawnIds) {
            if (spawnId.startsWith(tid + '__') && nodeById[spawnId]) {
              const wNode = nodeById[spawnId];
              wNode.status = isErr ? 'error' : (wNode.status === 'killed' ? 'killed' : 'done');
              if (text && !wNode.output) wNode.output = text;
            }
          }
          const rt = turnRootToolsById[tid] || rootTools.find((x) => x.id === tid && !x.result);
          if (rt) {
            rt.isError = isErr;
            rt.result = { text, is_error: isErr };
          }
        } else if (t === 'subagent_tool_use') {
          const pid = String(ev.parent_id || rootId);
          const tid = String(ev.id || '');
          const tname = String(ev.name || 'tool');
          const tinp = (ev.input && typeof ev.input === 'object') ? ev.input : {};

          if (isSubagentTool(tname, tinp) && tid && !nodeById[tid]) {
            const parentNode = resolveNode(pid) || rootNode;
            registerNode({
              id: tid,
              parentId: parentNode.id,
              name: pickLabel(tname, tinp),
              rawName: typeof tinp.name === 'string' ? tinp.name.trim() : '',
              type: pickType(tname, tinp),
              status: turn.isLive ? 'running' : 'done',
              model: pickModel(tinp, parentNode.model || safeChat.model),
              isolation: pickIsolation(tinp),
              prompt: pickPrompt(tinp),
              output: '',
              tools: [],
              toolCount: 0,
              messages: [],
              conversationId: '',
              turnIndex,
              isRoot: false,
            });
            turnSpawnIds.push(tid);
          } else {
            const parentNode = resolveNode(pid) || rootNode;
            const entry = addToolToNode(parentNode.id, ev);
            if (entry) {
              turnSubTools.push(entry);
              if (tid) {
                subToolById[tid] = entry;
                turnSubToolsById[tid] = entry;
              }
            }
            if (tname.toLowerCase() === 'send_message') {
              const target = resolveNode(tinp.Recipient || tinp.recipient || '');
              const msg = tinp.Message || tinp.message || '';
              messageCount += 1;
              if (target) {
                target.messages.push({ from: parentNode.id, text: String(msg) });
                edges.push({
                  from: parentNode.id,
                  to: target.id,
                  kind: 'message',
                  label: shortText(msg, 36) || 'message',
                  running: false,
                });
              }
            }
          }
        } else if (t === 'subagent_tool_result') {
          const tid = String(ev.id || '');
          const text = String(ev.text || '');
          const isErr = !!ev.is_error;
          if (nodeById[tid]) {
            nodeById[tid].status = isErr ? 'error' : 'done';
            if (text) nodeById[tid].output = text;
          } else {
            const st = turnSubToolsById[tid] || subToolById[tid];
            if (st) st.result = { text, is_error: isErr };
          }
        } else if (t === 'done') {
          sawDone = true;
          wasStopped = !!ev.stopped;
        }
      }

      if (sawDone || !turn.isLive) {
        for (const sid of turnSpawnIds) {
          const n = nodeById[sid];
          if (n && n.status === 'running') {
            n.status = wasStopped ? 'stopped' : 'done';
          }
        }
        for (const rt of turnRootTools) {
          if (!rt.result) {
            rt.result = { text: '', is_error: false, stopped: wasStopped };
          }
        }
        for (const st of turnSubTools) {
          if (!st.result) {
            st.result = { text: '', is_error: false, stopped: wasStopped };
          }
        }
      }
    });

    rootNode.tools = rootTools;
    rootNode.toolCount = rootTools.length;
    rootNode.status = anyTurnLive ? 'running' : 'done';

    for (const edge of edges) {
      if (edge.kind === 'spawn') {
        const target = nodeById[edge.to];
        edge.running = !!(target && target.status === 'running');
      }
    }

    // Compute depths
    const depthById = { [rootId]: 0 };
    let maxDepth = 0;
    for (const n of nodes) {
      if (n.isRoot) continue;
      let d = 1;
      let curParent = n.parentId;
      const seen = new Set([n.id]);
      while (curParent && curParent !== rootId && nodeById[curParent] && !seen.has(curParent)) {
        seen.add(curParent);
        d += 1;
        curParent = nodeById[curParent].parentId;
      }
      depthById[n.id] = d;
      if (d > maxDepth) maxDepth = d;
    }

    const childNodes = nodes.filter((n) => !n.isRoot);
    const stats = {
      totalSubagents: childNodes.length,
      runningCount: childNodes.filter((n) => n.status === 'running').length,
      doneCount: childNodes.filter((n) => n.status === 'done').length,
      errorCount: childNodes.filter((n) => n.status === 'error').length,
      stoppedCount: childNodes.filter((n) => n.status === 'stopped' || n.status === 'killed').length,
      totalTools: childNodes.reduce((s, n) => s + n.toolCount, 0),
      rootTools: rootNode.toolCount,
      maxDepth,
      messageCount,
    };

    return {
      root: rootNode,
      nodes,
      nodeById,
      depthById,
      edges,
      stats,
      turnsCount: turns.length,
    };
  }

  function layoutSubagentGraph(graph, opts = {}) {
    const nodeWidth = opts.nodeWidth || 224;
    const nodeHeight = opts.nodeHeight || 96;
    const gapX = opts.gapX || 32;
    const gapY = opts.gapY || 64;
    const pad = opts.pad || 36;
    const statusFilter = opts.statusFilter || 'all';

    if (!graph || !graph.nodes || !graph.nodes.length) {
      return { width: 400, height: 240, nodes: [], edges: [] };
    }

    const keepIds = new Set(['root']);
    if (statusFilter === 'all') {
      for (const n of graph.nodes) keepIds.add(n.id);
    } else {
      for (const n of graph.nodes) {
        if (n.isRoot) continue;
        const matches = (statusFilter === 'error')
          ? (n.status === 'error' || n.status === 'killed' || n.status === 'stopped')
          : n.status === statusFilter;
        if (matches) {
          keepIds.add(n.id);
          let pid = n.parentId;
          const guard = new Set();
          while (pid && !guard.has(pid) && graph.nodeById[pid]) {
            guard.add(pid);
            keepIds.add(pid);
            pid = graph.nodeById[pid].parentId;
          }
        }
      }
    }

    const childrenMap = new Map();
    for (const n of graph.nodes) {
      if (keepIds.has(n.id)) childrenMap.set(n.id, []);
    }
    for (const n of graph.nodes) {
      if (!n.isRoot && keepIds.has(n.id)) {
        const pid = childrenMap.has(n.parentId) ? n.parentId : 'root';
        childrenMap.get(pid).push(n);
      }
    }

    const subtreeW = new Map();
    function measure(id) {
      const ch = childrenMap.get(id) || [];
      if (!ch.length) {
        subtreeW.set(id, nodeWidth);
        return nodeWidth;
      }
      let sum = 0;
      ch.forEach((c, idx) => {
        if (idx > 0) sum += gapX;
        sum += measure(c.id);
      });
      const w = Math.max(nodeWidth, sum);
      subtreeW.set(id, w);
      return w;
    }

    const totalW = measure('root');
    const positioned = [];
    const posById = {};
    let maxDepth = 0;

    function place(id, leftX, depth) {
      if (depth > maxDepth) maxDepth = depth;
      const node = graph.nodeById[id];
      const boxW = subtreeW.get(id) || nodeWidth;
      const x = leftX + (boxW - nodeWidth) / 2;
      const y = pad + depth * (nodeHeight + gapY);
      const item = { ...node, x, y, w: nodeWidth, h: nodeHeight, depth };
      positioned.push(item);
      posById[id] = item;

      const ch = childrenMap.get(id) || [];
      if (!ch.length) return;
      let childrenTotal = 0;
      ch.forEach((c, idx) => {
        if (idx > 0) childrenTotal += gapX;
        childrenTotal += subtreeW.get(c.id) || nodeWidth;
      });
      let cursorX = leftX + (boxW - childrenTotal) / 2;
      for (const c of ch) {
        const cw = subtreeW.get(c.id) || nodeWidth;
        place(c.id, cursorX, depth + 1);
        cursorX += cw + gapX;
      }
    }

    place('root', pad, 0);

    const laidOutEdges = [];
    for (const e of graph.edges || []) {
      const src = posById[e.from];
      const dst = posById[e.to];
      if (!src || !dst) continue;
      if (e.kind === 'message') {
        const sx = src.x + src.w / 2;
        const sy = src.y + src.h / 2;
        const dx = dst.x + dst.w / 2;
        const dy = dst.y + dst.h / 2;
        const midX = (sx + dx) / 2 + 40;
        const midY = (sy + dy) / 2 - 20;
        laidOutEdges.push({
          ...e,
          path: `M ${sx} ${sy} Q ${midX} ${midY} ${dx} ${dy}`,
        });
      } else {
        const sx = src.x + src.w / 2;
        const sy = src.y + src.h;
        const dx = dst.x + dst.w / 2;
        const dy = dst.y;
        const cy = (sy + dy) / 2;
        laidOutEdges.push({
          ...e,
          path: `M ${sx} ${sy} C ${sx} ${cy}, ${dx} ${cy}, ${dx} ${dy}`,
        });
      }
    }

    const width = Math.max(400, totalW + pad * 2);
    const height = Math.max(260, pad * 2 + (maxDepth + 1) * nodeHeight + maxDepth * gapY);

    return {
      width,
      height,
      nodes: positioned,
      edges: laidOutEdges,
    };
  }

  return {
    SPAWN_TOOL_NAMES,
    isSubagentTool,
    extractConversationId,
    buildSubagentGraph,
    layoutSubagentGraph,
  };
});
