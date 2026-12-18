import { randomInt, randomUUID } from 'node:crypto';
import { advanceWindow, datePlus, nextWindow, windowAt } from '../calendar';
import { isUnlocked, lockedChoice, longestRun, resolveStyle, stampRequirement, type Progress, type Style } from '../catalog';
import { defaultCategories, inkSeedRange, type Board, type Candidate, type Category, type ClockSettings, type DayWindow, type HistoryDay, type Size, type Snapshot, type Stage, type Stamp, type Theme } from '../model';
import { database, type Queryable } from './db';
import type { Identity } from './auth';
import { RequestError } from './errors';

type Account = { id: string; stage: Stage; theme: Theme; style: Partial<Style> | null; premium_until: Date | string | null; clock: ClockSettings | null; pending: ClockSettings | null; day_window: DayWindow | null };
type Game = { tx: Queryable; account: Account; now: number };
const boardColumns = 'date::text, size, draws, status, cells, extract(epoch from closes_at)::float8 * 1000 as "closesAt", points';

export async function game<T>(user: Identity, work: (game: Game) => Promise<T>) {
  const db = await database();
  return db.transaction(async (tx) => {
    await tx.query('insert into bingo.accounts (id,email) values ($1,$2) on conflict (id) do nothing', [user.id, user.email]);
    const { rows: [account] } = await tx.query<Account>('select * from bingo.accounts where id = $1 for update', [user.id]);
    await tx.query('select bingo.settle_due($1)', [user.id]);
    const { rows: [{ now }] } = await tx.query<{ now: number }>('select extract(epoch from clock_timestamp())::float8 * 1000 as now');
    if (account.clock && account.day_window && now >= account.day_window.closesAt) {
      account.clock = account.pending ?? account.clock;
      account.pending = null;
      account.day_window = advanceWindow(now, account.day_window, account.clock);
      await tx.query('update bingo.accounts set clock = $2, pending = null, day_window = $3 where id = $1', [user.id, account.clock, account.day_window]);
    }
    return work({ tx, account, now });
  });
}

async function getBoard({ tx, account }: Game, date: string): Promise<Board | null> {
  const { rows } = await tx.query<Board>(`select ${boardColumns} from bingo.days where user_id = $1 and date = $2 and status <> 'abandoned'`, [account.id, date]);
  return rows[0] ?? null;
}

/** Lifetime totals that unlock stamps, inks and boards. Only finished (closed) boards count. */
async function record({ tx, account, now }: Game) {
  const { rows: [row] } = await tx.query<{ lines: number; dates: string[] }>(
    `select coalesce(sum(points), 0)::integer as lines,
            coalesce(array_agg(date::text order by date) filter (where points > 0), '{}') as dates
     from bingo.days where user_id = $1 and status = 'closed'`, [account.id],
  );
  const premium = account.premium_until !== null && new Date(account.premium_until).getTime() > now;
  return { lines: row.lines, successDays: row.dates, progress: { lines: row.lines, bestStreak: longestRun(row.dates), premium } satisfies Progress };
}

export async function currentSnapshot(context: Game): Promise<Snapshot> {
  const { tx, account, now } = context;
  const today = account.day_window;
  const [{ rows: [{ count }] }, { lines, successDays, progress }, board] = await Promise.all([
    tx.query<{ count: number }>('select count(*)::integer as count from bingo.candidates where user_id = $1', [account.id]),
    record(context),
    today ? getBoard(context, today.date) : Promise.resolve(null),
  ]);
  // The current streak counts back from yesterday through consecutive successful days.
  let previous = today && datePlus(today.date, -1);
  let streak = 0;
  for (const date of [...successDays].reverse()) {
    if (date !== previous) break;
    streak++;
    previous = datePlus(date, -1);
  }
  return {
    stage: account.stage, theme: account.theme, style: resolveStyle(account.style, progress), progress,
    clock: account.clock, pending: account.pending, today, candidateCount: count, points: lines, streak, board, serverNow: now,
  };
}

export async function candidates({ tx, account }: Game) {
  const { rows } = await tx.query<Candidate>('select id,title from bingo.candidates where user_id = $1 order by created_at, id', [account.id]);
  return rows;
}

/** Gives new accounts the default categories, and files any legacy uncategorized candidates under 기타. */
async function ensureCategories({ tx, account }: Game) {
  const { rows: [{ categories, candidates }] } = await tx.query<{ categories: number; candidates: number }>(
    'select (select count(*)::integer from bingo.categories where user_id = $1) as categories, (select count(*)::integer from bingo.candidates where user_id = $1) as candidates', [account.id],
  );
  if (categories === 0 && candidates === 0) {
    for (const [position, { name, items }] of defaultCategories.entries()) {
      const id = randomUUID();
      await tx.query('insert into bingo.categories (user_id,id,name,position) values ($1,$2,$3,$4)', [account.id, id, name, position]);
      for (const title of items) await tx.query('insert into bingo.candidates (user_id,id,title,category_id) values ($1,$2,$3,$4) on conflict do nothing', [account.id, randomUUID(), title, id]);
    }
    return;
  }
  const { rows: orphans } = await tx.query('select 1 from bingo.candidates where user_id = $1 and category_id is null limit 1', [account.id]);
  if (!orphans.length) return;
  const { rows: [{ id }] } = await tx.query<{ id: string }>(
    `insert into bingo.categories (user_id,id,name,position) values ($1,$2,'기타',(select coalesce(max(position) + 1, 0) from bingo.categories where user_id = $1))
     on conflict (user_id,name) do update set name = excluded.name returning id`, [account.id, randomUUID()],
  );
  await tx.query('update bingo.candidates set category_id = $2 where user_id = $1 and category_id is null', [account.id, id]);
}

export async function candidateGroups(context: Game): Promise<Category[]> {
  await ensureCategories(context);
  const { tx, account } = context;
  const [{ rows: categories }, { rows: items }] = await Promise.all([
    tx.query<{ id: string; name: string }>('select id,name from bingo.categories where user_id = $1 order by position, created_at, id', [account.id]),
    tx.query<Candidate & { category_id: string }>('select id,title,category_id from bingo.candidates where user_id = $1 order by created_at, id', [account.id]),
  ]);
  return categories.map(({ id, name }) => ({ id, name, items: items.filter((item) => item.category_id === id).map(({ id, title }) => ({ id, title })) }));
}

async function ownCategory({ tx, account }: Game, id: string) {
  const { rows } = await tx.query('select 1 from bingo.categories where user_id = $1 and id = $2', [account.id, id]);
  if (!rows.length) throw new RequestError('카테고리를 찾을 수 없어요.', 404);
}

export async function addCandidate(context: Game, title: string, categoryId: string) {
  await ownCategory(context, categoryId);
  const { rows } = await context.tx.query('insert into bingo.candidates (user_id,id,title,category_id) values ($1,$2,$3,$4) on conflict do nothing returning id', [context.account.id, randomUUID(), title, categoryId]);
  if (!rows.length) throw new RequestError('이미 목록에 있는 항목이에요.', 409);
}

export async function reviseCandidate(context: Game, id: string, title: string, categoryId?: string) {
  if (categoryId) await ownCategory(context, categoryId);
  const { rows } = await context.tx.query(
    'update bingo.candidates set title = $3, category_id = coalesce($4, category_id) where user_id = $1 and id = $2 and not exists (select 1 from bingo.candidates where user_id = $1 and title = $3 and id <> $2) returning id',
    [context.account.id, id, title, categoryId ?? null],
  );
  if (!rows.length) throw new RequestError('항목이 없거나 같은 이름의 후보가 있어요.', 409);
}

export async function deleteCandidate({ tx, account }: Game, id: string) {
  await tx.query('delete from bingo.candidates where user_id = $1 and id = $2', [account.id, id]);
}

export async function addCategory({ tx, account }: Game, name: string) {
  const { rows } = await tx.query(
    `insert into bingo.categories (user_id,id,name,position) values ($1,$2,$3,(select coalesce(max(position) + 1, 0) from bingo.categories where user_id = $1))
     on conflict do nothing returning id`, [account.id, randomUUID(), name],
  );
  if (!rows.length) throw new RequestError('같은 이름의 카테고리가 있어요.', 409);
}

export async function renameCategory({ tx, account }: Game, id: string, name: string) {
  const { rows } = await tx.query(
    'update bingo.categories set name = $3 where user_id = $1 and id = $2 and not exists (select 1 from bingo.categories where user_id = $1 and name = $3 and id <> $2) returning id',
    [account.id, id, name],
  );
  if (!rows.length) throw new RequestError('카테고리가 없거나 같은 이름이 있어요.', 409);
}

export async function deleteCategory({ tx, account }: Game, id: string) {
  await tx.query('delete from bingo.categories where user_id = $1 and id = $2', [account.id, id]);
}

export async function saveClock({ tx, account, now }: Game, clock: ClockSettings, confirmed: boolean) {
  if (account.stage !== 'ready') {
    await tx.query('update bingo.accounts set clock = $2, day_window = $3, stage = $4 where id = $1', [account.id, clock, windowAt(now, clock), 'candidates']);
    await ensureCategories({ tx, account, now });
    return { warning: null };
  }
  const current = account.day_window!;
  if (account.clock?.zone === clock.zone && account.clock.cutoff === clock.cutoff) {
    await tx.query('update bingo.accounts set pending = null where id = $1', [account.id]);
    return { warning: null };
  }
  const next = nextWindow(current, clock);
  const from = datePlus(current.date, 1);
  if (next.date > from && !confirmed) return { warning: { from, to: datePlus(next.date, -1), next: next.date } };
  await tx.query('update bingo.accounts set pending = $2 where id = $1', [account.id, clock]);
  return { warning: null };
}

export async function completeOnboarding(context: Game) {
  const { tx, account } = context;
  if (account.stage === 'ready') return;
  if (account.stage !== 'candidates') throw new RequestError('먼저 마감 시각을 설정해 주세요.');
  if ((await candidates(context)).length < 9) throw new RequestError('후보를 9개 이상 추가해 주세요.');
  await tx.query("update bingo.accounts set stage = 'ready' where id = $1", [account.id]);
}

export async function saveTheme({ tx, account }: Game, theme: Theme) {
  await tx.query('update bingo.accounts set theme = $2 where id = $1', [account.id, theme]);
}

/** Saves board choices. Every choice in the change must be unlocked right now. */
export async function saveStyle(context: Game, change: Partial<Style>) {
  const { progress } = await record(context);
  if (lockedChoice(change, progress)) throw new RequestError('아직 열리지 않은 항목이에요.', 403);
  const style = { ...resolveStyle(context.account.style, progress), ...change };
  await context.tx.query('update bingo.accounts set style = $2 where id = $1', [context.account.id, style]);
}

/** Development only, until payments exist: turns the premium flag on for 30 days, or off. */
export async function setPremium({ tx, account }: Game, on: boolean) {
  await tx.query("update bingo.accounts set premium_until = case when $2 then clock_timestamp() + interval '30 days' end where id = $1", [account.id, on]);
}

function activeWindow({ account, now }: Game, date: string) {
  const day = account.day_window;
  if (account.stage !== 'ready' || !day || day.date !== date || day.opensAt > now || day.closesAt <= now) {
    throw new RequestError('현재 빙고 날짜를 다시 확인해 주세요.', 409);
  }
  return day;
}

export async function draw(context: Game, input: { date: string; size: Size; expectedDraws: number; requestId: string }) {
  const { tx, account } = context;
  const previousRequest = await tx.query('select id from bingo.draw_requests where user_id = $1 and id = $2', [account.id, input.requestId]);
  if (previousRequest.rows.length) return;
  const day = activeWindow(context, input.date);
  const previous = await getBoard(context, day.date);
  const draws = previous?.draws ?? 0;
  if (draws !== input.expectedDraws || (previous && previous.status !== 'preview') || draws >= 2) {
    throw new RequestError('오늘의 판 상태가 바뀌었어요. 화면을 새로 확인해 주세요.', 409);
  }
  const pool = await candidates(context);
  const count = input.size ** 2;
  if (pool.length < count) throw new RequestError(`후보가 ${count - pool.length}개 더 필요해요.`, 409);
  for (let index = 0; index < count; index++) {
    const target = randomInt(index, pool.length);
    [pool[index], pool[target]] = [pool[target], pool[index]];
  }
  const cells = pool.slice(0, count).map(({ title }) => ({ title, checked: false }));
  const { rows } = await tx.query(
    `insert into bingo.days (user_id,date,size,draws,status,cells,closes_at)
     select $1,$2,$3,$4,$5,$6,$7::timestamptz where $7::timestamptz > clock_timestamp()
     on conflict (user_id,date) do update set size = excluded.size, draws = excluded.draws, status = excluded.status, cells = excluded.cells
     where bingo.days.status = 'preview' and bingo.days.closes_at > clock_timestamp() returning date`,
    [account.id, day.date, input.size, draws + 1, draws === 0 ? 'preview' : 'active', JSON.stringify(cells), new Date(day.closesAt).toISOString()],
  );
  if (!rows.length) throw new RequestError('마감된 판은 다시 뽑을 수 없어요.', 409);
  await tx.query('insert into bingo.draw_requests values ($1,$2,$3)', [account.id, input.requestId, day.date]);
}

/** Development only: forget today's board and draw requests so the draw flow can be tested again. */
export async function resetToday({ tx, account }: Game) {
  if (!account.day_window) return;
  const { date } = account.day_window;
  await tx.query('delete from bingo.days where user_id = $1 and date = $2', [account.id, date]);
  await tx.query('delete from bingo.draw_requests where user_id = $1 and date = $2', [account.id, date]);
}

export async function start(context: Game, date: string) {
  activeWindow(context, date);
  const { rows } = await context.tx.query(
    `update bingo.days set status = 'active' where user_id = $1 and date = $2 and status = 'preview' and closes_at > clock_timestamp() returning date`, [context.account.id, date],
  );
  if (!rows.length) throw new RequestError('시작할 수 있는 미리보기가 없어요.', 409);
}

export async function check(context: Game, date: string, cell: number, value: boolean, stamp: Stamp = 'round') {
  activeWindow(context, date);
  const requirement = stampRequirement(stamp);
  // Erasing never needs the stamp, and free stamps skip the lifetime query.
  if (value && requirement.type !== 'free' && !isUnlocked(requirement, (await record(context)).progress)) {
    throw new RequestError('아직 열리지 않은 도장이에요.', 403);
  }
  const { rows } = await context.tx.query(
    `update bingo.days set cells = jsonb_set(cells, array[$3::text], case
       when not $4::boolean then ((cells -> $3::integer) - 'stamp' - 'inkSeed') || '{"checked": false}'::jsonb
       when (cells -> $3::integer) @> jsonb_build_object('checked', true, 'stamp', $5::text)
         then cells -> $3::integer
       else (cells -> $3::integer) || jsonb_build_object('checked', true, 'stamp', $5::text, 'inkSeed', $6::integer) end)
     where user_id = $1 and date = $2 and status = 'active' and closes_at > clock_timestamp()
       and $3::integer >= 0 and $3::integer < jsonb_array_length(cells) returning date`,
    [context.account.id, date, cell, value, stamp, randomInt(inkSeedRange.min, inkSeedRange.maxExclusive)],
  );
  if (!rows.length) throw new RequestError('이 칸을 수정할 수 없어요.', 409);
}

export async function history(context: Game): Promise<HistoryDay[]> {
  const today = context.account.day_window?.date;
  if (!today) return [];
  const dates = Array.from({ length: 7 }, (_, index) => datePlus(today, -index - 1));
  const { rows } = await context.tx.query<Board>(
    `select ${boardColumns} from bingo.days where user_id = $1 and date >= $2 and date < $3 and status = 'closed'`,
    [context.account.id, dates[6], today],
  );
  return dates.map((date) => ({ date, board: rows.find((board) => board.date === date) ?? null }));
}

export async function ownedBoard(context: Game, date: string) {
  const board = await getBoard(context, date);
  if (!board || board.status === 'preview') throw new RequestError('이 빙고판을 찾을 수 없어요.', 404);
  return board;
}

export async function claimRecap({ tx, account }: Game) {
  const { rows } = await tx.query<Board>(
    `update bingo.days set recap_seen_at = clock_timestamp()
     where user_id = $1 and date = (select max(date) from bingo.days where user_id = $1 and status = 'closed') and recap_seen_at is null
     returning ${boardColumns}`, [account.id],
  );
  return rows[0] ?? null;
}
