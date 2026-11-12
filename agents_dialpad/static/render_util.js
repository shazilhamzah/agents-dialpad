'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RenderUtil = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function chatListSignature(chats, runningId) {
    if (!Array.isArray(chats)) return '';
    return chats.map((c) =>
      `${c.id}:${c.title || ''}:${c.updated || c.updated_at || 0}:${c.pinned ? 1 : 0}:${(c.id === runningId || c.running) ? 1 : 0}`
    ).join('|');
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
    splitLiveEvents,
  };
});
