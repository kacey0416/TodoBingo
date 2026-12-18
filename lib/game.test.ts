import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { datePlus } from './calendar';
import { defaultBoardColors, stampImpression, stampMasks, stampPigments, stampSize } from './board-poster';
import { inkSeedRange, stamps } from './model';
import { database } from './server/db';
import { addCandidate, addCategory, candidateGroups, candidates, check, claimRecap, completeOnboarding, currentSnapshot, deleteCandidate, deleteCategory, draw, game, history, ownedBoard, renameCategory, reviseCandidate, saveClock, saveStyle, saveTheme, setPremium, start } from './server/game';
import { defaultStyle } from './catalog';

const account = (id: string) => ({ id, email: `${id}@example.test` });

test('light ink matches the original print and regular ink is darker and more saturated', () => {
  const { light, regular } = stampPigments(defaultBoardColors.stamp, defaultBoardColors.background);
  assert.equal(light.color, 'rgb(191, 52, 57)');
  assert.ok(Math.abs(light.opacity - .6793) < .001);
  assert.ok(regular.opacity > light.opacity);
  const [red, green, blue] = regular.color.match(/\d+/g)!.map(Number);
  assert.ok(red < 191 && green < 52 && blue < 57);
  assert.ok(red - green > 191 - 52);
  assert.equal(stampPigments('#000000', '#263882').regular.color, 'rgb(0, 0, 0)');
});

test('all four stamps use the same texture for both tones and print light 25% of the time', () => {
  assert.equal(new Set(Object.values(stampMasks)).size, 4);
  assert.deepEqual(stampImpression(2, {}, 3), stampImpression(2, { stamp: 'round' }, 3));
  for (const stamp of stamps) {
    let light = 0;
    for (let inkSeed = inkSeedRange.min; inkSeed < inkSeedRange.min + 10000; inkSeed++) {
      const imprint = stampImpression(1, { stamp, inkSeed }, 4);
      assert.equal(imprint.mask, stampMasks[stamp]);
      assert.ok(imprint.strength > 0 && imprint.strength <= 1);
      if (imprint.tone === 'light') light++;
    }
    assert.equal(light, 2500);
  }
});

test('new marks vary off-centre in all directions while saved marks stay put', () => {
  const old = stampImpression(2, { stamp: 'smile', inkSeed: 1324 }, 3);
  assert.deepEqual([old.x, old.y, old.angle], [-.008, -.018, 1]);
  for (const stamp of stamps) {
    const directions = new Set<string>();
    const tilts = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const inkSeed = inkSeedRange.min + i * 1_001_001;
      const mark = stampImpression(0, { stamp, inkSeed }, 4);
      const distance = Math.hypot(mark.x, mark.y) * stampSize;
      assert.ok(distance >= .035 - 1e-9 && distance <= .08 + 1e-9);
      assert.ok(Math.abs(mark.angle) >= 2 && Math.abs(mark.angle) <= 16);
      directions.add(`${mark.x > 0},${mark.y > 0}`);
      tilts.add(mark.angle);
      assert.deepEqual(stampImpression(0, { stamp, inkSeed }, 4), mark);
      for (const size of [3, 4, 5] as const) {
        const corner = stampImpression(size - 1, { stamp, inkSeed }, size);
        assert.ok(corner.y > 0, 'leave the date clear');
        if (size === 3) assert.ok(corner.x * stampSize <= .035);
      }
    }
    assert.equal(directions.size, 4);
    assert.ok(tilts.size > 100 && Math.min(...tilts) < 0 && Math.max(...tilts) > 0);
  }
});

test('embedded Postgres applies the full game lifecycle with private boards', async () => {
  process.env.BINGO_DATA_DIR = await mkdtemp(join(tmpdir(), 'daily-bingo-test-'));
  delete process.env.DATABASE_URL;
  const user = account('one');
  const other = account('two');
  assert.equal((await game(user,currentSnapshot)).stage, 'setup');
  await game(user, (context) => saveClock(context, { zone: 'UTC', cutoff: '00:00' }, false));
  const seeded = await game(user, candidateGroups);
  assert.deepEqual(seeded.map(({ name }) => name), ['건강', '생활', '공부', '취미']);
  assert.equal(seeded.flatMap(({ items }) => items).length, 18);
  assert.equal((await game(user, candidateGroups)).length, 4, 'defaults are seeded only once');
  for (const category of seeded.slice(1)) await game(user, (context) => deleteCategory(context, category.id));
  assert.equal((await game(user, candidates)).length, 5, 'deleting a category removes its candidates');
  await assert.rejects(game(user, completeOnboarding), /9개/);
  await game(user, (context) => addCategory(context, '운동'));
  await assert.rejects(game(user, (context) => addCategory(context, '운동')), /같은 이름/);
  const sport = (await game(user, candidateGroups)).find(({ name }) => name === '운동')!;
  await game(user, (context) => renameCategory(context, sport.id, '운동하기'));
  for (let i = 0; i < 4; i++) await game(user, (context) => addCandidate(context, `운동 ${i}`, sport.id));
  const health = (await game(user, candidateGroups))[0];
  await game(user, (context) => reviseCandidate(context, health.items[0].id, '물 2L 마시기', sport.id));
  const moved = await game(user, candidateGroups);
  assert.equal(moved[1].name, '운동하기');
  assert.ok(moved[1].items.some(({ title }) => title === '물 2L 마시기'));
  await assert.rejects(game(other, (context) => addCandidate(context, '남의 카테고리', sport.id)), /찾을 수 없어요/);
  await game(user, completeOnboarding);
  const today = (await game(user, currentSnapshot)).today!.date;
  await assert.rejects(game(user, (context) => draw(context, { date: today, size: 4, expectedDraws: 0, requestId: randomUUID() })), /7개/);
  const first = { date: today, size: 3 as const, expectedDraws: 0, requestId: randomUUID() };
  await Promise.all([game(user, (context) => draw(context, first)), game(user, (context) => draw(context, first))]);
  const preview = (await game(user, currentSnapshot)).board!;
  assert.equal(preview.status, 'preview');
  assert.equal(preview.draws, 1);
  await assert.rejects(game(user, (context) => check(context, today, 0, true)));
  await assert.rejects(game(other, (context) => ownedBoard(context, today)), /찾을 수 없어요/);
  await game(user, (context) => start(context, today));
  await assert.rejects(game(user, (context) => draw(context, { ...first, expectedDraws: 1, requestId: randomUUID() })), /상태/);
  const item = (await game(user, candidates)).find(({ title }) => title === preview.cells[0].title)!;
  await game(user, (context) => deleteCandidate(context, item.id));
  await game(user, (context) => check(context, today, 0, true));
  const firstMark = (await game(user, currentSnapshot)).board!.cells[0];
  const { inkSeed, ...cell } = firstMark;
  assert.deepEqual(cell, { title: item.title, checked: true, stamp: 'round' });
  assert.ok(inkSeed !== undefined && Number.isInteger(inkSeed) && inkSeed >= inkSeedRange.min && inkSeed < inkSeedRange.maxExclusive);
  await game(user, (context) => check(context, today, 0, true));
  assert.deepEqual((await game(user, currentSnapshot)).board!.cells[0], firstMark, 'a retried check keeps the original ink');
  await assert.rejects(game(user, (context) => check(context, today, 2, true, 'star')), /열리지 않은 도장/);
  await game(user, (context) => setPremium(context, true));
  await game(user, (context) => check(context, today, 1, true, 'round'));
  await game(user, (context) => check(context, today, 2, true, 'star'));
  await game(user, (context) => check(context, today, 0, true, 'star'));
  const stamped = (await game(user, currentSnapshot)).board!.cells;
  assert.deepEqual(stamped.slice(0, 3).map(mark => mark.stamp), ['star', 'round', 'star']);
  assert.deepEqual((await game(user, (context) => ownedBoard(context, today))).cells, stamped);
  await game(user, (context) => check(context, today, 1, false));
  assert.deepEqual((await game(user, currentSnapshot)).board!.cells[1], { title: preview.cells[1].title, checked: false });
  await game(user, (context) => saveTheme(context, 'dark'));
  assert.equal((await game(user, currentSnapshot)).theme, 'dark');
  await assert.rejects(game(other, (context) => saveStyle(context, { ink: 'gold' })), /열리지 않은/);
  await game(user, (context) => saveStyle(context, { ink: 'gold', background: 'sky' }));
  assert.deepEqual((await game(user, currentSnapshot)).style, { layout: 'classic', background: 'sky', ink: 'gold' });
  assert.deepEqual((await game(other, currentSnapshot)).style, defaultStyle);
  await game(user, (context) => setPremium(context, false));
  assert.deepEqual((await game(user, currentSnapshot)).style, defaultStyle, 'premium picks fall back once premium ends');
  // Retried erases still work after premium ends, even for a premium stamp.
  await game(user, (context) => check(context, today, 2, false, 'star'));

  await game(other, (context) => saveClock(context, { zone: 'UTC', cutoff: '00:00' }, false));

  await game(other, completeOnboarding);
  await game(other, (context) => draw(context, first));
  const reDraw = { date: today, size: 4 as const, expectedDraws: 1, requestId: randomUUID() };
  await game(other, (context) => draw(context, reDraw));
  const rerolled = (await game(other, currentSnapshot)).board!;
  assert.equal(rerolled.status, 'active');
  assert.equal(rerolled.size, 4);
  assert.equal(rerolled.draws, 2);
  assert.equal(new Set(rerolled.cells.map(({ title }) => title)).size, 16);

  const db = await database();
  const yesterday = datePlus(today, -1);
  const checked = new Set([0, 1, 2, 3, 6]);
  const cells = Array.from({ length: 9 }, (_, i) => ({ title: `루틴 ${i}`, checked: checked.has(i), ...(i === 1 && { stamp: 'star', inkSeed: 315 }) }));
  await db.query(`insert into bingo.days (user_id,date,size,draws,status,cells,closes_at) values ($1,$2,3,1,'active',$3,clock_timestamp() - interval '1 second')`, [user.id, yesterday, JSON.stringify(cells)]);
  const settled = await game(user, currentSnapshot);
  assert.equal(settled.points, 2);
  assert.equal(settled.streak, 1);
  assert.equal((await game(user, currentSnapshot)).points, 2);
  assert.equal((await game(user, history)).length, 7);
  const lastBoard = (await game(user, history))[0].board;
  assert.equal(lastBoard?.status, 'closed');
  assert.deepEqual(lastBoard?.cells, cells);
  assert.equal((await game(user, claimRecap))?.points, 2);
  assert.equal(await game(user, claimRecap), null);
  await assert.rejects(game(user, (context) => check(context, yesterday, 0, false)), /날짜/);
});

test('finished boards open stamps, inks and boards the day after they close', async () => {
  const user = account('collector');
  await game(user, (context) => saveClock(context, { zone: 'UTC', cutoff: '00:00' }, false));
  const today = (await game(user, currentSnapshot)).today!.date;
  assert.deepEqual((await game(user, currentSnapshot)).progress, { lines: 0, bestStreak: 0, premium: false });
  const finish = (offset: number, points: number) => game(user, ({ tx }) => tx.query(
    `insert into bingo.days (user_id,date,size,draws,status,cells,closes_at,points) values ($1,$2,3,1,'closed','[]',clock_timestamp(),$3)`,
    [user.id, datePlus(today, offset), points]));
  await finish(-6, 1);
  await finish(-5, 1);
  await finish(-4, 1);
  await finish(-3, 0);
  await finish(-2, 2);
  const { progress, streak } = await game(user, currentSnapshot);
  assert.deepEqual(progress, { lines: 5, bestStreak: 3, premium: false });
  assert.equal(streak, 0, 'yesterday had no board, so the current streak is over');
  await game(user, (context) => saveStyle(context, { ink: 'indigo', background: 'wine' }));
  await assert.rejects(game(user, (context) => saveStyle(context, { ink: 'pine' })), /열리지 않은/);
  assert.deepEqual((await game(user, currentSnapshot)).style, { layout: 'classic', background: 'wine', ink: 'indigo' });
});
