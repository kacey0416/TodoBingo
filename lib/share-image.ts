import { defaultBoardColors, paperGrain, posterCellFont, posterDate, posterGeometry, posterPalette, posterTitleFont, stampImpression, stampPigments, stampSize } from './board-poster';
import { displayDate } from './client';
import type { Board, BoardColors } from './model';

const textures = new Map<string, Promise<HTMLImageElement>>();

function loadTexture(url: string) {
  let loading = textures.get(url);
  if (!loading) {
    const image = new Image();
    image.src = url;
    loading = image.decode().then(() => image).catch((error: unknown) => {
      textures.delete(url);
      throw error;
    });
    textures.set(url, loading);
  }
  return loading;
}

async function tintStamp(mask: string, color: string) {
  const matte = await loadTexture(mask);
  const ink = document.createElement('canvas');
  ink.width = matte.naturalWidth;
  ink.height = matte.naturalHeight;
  const context = ink.getContext('2d');
  if (!context) throw new Error('도장 이미지를 만들 수 없어요.');
  context.drawImage(matte, 0, 0);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = color;
  context.fillRect(0, 0, ink.width, ink.height);
  return ink;
}

function wrapped(context: CanvasRenderingContext2D, title: string, width: number) {
  const lines: string[] = [];
  let current = '';
  for (const part of new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(title)) {
    if (current && context.measureText(current + part.segment).width > width) {
      lines.push(current.trim());
      current = part.segment.trimStart();
    } else current += part.segment;
  }
  if (current) lines.push(current.trim());
  return lines;
}

function loadImpressions(board: Board, pigments: ReturnType<typeof stampPigments>) {
  const inks = new Map<string, Promise<HTMLCanvasElement>>();
  return Promise.all(board.cells.map(async (cell, index) => {
    if (!cell.checked) return null;
    const print = stampImpression(index, cell, board.size);
    const key = `${print.mask}:${print.tone}`;
    let ink = inks.get(key);
    if (!ink) {
      ink = tintStamp(print.mask, pigments[print.tone].color);
      inks.set(key, ink);
    }
    return { ...print, ink: await ink };
  }));
}

export async function makeImage(board: Board, colors: BoardColors = defaultBoardColors): Promise<Blob> {
  const palette = posterPalette(colors);
  const pigments = stampPigments(colors.stamp, palette.label);
  const [grain, impressions] = await Promise.all([
    loadTexture(paperGrain),
    loadImpressions(board, pigments),
    document.fonts.load(`400 100px ${posterTitleFont}`, 'BINGO'),
    document.fonts.ready,
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('이미지를 생성할 수 없어요.');
  const { inset, header, footer, gap } = posterGeometry;
  const width = 1200 / (header + 1 - 2 * inset + footer);
  const side = width * (1 - 2 * inset);
  const origin = (1200 - side) / 2;
  const top = width * header;
  const spacing = width * gap;
  const cellSide = (side - (board.size - 1) * spacing) / board.size;
  const paperPattern = context.createPattern(grain, 'repeat');
  paperPattern?.setTransform(new DOMMatrix().scale(width * .4 / grain.width));

  context.fillStyle = colors.background;
  context.fillRect(0, 0, 1200, 1200);
  if (paperPattern) {
    context.globalAlpha = .62;
    context.fillStyle = paperPattern;
    context.fillRect(0, 0, 1200, 1200);
    context.globalAlpha = 1;
  }
  context.fillStyle = palette.heading;
  context.font = `400 ${width * .205}px ${posterTitleFont}`;
  const letters = [...'BINGO'];
  const letterWidths = letters.map((letter) => context.measureText(letter).width);
  const spread = (side + width * .0134 - letterWidths.reduce((total, letter) => total + letter, 0)) / (letters.length - 1);
  let left = origin - width * .0067;
  letters.forEach((letter, index) => {
    context.fillText(letter, left, width * .228);
    left += letterWidths[index] + spread;
  });
  context.textAlign = 'right';
  context.font = `700 ${width * .0222}px ${posterCellFont}`;
  context.fillText(posterDate(board.date), origin + side, top - width * .0265);

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  board.cells.forEach((cell, index) => {
    const x = origin + (index % board.size) * (cellSide + spacing);
    const y = top + Math.floor(index / board.size) * (cellSide + spacing);
    context.fillStyle = palette.paper;
    context.fillRect(x, y, cellSide, cellSide);
    if (paperPattern) {
      context.fillStyle = paperPattern;
      context.fillRect(x, y, cellSide, cellSide);
    }
    let size = Math.round(width * (board.size === 3 ? .032 : board.size === 4 ? .028 : .0235));
    let textLines: string[];
    while (true) {
      context.font = `680 ${size}px ${posterCellFont}`;
      textLines = wrapped(context, cell.title, cellSide * .92);
      if (size <= 12 || textLines.length <= 3) break;
      size -= 1;
    }
    context.fillStyle = palette.label;
    textLines.forEach((line, i) => context.fillText(line, x + cellSide / 2, y + cellSide / 2 + (i - (textLines.length - 1) / 2) * size * 1.21));
  });

  const diameter = stampSize * cellSide;
  context.globalCompositeOperation = 'multiply';
  impressions.forEach((print, index) => {
    if (!print) return;
    const { x, y, angle, strength, ink, scale } = print;
    const centerX = origin + (index % board.size) * (cellSide + spacing) + cellSide / 2;
    const centerY = top + Math.floor(index / board.size) * (cellSide + spacing) + cellSide / 2;
    context.save();
    context.globalAlpha = pigments[print.tone].opacity * strength;
    context.translate(centerX + x * diameter, centerY + y * diameter);
    context.rotate(angle * Math.PI / 180);
    context.scale(scale, scale);
    context.drawImage(ink, -diameter / 2, -diameter / 2, diameter, diameter);
    context.restore();
  });

  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('이미지를 생성할 수 없어요.')), 'image/png'));
}

export function downloadImage(blob: Blob, date: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bingo-${date}.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type KakaoSdk = {
  init: (key: string) => void;
  isInitialized: () => boolean;
  Share: {
    uploadImage: (input: { file: FileList }) => Promise<{ infos: { original: { url: string } } }>;
    sendDefault: (input: unknown) => void;
  };
};
const sdkWindow = () => window as Window & { Kakao?: KakaoSdk };
let sdkLoading: Promise<KakaoSdk> | undefined;

export function kakaoSdk(key: string) {
  sdkLoading ??= new Promise<KakaoSdk>((resolve, reject) => {
    const initialize = () => {
      const sdk = sdkWindow().Kakao;
      if (!sdk) { reject(new Error('카카오톡 공유를 불러오지 못했어요.')); return; }
      try {
        if (!sdk.isInitialized()) sdk.init(key);
        resolve(sdk);
      } catch (error) { reject(error); }
    };
    if (sdkWindow().Kakao) { initialize(); return; }
    const script = document.createElement('script');
    script.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
    script.crossOrigin = 'anonymous';
    script.onload = initialize;
    script.onerror = () => { script.remove(); reject(new Error('카카오톡 공유를 불러오지 못했어요.')); };
    document.head.append(script);
  }).catch((error) => { sdkLoading = undefined; throw error; });
  return sdkLoading;
}

export async function sendKakao(key: string, blob: Blob, date: string) {
  const sdk = await kakaoSdk(key);
  const files = new DataTransfer();
  files.items.add(new File([blob], `bingo-${date}.png`, { type: 'image/png' }));
  const image = await sdk.Share.uploadImage({ file: files.files });
  const home = `${window.location.origin}/`;
  sdk.Share.sendDefault({
    objectType: 'feed',
    content: {
      title: `${displayDate(date, true)}의 빙고`,
      imageUrl: image.infos.original.url,
      imageWidth: 1200,
      imageHeight: 1200,
      link: { mobileWebUrl: home, webUrl: home },
    },
  });
}
