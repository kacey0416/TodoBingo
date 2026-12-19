'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import { Download, Link2, Share2, Sparkles, Ticket, X } from 'lucide-react';
import { displayDate, remaining } from '@/lib/client';
import { defaultBoardColors, posterPalette, stampMasks, stampPigments, stampScale } from '@/lib/board-poster';
import { boardImage } from '@/lib/board-image';
import { noProgress, stampItems, unlockedStamps, type Look, type Progress } from '@/lib/catalog';
import { linesFor, sizes, type Board, type BoardColors, type Size, type Snapshot, type Stamp } from '@/lib/model';
import { downloadImage, kakaoSdk, sendKakao } from '@/lib/share-image';
import { playSound, prepareSound } from '@/lib/sound';
import { BoardView } from './board-view';
import type { ErasingStamp } from './erase-ink';
import { Heading, message, Tilt, useIndicator } from './ui';

function BoardSharing({ board, look, kakaoKey, notify }: { board: Board; look?: Look; kakaoKey: string | null; notify: (text: string) => void }) {
  const [blobData, setBlobData] = useState<{ key: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify({ board, look });
  const blob = blobData?.key === key ? blobData.blob : null;
  useEffect(() => {
    let alive = true;
    if (board.status === 'closed') void boardImage(board, look).then((image) => { if (alive) setBlobData({ key, blob: image }); }).catch(() => undefined);
    return () => { alive = false; };
  }, [board, look, key]);
  useEffect(() => { if (board.status === 'closed' && kakaoKey) void kakaoSdk(kakaoKey).catch(() => undefined); }, [board.status, kakaoKey]);

  const getImage = () => blob ? Promise.resolve(blob) : boardImage(board, look);
  async function save() {
    try { downloadImage(await getImage(), board.date); notify('빙고판 이미지를 저장했어요.'); }
    catch (error) { notify(message(error)); }
  }

  async function share() {
    if (!blob) { notify('이미지를 준비하고 있어요. 잠시 후 다시 눌러 주세요.'); return; }
    const file = new File([blob], `bingo-${board.date}.png`, { type: 'image/png' });
    try {
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else { downloadImage(blob, board.date); notify('이 브라우저에서는 이미지를 저장해 공유할 수 있어요.'); }
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) notify('공유를 완료하지 못했어요. 이미지 저장으로 다시 시도할 수 있어요.'); }
  }

  async function kakao() {
    if (!kakaoKey) { notify('카카오톡 공유는 개발자 키를 설정하면 사용할 수 있어요.'); return; }
    setBusy(true);
    try { await sendKakao(kakaoKey, await getImage(), board.date); }
    catch (error) { notify(message(error)); }
    finally { setBusy(false); }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(`/board/${board.date}`, window.location.origin).href);
      notify('내 빙고판 링크를 복사했어요.');
    } catch { notify('링크를 복사하지 못했어요. 주소창에서 복사할 수 있어요.'); }
  }

  return <div className="board-share">
    <button className="chip" onClick={() => void save()}><Download size={15} /> 저장</button>
    <button className="chip" onClick={() => void copy()}><Link2 size={15} /> 링크</button>
    {board.status === 'closed' && <>
      <button className="chip solid" onClick={() => void share()}><Share2 size={15} /> 공유</button>
      <button className="chip" onClick={() => void kakao()} disabled={busy}>카카오톡</button>
    </>}
  </div>;
}

function SizePicker({ size, count, onSize, disabled }: { size: Size; count: number; onSize: (size: Size) => void; disabled: boolean }) {
  const ref = useIndicator<HTMLDivElement>('[aria-pressed="true"]', [size]);
  return <div className="size-picker segmented" aria-label="빙고판 크기" ref={ref}>
    <span className="segmented-indicator" aria-hidden="true" />
    {sizes.map((value) => <button key={value} className="size-option" type="button" aria-pressed={size === value} aria-label={`${value}×${value}${count < value ** 2 ? ', 후보 부족' : ''}`} onClick={() => onSize(value)} disabled={disabled}>
      <MiniGrid size={value} replay={size === value} />
      <small>{count < value ** 2 ? '후보 부족' : `${value}×${value}`}</small>
    </button>)}
  </div>;
}

/** Tickets left today, shown inside the draw button. Using one rolls the number down with a "-1". */
function TicketCount({ left }: { left: number }) {
  const previous = useRef(left);
  const [used, setUsed] = useState(0);
  useEffect(() => {
    if (left < previous.current) setUsed((count) => count + 1);
    previous.current = left;
  }, [left]);
  return <span className="ticket-count" data-used={used > 0 || undefined} aria-hidden="true">
    <Ticket size={13} strokeWidth={2.2} key={`icon-${used}`} />
    <span className="ticket-number" key={left}>{left}</span>
    {used > 0 && <span className="ticket-minus" key={`minus-${used}`}>-1</span>}
  </span>;
}

function LastDrawSheet({ size, close, confirm }: { size: Size; close: () => void; confirm: () => void }) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [close]);
  return <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="panel recap-modal confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="last-draw-title" aria-describedby="last-draw-body">
      <span className="ticket confirm-ticket" aria-hidden="true"><Ticket size={26} strokeWidth={1.6} /></span>
      <h2 id="last-draw-title">마지막 뽑기예요</h2>
      <p id="last-draw-body">지금 판은 사라지고, 새로 뽑은 {size}×{size} 판으로 <strong>바로 시작</strong>돼요. 그 뒤에는 바꿀 수 없어요.</p>
      <button className="button primary" onClick={confirm}>다시 뽑고 바로 시작</button>
      <button className="button outline" onClick={close} autoFocus>지금 판 유지</button>
    </section>
  </div>;
}

function MiniGrid({ size, replay }: { size: Size; replay: boolean }) {
  const [round, setRound] = useState(0);
  useEffect(() => { if (replay) setRound((value) => value + 1); }, [replay]);
  return <span className="mini-grid" aria-hidden="true" key={round} style={{ '--n': size } as CSSProperties}>
    {Array.from({ length: size * size }, (_, index) => <span key={index} style={{ '--i': Math.floor(index / size) + (index % size) } as CSSProperties} />)}
  </span>;
}

const stampKey = 'bingo-stamp';
type Tool = Stamp | 'eraser';
const eraserCrumbs = Array.from({ length: 7 }, (_, index) => ({
  '--c': index,
  left: 4 + index * 5.4,
  bottom: index * 5 % 11,
  width: 3 + index % 3 * 1.4,
  height: 2 + index % 2 * 1.2,
}) as CSSProperties);

/**
 * The chosen tool. Only stamps are remembered, so a reload never starts with the eraser in hand.
 * A remembered stamp that is locked again (say, premium ended) falls back to the first open one.
 */
function useTool(available: readonly Stamp[]) {
  const [tool, setTool] = useState<Tool>('round');
  useEffect(() => {
    const saved = window.localStorage.getItem(stampKey);
    if (saved) setTool(saved as Stamp);
  }, []);
  const choose = (value: Tool) => {
    setTool(value);
    if (value === 'eraser') return;
    try { window.localStorage.setItem(stampKey, value); } catch { /* private mode: keep it for this visit only */ }
  };
  const active: Tool = tool === 'eraser' || available.includes(tool) ? tool : available[0];
  return [active, choose] as const;
}

function StampTray({ tool, onTool, available, colors = defaultBoardColors, disabled }: { tool: Tool; onTool: (tool: Tool) => void; available: readonly Stamp[]; colors?: BoardColors; disabled?: boolean }) {
  const ink = stampPigments(colors.stamp, posterPalette(colors).label).regular.color;
  return <div className="stamp-tray-wrap">
    <div className="stamp-tray" role="group" aria-label="도장과 지우개" style={{ '--ink': ink, '--tools': available.length + 1 } as CSSProperties}>
      {stampItems.filter(({ id }) => available.includes(id)).map(({ id: value, name, photo }) => <button key={value} type="button" className="stamp-tool" data-stamp={value} aria-label={`${name} 도장`} aria-pressed={tool === value} disabled={disabled} onClick={() => onTool(value)}>
        <span className="stamp-floor" aria-hidden="true">
          <span className="stamp-print" style={{
            maskImage: `url("${stampMasks[value]}")`,
            width: 54 * stampScale(value),
            height: 54 * stampScale(value),
            marginLeft: -27 * stampScale(value),
          }} />
          <span className="stamp-shadow" />
          <Image className="stamp-body" src={photo} alt="" width={64} height={96} draggable={false} />
        </span>
        <span className="stamp-name">{name}</span>
      </button>)}
      <button type="button" className="stamp-tool eraser-tool" data-stamp="eraser" aria-label="지우개" aria-pressed={tool === 'eraser'} disabled={disabled} onClick={() => onTool('eraser')}>
        <span className="stamp-floor" aria-hidden="true">
          <span className="eraser-crumbs">{eraserCrumbs.map((crumb, index) => <span key={index} style={crumb} />)}</span>
          <span className="stamp-shadow" />
          <Image className="stamp-body" src="/stamps/eraser.png" alt="" width={64} height={96} draggable={false} />
        </span>
        <span className="stamp-name">지우개</span>
      </button>
    </div>
    <p className="stamp-hint">{tool === 'eraser' ? '지울 칸을 눌러 주세요.' : available.length < stampItems.length ? '도장을 고르고 칸을 눌러 찍어요. 새 도장은 꾸미기에서 확인해요.' : '도장을 고르고 칸을 눌러 찍어요.'}</p>
  </div>;
}

function BoardPanel({ board, busy, look, progress = noProgress, spin = 0, kakaoKey, onCheck, notify }: {
  board: Board; busy?: boolean; look?: Look; progress?: Progress; spin?: number; kakaoKey: string | null;
  onCheck?: (index: number, checked: boolean, stamp: Stamp) => Promise<boolean>; notify: (text: string) => void;
}) {
  const available = unlockedStamps(progress);
  const [tool, setTool] = useTool(available);
  const [erasing, setErasing] = useState<ErasingStamp | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const finishErasing = useCallback(() => setErasing(null), []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const removal = erasing?.date === board.date ? erasing : null;
  const locked = busy || Boolean(removal);
  // Tapping a cell never toggles: stamps only stamp empty cells and only the eraser removes a stamp.
  const tap = async (index: number) => {
    if (!onCheck || locked || inFlight.current) return;
    const cell = board.cells[index];
    const erasing = tool === 'eraser';
    if (erasing && !cell.checked) return;
    if (!erasing && cell.checked) { notify('이미 찍힌 칸이에요. 지우개로 지운 뒤 다시 찍을 수 있어요.'); return; }
    prepareSound();
    inFlight.current = true;
    if (erasing) setErasing({ date: board.date, index, cell: { ...cell }, phase: 'pending' });
    try {
      const changed = await onCheck(index, !erasing, erasing ? cell.stamp ?? 'round' : tool);
      if (!mounted.current) return;
      if (changed) {
        if (erasing) setErasing(previous => previous && ({ ...previous, phase: 'rubbing' }));
        void playSound(erasing ? 'erase' : 'stamp');
      } else if (erasing) finishErasing();
    } catch (error) {
      if (mounted.current) { finishErasing(); notify(message(error)); }
    } finally {
      inFlight.current = false;
    }
  };
  const checked = board.cells.filter((cell) => cell.checked).length;
  const lines = linesFor(board.size, board.cells).length;
  return <>
    {board.status !== 'preview' && <div className="board-metrics">
      <span>{checked} / {board.cells.length}칸</span>
      <span className="progress-track" aria-hidden="true"><span style={{ transform: `scaleX(${checked / board.cells.length})` }} /></span>
      <span>빙고 {lines}줄</span>
    </div>}
    {/* A preview floats above the page; starting the board settles it down for stamping. */}
    <div className="board-stage" data-status={board.status} data-tool={onCheck ? tool : undefined}>
      <div className="card-spin" key={spin} data-spin={spin > 0 || undefined}>
        <div className="card-pose">
          <div className="card-bob">
            {onCheck ? <BoardView board={board} look={look} onCheck={(index) => void tap(index)} disabled={locked} erasing={removal} onEraseComplete={finishErasing} /> : <Tilt max={5}><BoardView board={board} look={look} /></Tilt>}
          </div>
        </div>
      </div>
    </div>
    {onCheck && <StampTray tool={tool} onTool={setTool} available={available} colors={look?.colors} disabled={locked} />}
    {board.status !== 'preview' && <BoardSharing board={board} look={look} kakaoKey={kakaoKey} notify={notify} />}
  </>;
}

export function TodayPage({ snapshot, look, elapsed, busy, selectedSize, selectSize, onDraw, onStart, onCheck, onCandidates, kakaoKey, notify }: {
  snapshot: Snapshot; look: Look; elapsed: number; busy: boolean; selectedSize: Size; selectSize: (size: Size) => void;
  onDraw: () => void; onStart: () => void; onCheck: (index: number, checked: boolean, stamp: Stamp) => Promise<boolean>;
  onCandidates: () => void; kakaoKey: string | null; notify: (text: string) => void;
}) {
  const { board, today } = snapshot;
  const now = snapshot.serverNow + elapsed;
  const waiting = Boolean(today && now < today.opensAt);
  const locked = Boolean(today && now >= today.closesAt);
  const needed = Math.max(0, selectedSize ** 2 - snapshot.candidateCount);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (board?.status !== 'preview') setConfirming(false); }, [board?.status]);
  // Spin the card in only when a draw happens while this page is open, not on every visit.
  const draws = board?.draws ?? 0;
  const seenDraws = useRef(draws);
  const [spin, setSpin] = useState(0);
  useEffect(() => {
    if (draws > seenDraws.current) setSpin(draws);
    seenDraws.current = draws;
  }, [draws]);
  const choosing = !board || board.status === 'preview';
  const left = Math.max(0, 2 - draws);
  const drawLabel = board ? '다시 뽑기' : '빙고 뽑기';
  return <main className="view today-view">
    {confirming && <LastDrawSheet size={selectedSize} close={() => setConfirming(false)} confirm={() => { setConfirming(false); onDraw(); }} />}
    <section className="today-board">
      {waiting ? <p className="waiting">{today && remaining(today.opensAt - now)} 후에 새 빙고판을 만들 수 있어요.</p> : <>
        {choosing && <div className="draw-panel">
          <SizePicker size={selectedSize} count={snapshot.candidateCount} onSize={selectSize} disabled={busy || locked} />
          {needed > 0 && <div className="shortage"><span>후보가 <strong>{needed}개</strong> 더 필요해요.</span><button className="text-button" type="button" onClick={onCandidates}>후보 추가하기</button></div>}
          {locked && <p className="waiting">오늘 판이 마감됐어요.</p>}
          <div className="button-row draw-actions">
            <button className={`button ${board ? 'outline' : 'primary'} draw-button`} aria-label={`${drawLabel}, 남은 뽑기 ${left}번`}
              disabled={busy || locked || needed > 0} onClick={board ? () => setConfirming(true) : onDraw}>
              {drawLabel}<TicketCount left={left} />
            </button>
            {board?.status === 'preview' && <button className="button primary" disabled={busy || locked} onClick={onStart}>이 판으로 시작</button>}
          </div>
          {board?.status === 'preview' && <p className="draw-warning">다시 뽑은 판은 바로 시작되고, 다시 바꿀 수 없어요.</p>}
        </div>}
        {board && <BoardPanel board={board} look={look} progress={snapshot.progress} spin={spin} kakaoKey={kakaoKey} busy={busy || locked} onCheck={board.status === 'active' ? onCheck : undefined} notify={notify} />}
      </>}
    </section>
  </main>;
}

export function LinkedBoardPage({ board, error, look, progress, kakaoKey, busy, onCheck, notify }: { board: Board | null; error: string; look?: Look; progress?: Progress; kakaoKey: string | null; busy: boolean; onCheck: (cell: number, value: boolean, stamp: Stamp) => Promise<boolean>; notify: (text: string) => void }) {
  return <main className="view narrow-view">
    <Heading title={board?.status === 'closed' ? '마감된 빙고판' : '내 빙고판'} />
    <section className="today-board">
      {error ? <p className="inline-error" role="alert">{error}</p> : board ? <BoardPanel board={board} look={look} progress={progress} kakaoKey={kakaoKey} busy={busy} onCheck={board.status === 'active' ? onCheck : undefined} notify={notify} /> : <p className="muted">빙고판을 불러오고 있어요.</p>}
    </section>
  </main>;
}

export function Recap({ board, look, streak, unlocked = [], close }: { board: Board; look?: Look; streak: number; unlocked?: string[]; close: () => void }) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [close]);
  return <div className="modal-backdrop"><section className="panel recap-modal" role="dialog" aria-modal="true" aria-label="빙고 마감 결과">
    <button className="icon-button bare recap-close" onClick={close} aria-label="결과 닫기" autoFocus><X size={20} /></button>
    <h2>{displayDate(board.date, true)}의 빙고 결과</h2>
    <Tilt max={6}><BoardView board={board} look={look} /></Tilt>
    <div className="recap-result"><strong>+{board.points ?? 0} 포인트</strong><span>현재 스트릭 {streak}일</span></div>
    {unlocked.length > 0 && <p className="recap-unlocks" role="status"><Sparkles size={15} aria-hidden="true" />새로 열렸어요 · {unlocked.join(', ')}</p>}
    <button className="button primary" onClick={close}>확인</button>
  </section></div>;
}
