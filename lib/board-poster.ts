import { inkSeedRange, type Board, type BoardColors, type Cell, type Size, type Stamp } from './model';

export const defaultBoardColors: BoardColors = { background: '#263882', stamp: '#bf3439' };
export const posterGeometry = { inset: .05, header: .365, footer: .062, gap: .012 };
export const posterTitleFont = '"Archivo Black", Arial, sans-serif';
export const posterCellFont = 'Inter, Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
export const paperGrain = '/textures/paper-grain.png';
export const stampSize = 1.27;
export function stampScale(stamp: Stamp) {
  if (stamp === 'round') return .94;
  return stamp === 'smile' ? .92 : 1;
}
export const stampMasks: Record<Stamp, string> = {
  star: '/textures/imprints/star.png',
  smile: '/textures/imprints/smile.png',
  round: '/textures/imprints/round.png',
  flower: '/textures/imprints/flower.png',
};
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

function inkCoverage(pigment: number[], label: number[], contrastFloor: number) {
  const paperRgb = rgb(paper);
  const minimumContrast = Math.min(contrastFloor, contrast(paperRgb, label) * .93);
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
  return readable;
}

export function stampPigments(chosen: string, labelColor: string) {
  const selected = rgb(chosen);
  const label = rgb(labelColor);
  // The light impression uses the previous full-strength ink, including the
  // correction that keeps pale colours visible on cream paper.
  const density = 1 - Math.max(0, luminance(selected) - .6) * .53;
  const light = selected.map(channel => Math.round(channel * density));
  const lightOpacity = inkCoverage(light, label, 4.5);
  // Deepen the ink and increase saturation without tinting neutral colours.
  const peak = Math.max(...light);
  const regular = light.map(channel => Math.max(0, Math.round(channel * .97 - (peak - channel) * .24)));
  const regularOpacity = Math.min(lightOpacity + .14, inkCoverage(regular, label, 3.5));
  return {
    light: { color: `rgb(${light.join(', ')})`, opacity: lightOpacity },
    regular: { color: `rgb(${regular.join(', ')})`, opacity: regularOpacity },
  };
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
    cells: sampleRoutines.slice(0, size ** 2).map((title, index) => ({
      title, checked: index === 1 || index === size * 2,
      ...(index === 1 && { inkSeed: 524_391_699 }),
      ...(index === size * 2 && { inkSeed: 687_438_724 }),
    })),
  };
}

function stampPlacement(index: number, size: Size, stamp: Stamp, inkSeed?: number) {
  if (inkSeed === undefined || inkSeed < inkSeedRange.min) {
    const position = inkSeed === undefined ? index : Math.floor(inkSeed / 100);
    return {
      x: ((position * 7 + 2) % 9 - 4) * .008,
      y: ((position * 4 + 5) % 7 - 3) * .009,
      angle: stamp === 'round' ? position * 47 % 360 : position * 47 % 37 - 18,
    };
  }

  // Independent draws packed into one saved integer: distance, direction, tilt,
  // then the two pressure digits. Both CSS and canvas translate in stamp widths.
  const placement = Math.floor((inkSeed - inkSeedRange.min) / 100);
  const distance = .035 + Math.floor(placement / 1_000_000) * .005;
  const turn = (Math.floor(placement / 1000) % 1000) / 1000;
  const tilt = placement % 1000;

  // Point away from the date. The star's long upper-left ray rises on a clockwise tilt.
  const underDate = index < size && index >= size - (size === 3 ? 1 : 2);
  const direction = Math.PI * (underDate ? .2 + turn * .6 : turn * 2);
  const leanLeft = tilt < 500 || (underDate && stamp === 'star' && size < 5);
  let dx = Math.cos(direction) * distance;
  // On the largest cells, reflect wide outward offsets back onto the paper.
  const column = index % size;
  if (size === 3 && ((column === 0 && dx < -.035) || (column === size - 1 && dx > .035))) dx = -dx;
  return {
    x: dx / stampSize,
    y: Math.sin(direction) * distance / stampSize,
    angle: (leanLeft ? -1 : 1) * (2 + (tilt % 500) * 14 / 499),
  };
}

export function stampImpression(index: number, { stamp = 'round', inkSeed }: Pick<Cell, 'stamp' | 'inkSeed'>, size: Size) {
  const pressure = (inkSeed ?? 99) % 100;
  const tone: 'light' | 'regular' = pressure < 25 ? 'light' : 'regular';
  return {
    mask: stampMasks[stamp],
    scale: stampScale(stamp),
    tone,
    strength: .92 + (pressure % 25) / 300,
    ...stampPlacement(index, size, stamp, inkSeed),
  };
}
