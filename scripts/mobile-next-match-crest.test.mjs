import postcss from 'postcss';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css = readFileSync('style.css', 'utf8');
const app = readFileSync('app.js', 'utf8');
const marker = '/* Mobile next-match crest E:';
const start = css.indexOf(marker);
assert.ok(start >= 0);
// Include later crest overrides without mixing in selectors from unrelated views.
const sheet = postcss.parse(css.slice(start));
sheet.walkRules(rule => {
  if (!/\.(?:nmh-crest|skeleton-crest)\b/.test(rule.selector)) rule.remove();
});
const block = sheet.toString();
const rule = block.match(/#nextMatchStrip \.nmh-top > \.nmh-team > \.nmh-crest\.team-logo\s*\{([^}]+)\}/)[1];
test('mobile E crest has one symmetric silhouette treatment', () => {
  assert.match(block, /@media \(max-width: 720px\)/);
  assert.doesNotMatch(block, /first-child|last-child|nmh-team-mine|opp-logo|data-theme/);
  assert.match(rule, /background: none/);
  assert.match(rule, /border-radius: 0/);
  assert.match(rule, /filter: drop-shadow\(0 0 2px rgba\(255,255,255,\.85\)\) drop-shadow\(0 1px 2px rgba\(0,0,0,\.28\)\)/);
  assert.match(app, /class="team-logo nmh-crest"/);
  assert.match(app, /class="team-logo nmh-crest opp-logo"/);
});
test('both crests and skeletons have equal outer dimensions, padding and aspect preservation', () => {
  assert.match(rule, /box-sizing: border-box/);
  assert.match(rule, /width: calc\(var\(--nmh-crest\) \+ 8px\)/);
  assert.match(rule, /height: calc\(var\(--nmh-crest\) \+ 8px\)/);
  assert.match(rule, /padding: 2px/);
  assert.match(rule, /object-fit: contain/);
  assert.match(block, /\.skeleton-crest\s*\{[^}]*width: calc\(var\(--nmh-crest\) \+ 8px\)/);
  assert.match(block, /color: var\(--nmh-kit-fg, var\(--color-text-dark\)\)/);
});
