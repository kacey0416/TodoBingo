import assert from 'node:assert/strict';
import test from 'node:test';
import { backgroundItems, defaultStyle, inkItems, isUnlocked, layoutItems, lockedChoice, longestRun, lookOf, noProgress, resolveStyle, stampItems, unlockedStamps } from './catalog';
import { defaultBoardColors } from './board-poster';
import { stamps } from './model';

test('the catalog starts everyone with one free choice of each kind', () => {
  assert.deepEqual(unlockedStamps(noProgress), ['round']);
  assert.deepEqual(lookOf(defaultStyle), { layout: 'classic', colors: defaultBoardColors });
  for (const items of [inkItems, backgroundItems, layoutItems]) {
    assert.equal(items[0].requirement.type, 'free');
    assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
  }
  assert.deepEqual([...stampItems.map(({ id }) => id)].sort(), [...stamps].sort(), 'every stamp has a catalog entry');
});

test('one line opens the smiley and a three-day run opens the flower', () => {
  assert.deepEqual(unlockedStamps({ lines: 1, bestStreak: 1, premium: false }), ['round', 'smile']);
  assert.deepEqual(unlockedStamps({ lines: 3, bestStreak: 3, premium: false }), ['round', 'smile', 'flower']);
  assert.deepEqual(unlockedStamps({ ...noProgress, premium: true }), ['round', 'star']);
  assert.equal(isUnlocked({ type: 'lines', count: 3 }, { lines: 2, bestStreak: 9, premium: true }), false);
});

test('longest run counts consecutive days, across months', () => {
  assert.equal(longestRun([]), 0);
  assert.equal(longestRun(['2026-12-01']), 1);
  assert.equal(longestRun(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-03', '2026-12-04']), 3);
});

test('locked or unknown saved choices fall back to the default', () => {
  assert.deepEqual(resolveStyle(null, noProgress), defaultStyle);
  assert.deepEqual(resolveStyle({ ink: 'gold', background: 'nope', layout: 'classic' }, noProgress), defaultStyle);
  assert.deepEqual(resolveStyle({ ink: 'gold' }, { ...noProgress, premium: true }), { ...defaultStyle, ink: 'gold' });
  assert.equal(lockedChoice({ ink: 'indigo' }, noProgress), 'ink');
  assert.equal(lockedChoice({ ink: 'indigo' }, { ...noProgress, lines: 3 }), null);
});
