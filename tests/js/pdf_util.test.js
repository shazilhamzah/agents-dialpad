import { test } from 'node:test';
import assert from 'node:assert/strict';
import PdfUtil from '../../agents_dialpad/static/pdf_util.js';

test('calculatePageScale clamps scale to keep canvas under 12M pixels', () => {
  const A4 = { viewportWidth: 595, viewportHeight: 842 };
  const Letter = { viewportWidth: 612, viewportHeight: 792 };

  // 1x zoom at 430px wide, dpr 3: fits easily under 12M pixels
  const a4Zoom1 = PdfUtil.calculatePageScale({
    cssWidth: 430,
    dpr: 3,
    zoom: 1,
    viewportWidth: A4.viewportWidth,
    viewportHeight: A4.viewportHeight,
  });
  assert.equal(a4Zoom1.clamped, false);
  assert.ok(a4Zoom1.pixelCount < PdfUtil.MAX_CANVAS_PIXELS);
  assert.ok(a4Zoom1.pixelCount > 0);

  // 2.5x zoom at 430px wide, dpr 3: exceeds 12M pixels -> clamped
  const a4Zoom25 = PdfUtil.calculatePageScale({
    cssWidth: 430,
    dpr: 3,
    zoom: 2.5,
    viewportWidth: A4.viewportWidth,
    viewportHeight: A4.viewportHeight,
  });
  assert.equal(a4Zoom25.clamped, true);
  assert.ok(a4Zoom25.pixelCount <= PdfUtil.MAX_CANVAS_PIXELS);

  // 5x zoom at 430px wide, dpr 3: clamped to 12M pixels
  const a4Zoom5 = PdfUtil.calculatePageScale({
    cssWidth: 430,
    dpr: 3,
    zoom: 5,
    viewportWidth: A4.viewportWidth,
    viewportHeight: A4.viewportHeight,
  });
  assert.equal(a4Zoom5.clamped, true);
  assert.ok(a4Zoom5.pixelCount <= PdfUtil.MAX_CANVAS_PIXELS);

  // Letter tests at 1x, 2.5x, 5x
  const letter1 = PdfUtil.calculatePageScale({
    cssWidth: 430,
    dpr: 3,
    zoom: 1,
    viewportWidth: Letter.viewportWidth,
    viewportHeight: Letter.viewportHeight,
  });
  assert.equal(letter1.clamped, false);

  const letter5 = PdfUtil.calculatePageScale({
    cssWidth: 430,
    dpr: 3,
    zoom: 5,
    viewportWidth: Letter.viewportWidth,
    viewportHeight: Letter.viewportHeight,
  });
  assert.equal(letter5.clamped, true);
  assert.ok(letter5.pixelCount <= PdfUtil.MAX_CANVAS_PIXELS);
});

test('getRenderWindow calculates ±2 render window and ±4 release window', () => {
  // Start of document (page 1 of 100)
  const winStart = PdfUtil.getRenderWindow(1, 100, 2, 4);
  assert.deepEqual(winStart.renderPages, [1, 2, 3]);
  assert.deepEqual(winStart.retainPages, [1, 2, 3, 4, 5]);
  assert.equal(winStart.shouldRender(1), true);
  assert.equal(winStart.shouldRender(3), true);
  assert.equal(winStart.shouldRender(4), false);
  assert.equal(winStart.shouldRetain(5), true);
  assert.equal(winStart.shouldRelease(6), true);

  // Middle of document (page 50 of 100)
  const winMid = PdfUtil.getRenderWindow(50, 100, 2, 4);
  assert.deepEqual(winMid.renderPages, [48, 49, 50, 51, 52]);
  assert.deepEqual(winMid.retainPages, [46, 47, 48, 49, 50, 51, 52, 53, 54]);
  assert.equal(winMid.shouldRender(49), true);
  assert.equal(winMid.shouldRender(53), false);
  assert.equal(winMid.shouldRetain(46), true);
  assert.equal(winMid.shouldRelease(45), true);
  assert.equal(winMid.shouldRelease(55), true);

  // End of document (page 100 of 100)
  const winEnd = PdfUtil.getRenderWindow(100, 100, 2, 4);
  assert.deepEqual(winEnd.renderPages, [98, 99, 100]);
  assert.deepEqual(winEnd.retainPages, [96, 97, 98, 99, 100]);
  assert.equal(winEnd.shouldRelease(95), true);
  assert.equal(winEnd.shouldRetain(96), true);
});

test('prunePositionMap keeps newest 50 entries', () => {
  const map = {};
  for (let i = 1; i <= 60; i++) {
    map[`proj/file_${i}.pdf`] = { page: i, zoom: 1, t: i * 1000 };
  }

  const pruned = PdfUtil.prunePositionMap(map, 50);
  const keys = Object.keys(pruned);
  assert.equal(keys.length, 50);

  // Oldest entries (1 through 10) must be dropped
  assert.equal('proj/file_1.pdf' in pruned, false);
  assert.equal('proj/file_10.pdf' in pruned, false);
  // Newest entries (11 through 60) must be present
  assert.equal('proj/file_11.pdf' in pruned, true);
  assert.equal('proj/file_60.pdf' in pruned, true);
});

test('filterLinkUrl allows only http, https, and mailto', () => {
  assert.equal(PdfUtil.filterLinkUrl('https://example.com'), 'https://example.com');
  assert.equal(PdfUtil.filterLinkUrl('http://example.org/path?q=1'), 'http://example.org/path?q=1');
  assert.equal(PdfUtil.filterLinkUrl('mailto:test@example.com'), 'mailto:test@example.com');

  assert.equal(PdfUtil.filterLinkUrl('javascript:alert(1)'), null);
  assert.equal(PdfUtil.filterLinkUrl('data:text/html,evil'), null);
  assert.equal(PdfUtil.filterLinkUrl('file:///etc/passwd'), null);
  assert.equal(PdfUtil.filterLinkUrl('blob:http://example.com/123'), null);
  assert.equal(PdfUtil.filterLinkUrl(''), null);
  assert.equal(PdfUtil.filterLinkUrl(null), null);
});

test('flattenOutline flattens nested tree with levels', () => {
  const outline = [
    {
      title: 'Chapter 1',
      dest: ['dest1'],
      items: [
        { title: 'Section 1.1', dest: ['dest1_1'], items: [] },
        { title: 'Section 1.2', dest: ['dest1_2'], items: [
          { title: 'Subsection 1.2.1', dest: ['dest1_2_1'], items: [] }
        ] },
      ],
    },
    {
      title: 'Chapter 2',
      dest: ['dest2'],
      items: [],
    },
  ];

  const flat = PdfUtil.flattenOutline(outline);
  assert.equal(flat.length, 5);
  assert.equal(flat[0].title, 'Chapter 1');
  assert.equal(flat[0].level, 0);
  assert.equal(flat[1].title, 'Section 1.1');
  assert.equal(flat[1].level, 1);
  assert.equal(flat[2].title, 'Section 1.2');
  assert.equal(flat[2].level, 1);
  assert.equal(flat[3].title, 'Subsection 1.2.1');
  assert.equal(flat[3].level, 2);
  assert.equal(flat[4].title, 'Chapter 2');
  assert.equal(flat[4].level, 0);

  assert.deepEqual(PdfUtil.flattenOutline(null), []);
});

test('findMatchesInText finds case-insensitive matches', () => {
  const text = 'The quick brown Fox jumps over the lazy fox';
  const matches = PdfUtil.findMatchesInText(text, 'fox');
  assert.equal(matches.length, 2);
  assert.equal(matches[0].start, 16);
  assert.equal(matches[0].end, 19);
  assert.equal(matches[1].start, 40);
  assert.equal(matches[1].end, 43);

  assert.deepEqual(PdfUtil.findMatchesInText('', 'test'), []);
  assert.deepEqual(PdfUtil.findMatchesInText('test', ''), []);
});

test('findMatchesInText is non-overlapping and Unicode-safe (NFKC + İ)', () => {
  // Non-overlapping
  const nonOverlap = PdfUtil.findMatchesInText('aaaa', 'aa');
  assert.equal(nonOverlap.length, 2);
  assert.deepEqual(nonOverlap[0], { start: 0, end: 2 });
  assert.deepEqual(nonOverlap[1], { start: 2, end: 4 });

  // Ligature ﬁ (U+FB01) -> fi
  const ligText = 'The ﬁle and ﬁlm';
  const ligHits = PdfUtil.findMatchesInText(ligText, 'file');
  assert.equal(ligHits.length, 1);
  assert.equal(ligText.slice(ligHits[0].start, ligHits[0].end), 'ﬁle');

  // Turkish capital I with dot İ (U+0130) expands on toLowerCase()
  const turkText = 'Visit İstanbul today';
  const turkHits = PdfUtil.findMatchesInText(turkText, 'İSTANBUL');
  assert.equal(turkHits.length, 1);
  assert.equal(turkText.slice(turkHits[0].start, turkHits[0].end), 'İstanbul');

  // Accented text
  const accText = 'Café résumé';
  const accHits = PdfUtil.findMatchesInText(accText, 'café');
  assert.equal(accHits.length, 1);
  assert.equal(accText.slice(accHits[0].start, accHits[0].end), 'Café');
});

test('findMatchesInPage matches across text items and spaces', () => {
  const items = [
    { str: 'Hello' },
    { str: 'World!' },
  ];
  // full text is 'Hello World!'
  const matches = PdfUtil.findMatchesInPage(items, 'lo wo');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].startItem, 0);
  assert.equal(matches[0].startChar, 3); // 'l' in 'Hello'
  assert.equal(matches[0].endItem, 1);
  assert.equal(matches[0].endChar, 2); // after 'o' in 'World'
});

test('searchDocument caps matches at 2000', () => {
  // Page with 10 matches per page
  const items = [{ str: 'test test test test test test test test test test' }];
  const map = {};
  for (let p = 1; p <= 250; p++) {
    map[p] = items;
  }
  // 250 * 10 = 2500 matches
  const result = PdfUtil.searchDocument(map, 'test', 2000);
  assert.equal(result.total, 2000);
  assert.equal(result.capped, true);
  assert.equal(result.matches.length, 2000);
});

test('zoomAnchor accounts for page offsets and ratio', () => {
  const res = PdfUtil.zoomAnchor({
    pageTop: 1000,
    pageLeft: 0,
    pointInPageX: 100,
    pointInPageY: 200,
    ratio: 2,
    anchorX: 150,
    anchorY: 300,
  });
  assert.equal(res.scrollLeft, 50);
  assert.equal(res.scrollTop, 1100);

  const clamped = PdfUtil.zoomAnchor({
    pageTop: 10,
    pageLeft: 0,
    pointInPageX: 10,
    pointInPageY: 10,
    ratio: 0.5,
    anchorX: 200,
    anchorY: 200,
  });
  assert.equal(clamped.scrollLeft, 0);
  assert.equal(clamped.scrollTop, 0);
});

test('pageAtOffset finds page via binary search', () => {
  const offsets = [12, 824, 1636, 2448, 3260];
  assert.equal(PdfUtil.pageAtOffset(offsets, 0), 1);
  assert.equal(PdfUtil.pageAtOffset(offsets, 12), 1);
  assert.equal(PdfUtil.pageAtOffset(offsets, 500), 1);
  assert.equal(PdfUtil.pageAtOffset(offsets, 824), 2);
  assert.equal(PdfUtil.pageAtOffset(offsets, 2000), 3);
  assert.equal(PdfUtil.pageAtOffset(offsets, 5000), 5);
  assert.equal(PdfUtil.pageAtOffset([], 100), 1);
});
