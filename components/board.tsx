'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { Download, Link2, Share2, Ticket, X } from 'lucide-react';
import { displayDate, remaining } from '@/lib/client';
import { linesFor, sizes, type Board, type BoardColors, type Size, type Snapshot } from '@/lib/model';
import { downloadImage, kakaoSdk, makeImage, sendKakao } from '@/lib/share-image';
import { BoardPoster } from './board-poster';
import { Heading, message, Tilt, useIndicator } from './ui';

function BoardSharing({ board, colors, kakaoKey, notify }: { board: Board; colors?: BoardColors; kakaoKey: string | null; notify: (text: string) => void }) {
  const [blobData, setBlobData] = useState<{ key: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify({ board, colors });
  const blob = blobData?.key === key ? blobData.blob : null;
  useEffect(() => {
    let alive = true;
    if (board.status === 'closed') void makeImage(board, colors).then((image) => { if (alive) setBlobData({ key, blob: image }); }).catch(() => undefined);
    return () => { alive = false; };
  }, [board, colors, key]);
  useEffect(() => { if (board.status === 'closed' && kakaoKey) void kakaoSdk(kakaoKey).catch(() => undefined); }, [board.status, kakaoKey]);

  const getImage = () => blob ? Promise.resolve(blob) : makeImage(board, colors);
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

function DrawTickets({ used }: { used: number }) {
  const left = 2 - used;
  return <div className="draw-tickets" aria-label={`오늘 남은 뽑기 ${left}번`}>
    <span className="ticket-stubs" aria-hidden="true">
      {[0, 1].map((index) => <span key={index} className="ticket" data-used={index < used || undefined}><Ticket size={18} strokeWidth={1.8} /></span>)}
    </span>
    <span>{left === 2 ? '오늘 뽑기 2번' : left === 1 ? '마지막 뽑기 1번 남음' : '뽑기를 모두 썼어요'}</span>
  </div>;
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

function BoardPanel({ board, busy, colors, kakaoKey, onCheck, notify }: {
  board: Board; busy?: boolean; colors?: BoardColors; kakaoKey: string | null;
  onCheck?: (index: number, checked: boolean) => void; notify: (text: string) => void;
}) {
  const checked = board.cells.filter((cell) => cell.checked).length;
  const lines = linesFor(board.size, board.cells).length;
  return <>
    {board.status !== 'preview' && <div className="board-metrics">
      <span>{checked} / {board.cells.length}칸</span>
      <span className="progress-track" aria-hidden="true"><span style={{ transform: `scaleX(${checked / board.cells.length})` }} /></span>
      <span>빙고 {lines}줄</span>
    </div>}
    <div className="board-stage" data-status={board.status}>
      {onCheck ? <BoardPoster board={board} colors={colors} onCheck={onCheck} disabled={busy} /> : <Tilt max={5}><BoardPoster board={board} colors={colors} /></Tilt>}
    </div>
    {board.status !== 'preview' && <BoardSharing board={board} colors={colors} kakaoKey={kakaoKey} notify={notify} />}
  </>;
}

export function TodayPage({ snapshot, elapsed, busy, selectedSize, selectSize, onDraw, onStart, onCheck, onCandidates, kakaoKey, notify }: {
  snapshot: Snapshot; elapsed: number; busy: boolean; selectedSize: Size; selectSize: (size: Size) => void;
  onDraw: () => void; onStart: () => void; onCheck: (index: number, checked: boolean) => void;
  onCandidates: () => void; kakaoKey: string | null; notify: (text: string) => void;
}) {
  const { board, today } = snapshot;
  const now = snapshot.serverNow + elapsed;
  const waiting = Boolean(today && now < today.opensAt);
  const locked = Boolean(today && now >= today.closesAt);
  const needed = Math.max(0, selectedSize ** 2 - snapshot.candidateCount);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (board?.status !== 'preview') setConfirming(false); }, [board?.status]);
  return <main className="view today-view">
    {confirming && <LastDrawSheet size={selectedSize} close={() => setConfirming(false)} confirm={() => { setConfirming(false); onDraw(); }} />}
    <header className="today-heading">
      <h1>오늘의 빙고</h1>
      {today && <p>{displayDate(today.date)}<span aria-hidden="true">·</span>{locked ? '마감됐어요' : waiting ? '곧 열려요' : `마감까지 ${remaining(today.closesAt - now)}`}</p>}
    </header>
    <div className="today-layout">
      <section className="today-board">
        {waiting ? <p className="waiting">{today && remaining(today.opensAt - now)} 후에 새 빙고판을 만들 수 있어요.</p> : <>
          {(!board || board.status === 'preview') && <>
            <p className="draw-note">{board ? '마음에 들면 시작하고, 아니라면 마지막으로 한 번 더 뽑을 수 있어요.' : '판 크기를 고르고 뽑아 보세요. 뽑기는 하루 2번까지예요.'}</p>
            <SizePicker size={selectedSize} count={snapshot.candidateCount} onSize={selectSize} disabled={busy || locked} />
          </>}
          {board && <BoardPanel board={board} colors={snapshot.boardColors ?? undefined} kakaoKey={kakaoKey} busy={busy || locked} onCheck={board.status === 'active' ? onCheck : undefined} notify={notify} />}
          {(!board || board.status === 'preview') && <>
            {needed > 0 && <div className="shortage"><span>후보가 <strong>{needed}개</strong> 더 필요해요.</span><button className="text-button" type="button" onClick={onCandidates}>후보 추가하기</button></div>}
            <DrawTickets used={board ? Math.max(1, board.draws) : 0} />
            <div className="button-row draw-actions">
              {board?.status === 'preview' && <button className="button primary" disabled={busy || locked} onClick={onStart}>이 판으로 시작</button>}
              <button className={`button ${board ? 'outline' : 'primary'}`} disabled={busy || locked || needed > 0} onClick={board ? () => setConfirming(true) : onDraw}>{board ? '마지막으로 다시 뽑기' : '빙고판 뽑기'}</button>
            </div>
            {board?.status === 'preview' && <p className="draw-warning">다시 뽑은 판은 바로 시작되고, 다시 바꿀 수 없어요.</p>}
          </>}
        </>}
      </section>
    </div>
  </main>;
}

export function LinkedBoardPage({ board, error, colors, kakaoKey, busy, onCheck, notify }: { board: Board | null; error: string; colors?: BoardColors; kakaoKey: string | null; busy: boolean; onCheck: (cell: number, value: boolean) => void; notify: (text: string) => void }) {
  return <main className="view narrow-view">
    <Heading title={board?.status === 'closed' ? '마감된 빙고판' : '내 빙고판'} />
    <section className="today-board">
      {error ? <p className="inline-error" role="alert">{error}</p> : board ? <BoardPanel board={board} colors={colors} kakaoKey={kakaoKey} busy={busy} onCheck={board.status === 'active' ? onCheck : undefined} notify={notify} /> : <p className="muted">빙고판을 불러오고 있어요.</p>}
    </section>
  </main>;
}

export function Recap({ board, colors, streak, close }: { board: Board; colors?: BoardColors; streak: number; close: () => void }) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [close]);
  return <div className="modal-backdrop"><section className="panel recap-modal" role="dialog" aria-modal="true" aria-label="빙고 마감 결과">
    <button className="icon-button bare recap-close" onClick={close} aria-label="결과 닫기" autoFocus><X size={20} /></button>
    <h2>{displayDate(board.date, true)}의 빙고 결과</h2>
    <Tilt max={6}><BoardPoster board={board} colors={colors} /></Tilt>
    <div className="recap-result"><strong>+{board.points ?? 0} 포인트</strong><span>현재 스트릭 {streak}일</span></div>
    <button className="button primary" onClick={close}>확인</button>
  </section></div>;
}
