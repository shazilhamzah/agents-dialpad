'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PdfUtil = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_CANVAS_PIXELS = 12000000;

  /**
   * Calculate render and CSS scale for a PDF page, clamping render scale so canvas
   * pixel budget stays under MAX_CANVAS_PIXELS (12M px).
   */
  function calculatePageScale({ cssWidth, dpr = 1, zoom = 1, viewportWidth, viewportHeight }) {
    if (!viewportWidth || !viewportHeight || !cssWidth) {
      return {
        cssScale: 1,
        renderScale: 1,
        cssWidth: viewportWidth || 0,
        cssHeight: viewportHeight || 0,
        canvasWidth: 0,
        canvasHeight: 0,
        clamped: false,
        pixelCount: 0,
      };
    }
    const clampedDpr = Math.min(Math.max(dpr, 1), 3);
    const fitScale = cssWidth / viewportWidth;
    const cssScale = fitScale * zoom;
    let renderScale = cssScale * clampedDpr;

    const unconstrainedPixels = (viewportWidth * renderScale) * (viewportHeight * renderScale);
    let clamped = false;
    if (unconstrainedPixels > MAX_CANVAS_PIXELS) {
      renderScale = Math.sqrt(MAX_CANVAS_PIXELS / (viewportWidth * viewportHeight));
      clamped = true;
    }

    const canvasWidth = Math.floor(viewportWidth * renderScale);
    const canvasHeight = Math.floor(viewportHeight * renderScale);

    return {
      cssScale,
      renderScale,
      cssWidth: viewportWidth * cssScale,
      cssHeight: viewportHeight * cssScale,
      canvasWidth,
      canvasHeight,
      clamped,
      pixelCount: canvasWidth * canvasHeight,
    };
  }

  /**
   * Determine which pages to render and which to retain/release.
   * Render window: [currentPage - renderRadius, currentPage + renderRadius]
   * Retain window: [currentPage - releaseRadius, currentPage + releaseRadius]
   */
  function getRenderWindow(currentPage, totalPages, renderRadius = 2, releaseRadius = 4) {
    if (totalPages <= 0) {
      return {
        renderPages: [],
        retainPages: [],
        renderStart: 0,
        renderEnd: 0,
        retainStart: 0,
        retainEnd: 0,
        shouldRender: () => false,
        shouldRetain: () => false,
        shouldRelease: () => true,
      };
    }
    const validCurrent = Math.max(1, Math.min(totalPages, currentPage || 1));
    const renderStart = Math.max(1, validCurrent - renderRadius);
    const renderEnd = Math.min(totalPages, validCurrent + renderRadius);
    const retainStart = Math.max(1, validCurrent - releaseRadius);
    const retainEnd = Math.min(totalPages, validCurrent + releaseRadius);

    const renderPages = [];
    for (let p = renderStart; p <= renderEnd; p++) renderPages.push(p);

    const retainPages = [];
    for (let p = retainStart; p <= retainEnd; p++) retainPages.push(p);

    return {
      renderPages,
      retainPages,
      renderStart,
      renderEnd,
      retainStart,
      retainEnd,
      shouldRender: (p) => p >= renderStart && p <= renderEnd,
      shouldRetain: (p) => p >= retainStart && p <= retainEnd,
      shouldRelease: (p) => p < retainStart || p > retainEnd,
    };
  }

  /**
   * Prune position map to the newest maxEntries by timestamp t.
   */
  function prunePositionMap(map, maxEntries = 50) {
    if (!map || typeof map !== 'object') return {};
    const entries = Object.entries(map);
    if (entries.length <= maxEntries) return { ...map };

    entries.sort((a, b) => {
      const ta = (a[1] && typeof a[1].t === 'number') ? a[1].t : 0;
      const tb = (b[1] && typeof b[1].t === 'number') ? b[1].t : 0;
      return tb - ta;
    });

    const pruned = {};
    for (let i = 0; i < maxEntries; i++) {
      const [k, v] = entries[i];
      pruned[k] = v;
    }
    return pruned;
  }

  /**
   * Only http:, https:, and mailto: links are allowed.
   * Everything else (javascript:, data:, file:, etc.) is rejected.
   */
  function filterLinkUrl(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed) return null;

    try {
      // In browser or Node, check protocol
      // Handle protocol-relative //example.com by disallowing unless explicitly http/https/mailto
      if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
        return trimmed;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Flatten recursive PDF outline tree into depth-first list with level.
   */
  function flattenOutline(outline, level = 0) {
    if (!Array.isArray(outline)) return [];
    const flat = [];
    for (const item of outline) {
      if (!item) continue;
      flat.push({
        title: item.title || '',
        dest: item.dest || null,
        url: item.url || null,
        level,
        count: item.count || 0,
      });
      if (Array.isArray(item.items) && item.items.length > 0) {
        flat.push(...flattenOutline(item.items, level + 1));
      }
    }
    return flat;
  }

  /**
   * Normalize string per code point with NFKC + lowercase, returning normalized string
   * and mapping arrays from normalized code-unit index to original start/end indices.
   */
  function normalizeWithMap(str) {
    let norm = '';
    const origStart = [];
    const origEnd = [];
    for (let i = 0; i < str.length; ) {
      const cp = str.codePointAt(i);
      const ch = String.fromCodePoint(cp);
      const step = ch.length;
      const n = ch.normalize('NFKC').toLowerCase();
      for (let k = 0; k < n.length; k++) {
        origStart.push(i);
        origEnd.push(i + step);
      }
      norm += n;
      i += step;
    }
    return { norm, origStart, origEnd };
  }

  /**
   * Find all non-overlapping occurrences of query in text (NFKC-normalized, case-insensitive).
   */
  function findMatchesInText(text, query) {
    if (!text || !query || typeof text !== 'string' || typeof query !== 'string') return [];
    const q = query.normalize('NFKC').toLowerCase();
    if (!q) return [];
    const { norm: t, origStart, origEnd } = normalizeWithMap(text);
    const matches = [];
    let pos = 0;
    while ((pos = t.indexOf(q, pos)) !== -1) {
      const endNorm = pos + q.length;
      matches.push({
        start: origStart[pos],
        end: origEnd[endNorm - 1],
      });
      pos += q.length;
    }
    return matches;
  }

  /**
   * Extract full page text and character mapping from PDF text items.
   */
  function extractPageText(items) {
    if (!Array.isArray(items)) return { text: '', charMap: [] };
    let fullText = '';
    const charMap = [];

    for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
      const it = items[itemIdx];
      const s = it?.str || '';
      for (let cIdx = 0; cIdx < s.length; cIdx++) {
        charMap.push({ itemIndex: itemIdx, charIndex: cIdx });
        fullText += s[cIdx];
      }
      if (it?.hasEOL) {
        charMap.push({ itemIndex: itemIdx, charIndex: s.length });
        fullText += '\n';
      } else if (itemIdx < items.length - 1 && !s.endsWith(' ')) {
        charMap.push({ itemIndex: itemIdx, charIndex: s.length });
        fullText += ' ';
      }
    }
    return { text: fullText, charMap };
  }

  /**
   * Find matches in page items, returning item-level ranges for highlighting.
   */
  function findMatchesInPage(items, query) {
    if (!items || !query) return [];
    const { text, charMap } = extractPageText(items);
    const rawMatches = findMatchesInText(text, query);
    const results = [];

    for (const rm of rawMatches) {
      if (rm.start >= charMap.length || rm.end > charMap.length) continue;
      const startInfo = charMap[rm.start];
      const endInfo = charMap[rm.end - 1];
      if (!startInfo || !endInfo) continue;

      results.push({
        start: rm.start,
        end: rm.end,
        startItem: startInfo.itemIndex,
        startChar: startInfo.charIndex,
        endItem: endInfo.itemIndex,
        endChar: endInfo.charIndex + 1,
      });
    }
    return results;
  }

  /**
   * Find matches across pre-extracted pages, capping at maxMatches (default 2000).
   */
  function searchDocument(pagesTextMap, query, maxMatches = 2000) {
    if (!query) return { total: 0, capped: false, matches: [] };
    const results = [];
    let count = 0;
    let capped = false;

    for (const [pageNumStr, items] of Object.entries(pagesTextMap)) {
      const pageNum = parseInt(pageNumStr, 10);
      const pageHits = findMatchesInPage(items, query);
      for (const hit of pageHits) {
        count++;
        if (count > maxMatches) {
          capped = true;
          break;
        }
        results.push({ page: pageNum, ...hit });
      }
      if (capped) break;
    }

    return {
      total: count > maxMatches ? maxMatches : count,
      capped,
      matches: results,
    };
  }

  /**
   * Compute scrollLeft/scrollTop after zoom so the point under (anchorX, anchorY) stays anchored.
   */
  function zoomAnchor({ pageTop, pageLeft, pointInPageX, pointInPageY, ratio, anchorX, anchorY }) {
    return {
      scrollLeft: Math.max(0, pageLeft + pointInPageX * ratio - anchorX),
      scrollTop: Math.max(0, pageTop + pointInPageY * ratio - anchorY),
    };
  }

  /**
   * Return 1-based page number whose wrapper offsetTop contains y (binary search over sorted offsets).
   */
  function pageAtOffset(offsets, y) {
    if (!Array.isArray(offsets) || offsets.length === 0) return 1;
    let lo = 0;
    let hi = offsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (offsets[mid] <= y) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo + 1;
  }

  return {
    MAX_CANVAS_PIXELS,
    calculatePageScale,
    getRenderWindow,
    prunePositionMap,
    filterLinkUrl,
    flattenOutline,
    findMatchesInText,
    extractPageText,
    findMatchesInPage,
    searchDocument,
    zoomAnchor,
    pageAtOffset,
  };
});
