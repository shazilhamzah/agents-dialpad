const test = require('node:test');
const assert = require('node:assert/strict');
const { zoomAroundPoint, clampPan } = require('../../agents_dialpad/static/gestures.js');

test('zoomAroundPoint scales correctly around a specified point', () => {
  const current = { scale: 1, x: 0, y: 0 };
  const point = { x: 100, y: 100 };
  const next = zoomAroundPoint(current, 2, point, 0.5, 5);

  assert.equal(next.scale, 2);
  assert.equal(next.x, -100);
  assert.equal(next.y, -100);

  // Zooming back to 1 around the same point restores x:0, y:0
  const back = zoomAroundPoint(next, 0.5, point, 0.5, 5);
  assert.equal(back.scale, 1);
  assert.equal(back.x, 0);
  assert.equal(back.y, 0);
});

test('zoomAroundPoint clamps scale between minScale and maxScale', () => {
  const current = { scale: 1, x: 0, y: 0 };
  const point = { x: 50, y: 50 };

  // Exceeding maxScale clamps to 5
  const clampedMax = zoomAroundPoint(current, 10, point, 0.5, 5);
  assert.equal(clampedMax.scale, 5);

  // Exceeding minScale clamps to 0.5
  const clampedMin = zoomAroundPoint(current, 0.1, point, 0.5, 5);
  assert.equal(clampedMin.scale, 0.5);
});

test('clampPan centers content when smaller than container', () => {
  const container = { width: 400, height: 600 };
  const content = { width: 200, height: 300 };

  // Scale 1: content (200x300) is smaller than container (400x600)
  const result = clampPan({ x: -50, y: 100, scale: 1 }, container, content);
  assert.equal(result.x, 100); // (400 - 200) / 2
  assert.equal(result.y, 150); // (600 - 300) / 2
  assert.equal(result.scale, 1);
});

test('clampPan clamps pan within container bounds when zoomed in', () => {
  const container = { width: 400, height: 600 };
  const content = { width: 400, height: 600 };

  // Scale 2: content is 800x1200. Allowed x in [-400, 0], y in [-600, 0]
  const clampedPositive = clampPan({ x: 50, y: 100, scale: 2 }, container, content);
  assert.equal(clampedPositive.x, 0);
  assert.equal(clampedPositive.y, 0);

  const clampedNegative = clampPan({ x: -500, y: -700, scale: 2 }, container, content);
  assert.equal(clampedNegative.x, -400);
  assert.equal(clampedNegative.y, -600);

  const inside = clampPan({ x: -200, y: -300, scale: 2 }, container, content);
  assert.equal(inside.x, -200);
  assert.equal(inside.y, -300);
});
