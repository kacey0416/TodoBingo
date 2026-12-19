import type { Progress, Style } from './catalog';

export const sizes = [3, 4, 5] as const;
export type Size = (typeof sizes)[number];
export type Theme = 'light' | 'dark';
export type BoardColors = { background: string; stamp: string };
export type Stage = 'setup' | 'candidates' | 'ready';
export type ClockSettings = { zone: string; cutoff: string };
export type DayWindow = { date: string; opensAt: number; closesAt: number };
export type Candidate = { id: string; title: string };
export type Category = { id: string; name: string; items: Candidate[] };
export const stamps = ['star', 'smile', 'round', 'flower'] as const;
export type Stamp = (typeof stamps)[number];
// Reserve 0–9999 for saved impressions that use the original placement grid.
export const inkSeedRange = { min: 10_000, maxExclusive: 1_000_010_000 };
export type Cell = { title: string; checked: boolean; stamp?: Stamp; inkSeed?: number };
export type Board = {
  date: string;
  size: Size;
  draws: number;
  status: 'preview' | 'active' | 'closed' | 'abandoned';
  cells: Cell[];
  closesAt: number;
  points: number | null;
};
export type HistoryDay = { date: string; board: Board | null };
export type SessionInfo = { local: boolean; dev?: boolean; user: { email: string } | null; kakaoKey: string | null };
export type Snapshot = {
  stage: Stage;
  theme: Theme;
  style: Style;
  progress: Progress;
  clock: ClockSettings | null;
  pending: ClockSettings | null;
  today: DayWindow | null;
  candidateCount: number;
  board: Board | null;
  points: number;
  streak: number;
  serverNow: number;
};

/** Categories and candidates every new account starts with; users can edit all of it afterwards. */
export const defaultCategories = [
  { name: '건강', items: ['물 마시기', '산책하기', '가볍게 스트레칭하기', '밥 한 끼 챙겨 먹기', '일찍 잠자리에 들기'] },
  { name: '생활', items: ['책상 정리하기', '설거지하기', '창문 열고 환기하기', '내일 할 일 적기', '빨래하기'] },
  { name: '공부', items: ['책 10쪽 읽기', '영어 단어 외우기', '강의 하나 듣기', '오늘 배운 것 정리하기'] },
  { name: '취미', items: ['좋아하는 음악 듣기', '한 줄 일기 쓰기', '사진 한 장 찍기', '잠깐 쉬어 가기'] },
] as const;

export function linesFor(size: Size, cells: Cell[]): number[][] {
  const lines: number[][] = [];
  for (let position = 0; position < size; position++) {
    lines.push(Array.from({ length: size }, (_, index) => position * size + index));
    lines.push(Array.from({ length: size }, (_, index) => index * size + position));
  }
  lines.push(Array.from({ length: size }, (_, index) => index * (size + 1)));
  lines.push(Array.from({ length: size }, (_, index) => (index + 1) * (size - 1)));
  return lines.filter((line) => line.every((index) => cells[index]?.checked));
}
