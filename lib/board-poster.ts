import type { Board, BoardColors, Size } from './model';

export const defaultBoardColors: BoardColors = { background: '#263882', stamp: '#bf3439' };
export const posterGeometry = { inset: .05, header: .365, footer: .062, gap: .012 };
export const posterTitleFont = '"Archivo Black", Arial, sans-serif';
export const posterCellFont = 'Inter, Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
export const paperGrain = '/textures/paper-grain.png';
export const stampMatte = '/textures/ink-impression.png';
export const stampSize = 1.27;
const paper = '#f0ead8';
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function posterDate(date: string) {
  const [year, month, day] = date.split('-');
  return [months[Number(month) - 1], day, year].map((part) => [...part].join(' ')).join('  ');
}

function rgb(hex: string) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

function luminance(channels: number[]) {
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  return .2126 * red + .7152 * green + .0722 * blue;
}

function contrast(first: number[], second: number[]) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

export function posterPalette(colors: BoardColors) {
  const paperRgb = rgb(paper);
  const background = rgb(colors.background);
  const contrastWithPaper = contrast(paperRgb, background);
  return {
    paper,
    heading: contrastWithPaper >= 4.5 ? paper : contrast([0, 0, 0], background) >= contrast([255, 255, 255], background) ? '#000000' : '#ffffff',
    label: contrastWithPaper >= 4.5 ? colors.background : '#21242d',
  };
}

export function stampPigment(chosen: string, labelColor: string) {
  const selected = rgb(chosen);
  // Very pale pigments need a little density to register on cream paper.
  const density = 1 - Math.max(0, luminance(selected) - .6) * .53;
  const pigment = selected.map((channel) => Math.round(channel * density));
  const paperRgb = rgb(paper);
  const label = rgb(labelColor);
  const minimumContrast = Math.min(4.5, contrast(paperRgb, label) * .93);
  const overprint = (surface: number[], opacity: number) =>
    surface.map((channel, index) => channel * (1 - opacity + opacity * pigment[index] / 255));

  // Cap ink coverage before it makes existing text hard to distinguish.
  let readable = 0;
  let unreadable = .94;
  for (let step = 0; step < 8; step++) {
    const opacity = (readable + unreadable) / 2;
    if (contrast(overprint(paperRgb, opacity), overprint(label, opacity)) >= minimumContrast) readable = opacity;
    else unreadable = opacity;
  }
  const color = `rgb(${pigment.join(', ')})`;
  return { color, opacity: readable };
}

export function sameBoardColors(first: BoardColors, second: BoardColors) {
  return first.background === second.background && first.stamp === second.stamp;
}

const sampleRoutines = [
  '산책하기', '물 마시기', '책 읽기', '일기 쓰기', '창문 열기',
  '책상 정리', '음악 듣기', '설거지하기', '차 마시기', '가방 정리',
  '식물 돌보기', '햇빛 쬐기', '사진 한 장', '스트레칭', '내일 계획',
  '빨래 개기', '그림 그리기', '친구에게 안부', '간식 만들기', '일찍 눕기',
  '잠깐 쉬기', '이메일 정리', '옷 정리', '메모 남기기', '깊게 숨쉬기',
];

export function sampleBoard(date: string, size: Size): Board {
  return {
    date, size, draws: 1, status: 'closed', closesAt: 0, points: 0,
    cells: sampleRoutines.slice(0, size ** 2).map((title, index) => ({ title, checked: index === 1 || index === size * 2 })),
  };
}

export function stampImpression(index: number) {
  return {
    x: ((index * 7 + 2) % 9 - 4) * .008,
    y: ((index * 4 + 5) % 7 - 3) * .009,
    angle: index * 47 % 360,
  };
}
