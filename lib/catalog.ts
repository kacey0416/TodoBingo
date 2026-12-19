import { datePlus } from './calendar';
import type { BoardColors, Stamp } from './model';

/**
 * Everything a player can collect, and what opens it. Add a new stamp, ink, board colour or
 * board layout by adding one entry here; the server checks these same rules before saving.
 */
export type Requirement =
  | { type: 'free' }
  | { type: 'lines'; count: number } // bingo lines summed over finished boards
  | { type: 'streak'; days: number } // best run of consecutive days with at least one line
  | { type: 'premium' };
export type Progress = { lines: number; bestStreak: number; premium: boolean };
type Entry<Id extends string> = { id: Id; name: string; requirement: Requirement };

const free: Requirement = { type: 'free' };
const lines = (count: number): Requirement => ({ type: 'lines', count });
const streak = (days: number): Requirement => ({ type: 'streak', days });
const premium: Requirement = { type: 'premium' };

export const stampItems = [
  { id: 'round', name: '동그라미', photo: '/stamps/cobalt-maple.png', requirement: free },
  { id: 'smile', name: '스마일리', photo: '/stamps/black-brass-wide.png', requirement: lines(1) },
  { id: 'flower', name: '꽃', photo: '/stamps/beech-round.png', requirement: streak(3) },
  { id: 'star', name: '뾰족별', photo: '/stamps/burgundy-square.png', requirement: premium },
] as const satisfies readonly (Entry<Stamp> & { photo: string })[];

export const inkItems = [
  { id: 'vermilion', name: '다홍', color: '#bf3439', requirement: free },
  { id: 'indigo', name: '남색', color: '#2b4596', requirement: lines(3) },
  { id: 'pine', name: '초록', color: '#2e7a4f', requirement: streak(5) },
  { id: 'sumi', name: '먹색', color: '#2a2a2e', requirement: lines(10) },
  { id: 'violet', name: '보라', color: '#6a3fa5', requirement: streak(7) },
  { id: 'gold', name: '금색', color: '#b08326', requirement: premium },
  { id: 'rose', name: '분홍', color: '#d2457a', requirement: premium },
] as const satisfies readonly (Entry<string> & { color: string })[];

export const backgroundItems = [
  { id: 'navy', name: '남색', color: '#263882', requirement: free },
  { id: 'forest', name: '숲', color: '#2f5d46', requirement: lines(5) },
  { id: 'wine', name: '와인', color: '#7a2533', requirement: streak(3) },
  { id: 'charcoal', name: '차콜', color: '#24262b', requirement: lines(15) },
  { id: 'sky', name: '하늘', color: '#3f7fb8', requirement: premium },
  { id: 'butter', name: '버터', color: '#e8cf7a', requirement: premium },
] as const satisfies readonly (Entry<string> & { color: string })[];

/** Board layouts. Each id needs a renderer in components/board-view.tsx and lib/board-image.ts. */
export const layoutItems = [
  { id: 'classic', name: '클래식', requirement: free },
] as const satisfies readonly Entry<string>[];

export type InkId = (typeof inkItems)[number]['id'];
export type BackgroundId = (typeof backgroundItems)[number]['id'];
export type LayoutId = (typeof layoutItems)[number]['id'];
export type Style = { layout: LayoutId; background: BackgroundId; ink: InkId };
export type Look = { layout: LayoutId; colors: BoardColors };

export const inkIds = inkItems.map(({ id }) => id) as [InkId, ...InkId[]];
export const backgroundIds = backgroundItems.map(({ id }) => id) as [BackgroundId, ...BackgroundId[]];
export const layoutIds = layoutItems.map(({ id }) => id) as [LayoutId, ...LayoutId[]];
export const defaultStyle: Style = { layout: 'classic', background: 'navy', ink: 'vermilion' };
export const noProgress: Progress = { lines: 0, bestStreak: 0, premium: false };

const choices = { layout: layoutItems, background: backgroundItems, ink: inkItems } as const;

export function isUnlocked(requirement: Requirement, progress: Progress) {
  switch (requirement.type) {
    case 'free': return true;
    case 'lines': return progress.lines >= requirement.count;
    case 'streak': return progress.bestStreak >= requirement.days;
    case 'premium': return progress.premium;
  }
}

/** How far along a requirement is, for progress bars. Premium has no partial progress. */
export function progressToward(requirement: Requirement, progress: Progress) {
  switch (requirement.type) {
    case 'free': return { current: 1, goal: 1 };
    case 'lines': return { current: Math.min(progress.lines, requirement.count), goal: requirement.count };
    case 'streak': return { current: Math.min(progress.bestStreak, requirement.days), goal: requirement.days };
    case 'premium': return { current: progress.premium ? 1 : 0, goal: 1 };
  }
}

export function requirementLabel(requirement: Requirement) {
  switch (requirement.type) {
    case 'free': return '기본';
    case 'lines': return `빙고 ${requirement.count}줄 달성`;
    case 'streak': return `${requirement.days}일 연속 달성`;
    case 'premium': return '프리미엄';
  }
}

export function stampRequirement(stamp: Stamp): Requirement {
  return stampItems.find(({ id }) => id === stamp)?.requirement ?? premium;
}

export function unlockedStamps(progress: Progress): Stamp[] {
  return stampItems.filter(({ requirement }) => isUnlocked(requirement, progress)).map(({ id }) => id);
}

/** Saved choices that no longer exist or are locked again (say, premium ended) fall back to the default. */
export function resolveStyle(saved: Partial<Record<keyof Style, unknown>> | null, progress: Progress): Style {
  const pick = <K extends keyof Style>(key: K): Style[K] => {
    const item = (choices[key] as readonly Entry<string>[]).find(({ id }) => id === saved?.[key]);
    return item && isUnlocked(item.requirement, progress) ? item.id as Style[K] : defaultStyle[key];
  };
  return { layout: pick('layout'), background: pick('background'), ink: pick('ink') };
}

/** Returns the first locked choice in a change, or null when everything in it is unlocked. */
export function lockedChoice(change: Partial<Style>, progress: Progress) {
  for (const key of Object.keys(change) as (keyof Style)[]) {
    const item = (choices[key] as readonly Entry<string>[]).find(({ id }) => id === change[key]);
    if (!item || !isUnlocked(item.requirement, progress)) return key;
  }
  return null;
}

export function lookOf(style: Style): Look {
  return {
    layout: style.layout,
    colors: {
      background: backgroundItems.find(({ id }) => id === style.background)!.color,
      stamp: inkItems.find(({ id }) => id === style.ink)!.color,
    },
  };
}

/** Keys for every unlocked item, used to tell the player when something new opens. */
export function unlockedKeys(progress: Progress) {
  const groups = { stamp: stampItems, ink: inkItems, background: backgroundItems, layout: layoutItems } as const;
  return Object.entries(groups).flatMap(([kind, items]) =>
    (items as readonly Entry<string>[]).filter(({ requirement }) => isUnlocked(requirement, progress)).map(({ id, name }) => ({ key: `${kind}:${id}`, kind, name })));
}

/** Longest run of consecutive dates in an ascending list of ISO dates. */
export function longestRun(dates: readonly string[]) {
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of dates) {
    run = previous && datePlus(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return best;
}
