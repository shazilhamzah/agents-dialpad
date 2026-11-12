'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Gestures = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function zoomAroundPoint(current, factor, point, minScale = 0.5, maxScale = 5.0) {
    const currentScale = current.scale || 1;
    const currentX = current.x || 0;
    const currentY = current.y || 0;
    const targetScale = Math.min(maxScale, Math.max(minScale, currentScale * factor));
    if (currentScale === targetScale) {
      return { scale: currentScale, x: currentX, y: currentY };
    }
    const ratio = targetScale / currentScale;
    const x = point.x - (point.x - currentX) * ratio;
    const y = point.y - (point.y - currentY) * ratio;
    return { scale: targetScale, x, y };
  }

  function clampPan({ x, y, scale }, container, content) {
    const sw = content.width * scale;
    const sh = content.height * scale;
    let cx = x;
    let cy = y;

    if (sw <= container.width) {
      cx = (container.width - sw) / 2;
    } else {
      const minX = container.width - sw;
      const maxX = 0;
      cx = Math.min(maxX, Math.max(minX, x));
    }

    if (sh <= container.height) {
      cy = (container.height - sh) / 2;
    } else {
      const minY = container.height - sh;
      const maxY = 0;
      cy = Math.min(maxY, Math.max(minY, y));
    }

    return { x: cx, y: cy, scale };
  }

  function attachPinchPan(container, target, options = {}) {
    const minScale = options.minScale || 0.5;
    const maxScale = options.maxScale || 5.0;
    const onTransform = options.onTransform || (() => {});
    const onGestureEnd = options.onGestureEnd || (() => {});

    let state = { x: 0, y: 0, scale: 1 };
    const pointers = new Map();
    let startDist = 0;
    let startScale = 1;
    let lastMidpoint = { x: 0, y: 0 };
    let lastTapTime = 0;
    let lastTapPos = { x: 0, y: 0 };

    function getMidpoint(p1, p2) {
      return {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
      };
    }

    function getContentSize() {
      if (options.getContentSize) return options.getContentSize();
      return {
        width: target.naturalWidth || target.videoWidth || target.offsetWidth || container.clientWidth,
        height: target.naturalHeight || target.videoHeight || target.offsetHeight || container.clientHeight,
      };
    }

    function applyClamp() {
      const cBox = { width: container.clientWidth, height: container.clientHeight };
      const content = getContentSize();
      state = clampPan(state, cBox, content);
      onTransform(state);
    }

    container.addEventListener('gesturestart', (e) => e.preventDefault());

    container.addEventListener('pointerdown', (e) => {
      container.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 1) {
        const now = performance.now();
        const distFromLast = Math.hypot(e.clientX - lastTapPos.x, e.clientY - lastTapPos.y);
        if (now - lastTapTime < 300 && distFromLast < 30) {
          // Double tap toggles between fit (1x) and 2.5x around tap point
          const rect = container.getBoundingClientRect();
          const tapPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
          const targetS = Math.abs(state.scale - 1) < 0.1 ? 2.5 : 1.0;
          state = zoomAroundPoint(state, targetS / state.scale, tapPt, minScale, maxScale);
          applyClamp();
          onGestureEnd(state);
          lastTapTime = 0;
          return;
        }
        lastTapTime = now;
        lastTapPos = { x: e.clientX, y: e.clientY };
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        startDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        startScale = state.scale;
        const rect = container.getBoundingClientRect();
        const mid = getMidpoint(pts[0], pts[1]);
        lastMidpoint = { x: mid.x - rect.left, y: mid.y - rect.top };
      }
    });

    container.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 1) {
        // Pan if zoomed in or if allowed
        if (state.scale > 1.01 || options.allowPanWhenFit) {
          state.x += e.movementX || 0;
          state.y += e.movementY || 0;
          applyClamp();
        }
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (startDist > 0) {
          const factor = (dist / startDist) * (startScale / state.scale);
          const rect = container.getBoundingClientRect();
          const mid = getMidpoint(pts[0], pts[1]);
          const currentMid = { x: mid.x - rect.left, y: mid.y - rect.top };
          state = zoomAroundPoint(state, factor, currentMid, minScale, maxScale);
          state.x += currentMid.x - lastMidpoint.x;
          state.y += currentMid.y - lastMidpoint.y;
          lastMidpoint = currentMid;
          applyClamp();
        }
      }
    });

    const onEnd = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        applyClamp();
        onGestureEnd(state);
      } else if (pointers.size === 1) {
        startDist = 0;
      }
    };

    container.addEventListener('pointerup', onEnd);
    container.addEventListener('pointercancel', onEnd);

    return {
      getState: () => ({ ...state }),
      setState: (newState) => {
        state = { ...state, ...newState };
        applyClamp();
      },
      reset: () => {
        state = { x: 0, y: 0, scale: 1 };
        applyClamp();
      },
    };
  }

  return {
    zoomAroundPoint,
    clampPan,
    attachPinchPan,
  };
});
