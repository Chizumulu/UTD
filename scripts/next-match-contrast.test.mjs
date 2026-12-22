import postcss from 'postcss';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app = readFileSync('app.js', 'utf8');
const css = readFileSync('style.css', 'utf8');
const data = readFileSync('data.js', 'utf8');
const start = app.indexOf('  function nmsKitContrast(hex) {');
const end = app.indexOf('  function renderNextMatchStripInner() {', start);
assert.ok(start >= 0 && end > start);
const contrast = vm.runInNewContext(app.slice(start, end) + '\nnmsKitContrast');
const palette = data.match(/const TEAM_COLORS = \{[\s\S]*?\n\};/)[0] + data.match(/const MY_TEAM_KIT = \{[^\n]*\};/)[0];
const colors = Array.from(palette.matchAll(/#[0-9a-f]{6}/gi), m => m[0]);
function luminance(hex) {
  const c = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
function ratio(a, b) {
  const l = [luminance(a), luminance(b)].sort((x,y) => y-x);
  return (l[0] + .05) / (l[1] + .05);
}
test('all team main, alternate and home/away colours meet AA', () => {
  assert.ok(colors.length >= 30);
  for (const hex of colors) {
    const c = contrast(hex);
    assert.ok(ratio(c.background, c.foreground) >= 4.5, hex);
  }
});
test('Chilumba uses white, white fallback uses dark, invalid input is rejected', () => {
  const c = contrast('#1D9B5A');
  assert.equal(c.foreground, '#FFFFFF');
  assert.ok(c.corrected);
  assert.equal(contrast('#FFFFFF').foreground, '#111827');
  assert.equal(contrast('#03398F').background, '#03398F');
  assert.equal(contrast(null), null);
  assert.equal(contrast('invalid'), null);
});
test('contrast covers future colours throughout RGB space', () => {
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    const hex = '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
    const c = contrast(hex);
    assert.ok(ratio(c.background, c.foreground) >= 4.5, hex);
  }
});
test('both team panels and live labels share computed CSS contrast', () => {
  assert.ok(app.includes('--nmh-kit-fg:'));
  assert.ok(app.includes('kitAttr(kit && kit.mine)'));
  assert.ok(app.includes('kitAttr(kit && kit.opp)'));
  const offset = css.indexOf('/* Next-match automatic contrast:');
  assert.ok(offset >= 0);
  const rules = [];
  postcss.parse(css.slice(offset)).walkRules(rule => {
    if (!rule.selector.includes('.nmh-kit')) return;
    for (let parent = rule.parent; parent; parent = parent.parent) {
      assert.notEqual(parent.name, 'media', rule.selector);
    }
    rules.push(rule.toString());
  });
  const block = rules.join('\n');
  assert.ok(block.includes('background: var(--tc)'));
  assert.ok(block.includes('color: var(--nmh-kit-fg)'));
  assert.ok(block.includes('.nmh-live-goal b'));
  assert.ok(block.includes('.nms-opp-rank > span'));
});
