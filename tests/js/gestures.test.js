const test = require('node:test');
const assert = require('node:assert/strict');
const { zoomAroundPoint, clampPan, stepSpring, createSpring, pointInSafeTriangle } = require('../../agents_dialpad/static/gestures.js');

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

test('stepSpring reverses smoothly when interrupted mid-flight and createSpring honors reduced motion', () => {
  let st = { value: 0, velocity: 0 };
  for (let i = 0; i < 6; i++) {
    st = stepSpring(st, 100, { dt: 1 / 60 });
  }
  assert.ok(st.value > 0 && st.value < 100);
  assert.ok(st.velocity > 0);

  // Interrupt target back to 0 while keeping current value & velocity
  const turned = stepSpring(st, 0, { dt: 1 / 60 });
  assert.ok(turned.velocity < st.velocity);

  let latest = -1;
  let rested = false;
  const spring = createSpring(10, {
    reducedMotion: true,
    onUpdate: (v) => { latest = v; },
    onRest: () => { rested = true; },
  });
  spring.setTarget(250);
  assert.equal(latest, 250);
  assert.equal(rested, true);
  assert.equal(spring.getState().value, 250);
});

test('createSpring setTarget carries the release velocity into the animation', () => {
  const frames = [];
  const origRaf = global.requestAnimationFrame;
  const origCancel = global.cancelAnimationFrame;
  global.requestAnimationFrame = (cb) => { frames.push(cb); return frames.length; };
  global.cancelAnimationFrame = () => {};
  try {
    const values = [];
    const spring = createSpring(100, { reducedMotion: false, onUpdate: (v) => values.push(v) });
    spring.setTarget(400, 3000);   // a flick downward at 3000 px/s
    assert.equal(spring.getState().velocity, 3000);
    frames.shift()(16);
    // The first frame already moves well past what a spring starting from rest would (≈ +80 px at 1/60 s).
    assert.ok(values[0] > 140, `expected momentum, got ${values[0]}`);

    const still = createSpring(100, { reducedMotion: false });
    still.setTarget(400);
    assert.equal(still.getState().velocity, 0);
  } finally {
    global.requestAnimationFrame = origRaf;
    global.cancelAnimationFrame = origCancel;
  }
});

test('pointInSafeTriangle protects diagonal cursor movement toward open submenu', () => {
  const origin = { x: 180, y: 120 };
  const subRect = { left: 220, right: 420, top: 80, bottom: 260 };

  // Diagonal movement from menu item toward submenu bottom-left corner
  assert.equal(pointInSafeTriangle({ x: 205, y: 180 }, origin, subRect, 8), true);
  // Inside submenu bounds
  assert.equal(pointInSafeTriangle({ x: 250, y: 150 }, origin, subRect, 8), true);
  // Vertical movement straight down inside main menu away from triangle
  assert.equal(pointInSafeTriangle({ x: 170, y: 240 }, origin, subRect, 8), false);
});
