'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RenderUtil = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function chatListSignature(chats, runningId, folders) {
    if (!Array.isArray(chats)) return '';
    const chatSig = chats.map((c) => {
      const folder = c.folder ? `:${c.folder}` : '';
      return `${c.id}:${c.title || ''}:${c.updated || c.updated_at || 0}:${c.pinned ? 1 : 0}:${(c.id === runningId || c.running) ? 1 : 0}${folder}`;
    }).join('|');
    if (!folders || typeof folders !== 'object') return chatSig;
    const keys = Object.keys(folders).sort();
    if (!keys.length) return chatSig;
    const folderSig = keys.map((k) => `${k}=[${(Array.isArray(folders[k]) ? folders[k] : []).join(',')}]`).join(';');
    return `${chatSig}##${folderSig}`;
  }

  function groupChatsByProject(chats, folders) {
    const list = Array.isArray(chats) ? chats : [];
    const folderMap = (folders && typeof folders === 'object') ? folders : {};
    const pinned = [];
    const projMap = new Map();

    const ensureProj = (proj) => {
      if (!projMap.has(proj)) projMap.set(proj, []);
      return projMap.get(proj);
    };

    for (const c of list) {
      if (c.pinned) {
        pinned.push(c);
      } else {
        const proj = (c.project && c.project.trim()) || 'General';
        ensureProj(proj).push(c);
      }
    }

    for (const proj of Object.keys(folderMap)) {
      if (Array.isArray(folderMap[proj]) && folderMap[proj].length) {
        ensureProj(proj);
      }
    }

    const projects = [];
    for (const [project, projChats] of projMap) {
      const rootNodes = new Map();

      const ensureNode = (rawPath) => {
        const parts = String(rawPath || '').split('/').map((s) => s.trim()).filter(Boolean);
        if (!parts.length) return null;
        let map = rootNodes;
        let curNode = null;
        let curPath = '';
        for (const part of parts) {
          curPath = curPath ? `${curPath}/${part}` : part;
          let existing = null;
          for (const [k, v] of map) {
            if (k.toLowerCase() === part.toLowerCase()) {
              existing = v;
              break;
            }
          }
          if (!existing) {
            existing = {
              name: part,
              path: curPath,
              chats: [],
              totalCount: 0,
              _children: new Map(),
              folders: [],
            };
            map.set(part, existing);
          }
          curNode = existing;
          map = existing._children;
        }
        return curNode;
      };

      const configured = Array.isArray(folderMap[project]) ? folderMap[project] : [];
      for (const f of configured) {
        if (typeof f === 'string' && f.trim()) ensureNode(f);
      }

      const rootChats = [];
      for (const c of projChats) {
        const fname = (c.folder && typeof c.folder === 'string') ? c.folder.trim() : '';
        const node = fname ? ensureNode(fname) : null;
        if (node) {
          node.chats.push(c);
        } else {
          rootChats.push(c);
        }
      }

      const finalize = (map) => {
        const arr = Array.from(map.values()).sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );
        for (const node of arr) {
          node.folders = finalize(node._children);
          delete node._children;
          node.totalCount = node.chats.length + node.folders.reduce((sum, ch) => sum + ch.totalCount, 0);
        }
        return arr;
      };

      projects.push({
        project,
        totalCount: projChats.length,
        folders: finalize(rootNodes),
        rootChats,
      });
    }

    return { pinned, projects };
  }

  function flattenFolderTree(nodes, depth = 0, out = []) {
    if (!Array.isArray(nodes)) return out;
    for (const node of nodes) {
      out.push({ name: node.name, path: node.path, depth });
      if (node.folders && node.folders.length) {
        flattenFolderTree(node.folders, depth + 1, out);
      }
    }
    return out;
  }

  function splitLiveEvents(events, renderedIndex = 0) {
    const completedBlocks = [];
    let i = Math.max(0, renderedIndex);
    let pending = null;

    while (i < events.length) {
      const ev = events[i];

      if (ev.type === 'text') {
        let j = i;
        while (j < events.length && events[j].type === 'text') {
          j++;
        }
        if (j < events.length) {
          const text = events.slice(i, j).map((e) => e.text).join('');
          completedBlocks.push({
            kind: 'text',
            startIndex: i,
            endIndex: j,
            text,
          });
          i = j;
        } else {
          const text = events.slice(i, j).map((e) => e.text).join('');
          pending = {
            kind: 'text',
            startIndex: i,
            endIndex: j,
            text,
          };
          break;
        }
      } else if (ev.type === 'tool_use') {
        let resultIdx = -1;
        for (let k = i + 1; k < events.length; k++) {
          if (events[k].type === 'tool_result' && String(events[k].id) === String(ev.id)) {
            resultIdx = k;
            break;
          }
        }
        if (resultIdx !== -1) {
          completedBlocks.push({
            kind: 'tool',
            startIndex: i,
            endIndex: resultIdx + 1,
            useEvent: ev,
            resultEvent: events[resultIdx],
          });
          if (resultIdx === i + 1) {
            i += 2;
          } else {
            i += 1;
          }
        } else {
          pending = {
            kind: 'tool',
            startIndex: i,
            endIndex: i + 1,
            useEvent: ev,
            resultEvent: null,
          };
          break;
        }
      } else if (ev.type === 'tool_result') {
        i++;
      } else if (ev.type === 'approval') {
        let resultIdx = -1;
        for (let k = i + 1; k < events.length; k++) {
          if (events[k].type === 'approval_result' && String(events[k].id) === String(ev.id)) {
            resultIdx = k;
            break;
          }
        }
        if (resultIdx !== -1) {
          completedBlocks.push({
            kind: 'approval',
            startIndex: i,
            endIndex: resultIdx + 1,
            approvalEvent: ev,
            resultEvent: events[resultIdx],
          });
          if (resultIdx === i + 1) i += 2; else i += 1;
        } else {
          pending = {
            kind: 'approval',
            startIndex: i,
            endIndex: i + 1,
            approvalEvent: ev,
            resultEvent: null,
          };
          break;
        }
      } else if (ev.type === 'approval_result') {
        i++;
      } else if (ev.type === 'error') {
        completedBlocks.push({
          kind: 'error',
          startIndex: i,
          endIndex: i + 1,
          event: ev,
        });
        i++;
      } else if (ev.type === 'done') {
        completedBlocks.push({
          kind: 'done',
          startIndex: i,
          endIndex: i + 1,
          event: ev,
        });
        i++;
      } else {
        i++;
      }
    }

    return {
      renderedIndex: i,
      completedBlocks,
      pending,
    };
  }

  return {
    chatListSignature,
    groupChatsByProject,
    flattenFolderTree,
    splitLiveEvents,
  };
});
