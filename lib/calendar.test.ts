import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceWindow, boundary, nextWindow, windowAt } from './calendar';
import { linesFor, type Cell } from './model';

const seoul = { zone: 'Asia/Seoul', cutoff: '01:00' };

test('a 01:00 cutoff rolls over at the exact instant', () => {
  const cutoff = Date.parse('2026-12-02T16:00:00Z');
  assert.equal(windowAt(cutoff - 1, seoul).date, '2026-12-02');
  assert.equal(windowAt(cutoff, seoul).date, '2026-12-03');
  assert.equal(windowAt(cutoff - 1, seoul).closesAt, cutoff);
});

test('DST gaps use the first valid time and overlaps use the first occurrence', () => {
  assert.equal(boundary('2026-03-08', { zone: 'America/Toronto', cutoff: '02:30' }), Date.parse('2026-03-08T07:00:00Z'));
  assert.equal(boundary('2026-11-01', { zone: 'America/Toronto', cutoff: '01:30' }), Date.parse('2026-11-01T05:30:00Z'));
  assert.equal(windowAt(Date.parse('2026-11-01T06:15:00Z'), { zone: 'America/Toronto', cutoff: '01:30' }).date, '2026-11-01');
});

test('a time zone change cannot open the same bingo date twice', () => {
  const previous = windowAt(Date.parse('2026-12-05T07:00:00Z'), seoul);
  const toronto = { zone: 'America/Toronto', cutoff: '01:00' };
  const next = nextWindow(previous, toronto);
  assert.equal(next.date, '2026-12-06');
  assert.ok(next.opensAt > previous.closesAt);
  assert.equal(advanceWindow(previous.closesAt, previous, toronto).opensAt, next.opensAt);
});

test('changing forward across the date line can skip a bingo date', () => {
  const previous = windowAt(Date.parse('2026-12-05T09:00:00Z'), { zone: 'Pacific/Pago_Pago', cutoff: '00:00' });
  const next = nextWindow(previous, { zone: 'Pacific/Kiritimati', cutoff: '00:00' });
  assert.equal(previous.date, '2026-12-04');
  assert.equal(next.date, '2026-12-06');
});

test('normal sizes count all rows, columns and two diagonals', () => {
  for (const size of [3, 4, 5] as const) {
    const cells: Cell[] = Array.from({ length: size ** 2 }, () => ({ title: '루틴', checked: true }));
    assert.equal(linesFor(size, cells).length, size * 2 + 2);
  }
});
