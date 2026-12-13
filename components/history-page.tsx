'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, Flame, Sparkles, X } from 'lucide-react';
import { api, displayDate } from '@/lib/client';
import type { Board, BoardColors, HistoryDay } from '@/lib/model';
import { downloadImage, makeImage } from '@/lib/share-image';
import { BoardPoster } from './board-poster';
import { CountUp, message, Tilt, useIndicator } from './ui';
import styles from './history-page.module.css';

type Layout = 'carousel' | 'grid';
const weekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' });
const dayOf = (date: string) => Number(date.slice(8, 10));
const weekdayOf = (date: string) => weekday.format(new Date(`${date}T12:00:00Z`));

function useSave(colors: BoardColors | undefined, notify: (text: string) => void) {
  const [saving, setSaving] = useState<string | null>(null);
  const save = useCallback(async (board: Board) => {
    setSaving(board.date);
    try {
      downloadImage(await makeImage(board, colors), board.date);
      notify('빙고판 이미지를 저장했어요.');
    } catch (error) { notify(message(error)); }
    finally { setSaving(null); }
  }, [colors, notify]);
  return { saving, save };
}

function Lightbox({ boards, index, colors, onIndex, onClose, notify }: {
  boards: Board[]; index: number; colors?: BoardColors;
  onIndex: (index: number) => void; onClose: () => void; notify: (text: string) => void;
}) {
  const board = boards[index];
  const { saving, save } = useSave(colors, notify);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; previous?.focus?.(); };
  }, []);
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      if (event.key === 'ArrowRight' && index < boards.length - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [index, boards.length, onIndex, onClose]);

  return <div className={styles.lightbox} role="dialog" aria-modal="true" aria-label={`${displayDate(board.date)} 빙고판`} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <button ref={close} type="button" className={styles.lightboxClose} onClick={onClose} aria-label="닫기"><X size={20} /></button>
    <button type="button" className={`${styles.lightboxNav} ${styles.prev}`} onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="이전 빙고판"><ChevronLeft size={22} /></button>
    <figure className={styles.lightboxFigure} key={board.date}>
      <Tilt max={6}><BoardPoster board={board} colors={colors} /></Tilt>
      <figcaption className={styles.lightboxCaption}>
        <div>
          <time dateTime={board.date}>{displayDate(board.date)}</time>
          <span>빙고 {board.points ?? 0}줄 · {board.cells.filter((cell) => cell.checked).length}/{board.cells.length}칸</span>
        </div>
        <div className={styles.lightboxActions}>
          <a className="chip" href={`/board/${board.date}`}><ArrowUpRight size={15} /> 열기</a>
          <button type="button" className="chip solid" onClick={() => void save(board)} disabled={saving === board.date}>
            <Download size={15} /> {saving === board.date ? '저장 중…' : '저장'}
          </button>
        </div>
      </figcaption>
    </figure>
    <button type="button" className={`${styles.lightboxNav} ${styles.next}`} onClick={() => onIndex(index + 1)} disabled={index === boards.length - 1} aria-label="다음 빙고판"><ChevronRight size={22} /></button>
    <p className={styles.lightboxCount} aria-live="polite">{index + 1} / {boards.length}</p>
  </div>;
}

function Carousel({ boards, colors, active, setActive, onOpen }: {
  boards: Board[]; colors?: BoardColors; active: number; setActive: (index: number) => void; onOpen: (index: number) => void;
}) {
  const track = useRef<HTMLOListElement>(null);
  const frame = useRef(0);

  const measure = useCallback(() => {
    const node = track.current;
    if (!node) return;
    const center = node.scrollLeft + node.clientWidth / 2;
    let closest = 0;
    let best = Infinity;
    Array.from(node.children).forEach((child, index) => {
      const item = child as HTMLElement;
      const mid = item.offsetLeft + item.offsetWidth / 2;
      const distance = (mid - center) / item.offsetWidth;
      item.style.setProperty('--d', Math.max(-2, Math.min(2, distance)).toFixed(3));
      if (Math.abs(distance) < best) { best = Math.abs(distance); closest = index; }
    });
    setActive(closest);
  }, [setActive]);

  const scrollTo = useCallback((index: number, smooth = true) => {
    const node = track.current;
    const item = node?.children[index] as HTMLElement | undefined;
    if (!node || !item) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollTo({ left: item.offsetLeft - (node.clientWidth - item.offsetWidth) / 2, behavior: smooth && !reduce ? 'smooth' : 'instant' });
  }, []);

  useLayoutEffect(() => {
    scrollTo(active, false);
    measure();
    const resize = () => { scrollTo(active, false); measure(); };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
    // Initial placement only; later moves come from user scrolling or buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onJump = (event: Event) => scrollTo((event as CustomEvent<number>).detail);
    const node = track.current;
    node?.addEventListener('gallery-jump', onJump);
    return () => node?.removeEventListener('gallery-jump', onJump);
  }, [scrollTo]);

  function onScroll() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(measure);
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); scrollTo(Math.max(0, active - 1)); }
    if (event.key === 'ArrowRight') { event.preventDefault(); scrollTo(Math.min(boards.length - 1, active + 1)); }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(active); }
  }

  return <div className={styles.carousel}>
    <ol ref={track} className={styles.track} onScroll={onScroll} onKeyDown={keys} tabIndex={0}
      aria-label="지난 빙고판 갤러리. 좌우 화살표로 이동, Enter로 크게 보기" data-gallery-track>
      {boards.map((board, index) => <li key={board.date} className={styles.slide} data-active={index === active || undefined}>
        <button type="button" className={styles.slideButton} tabIndex={-1}
          aria-label={`${displayDate(board.date)} 빙고판 ${index === active ? '크게 보기' : '보기'}`}
          onClick={() => index === active ? onOpen(index) : scrollTo(index)}>
          <BoardPoster board={board} colors={colors} />
        </button>
      </li>)}
    </ol>
    <div className={styles.carouselBar}>
      <button type="button" className={styles.round} onClick={() => scrollTo(active - 1)} disabled={active === 0} aria-label="이전"><ChevronLeft size={18} /></button>
      <div className={styles.caption} aria-live="polite">
        <time dateTime={boards[active]?.date}>{boards[active] && displayDate(boards[active].date)}</time>
        <span>빙고 {boards[active]?.points ?? 0}줄</span>
      </div>
      <button type="button" className={styles.round} onClick={() => scrollTo(active + 1)} disabled={active === boards.length - 1} aria-label="다음"><ChevronRight size={18} /></button>
    </div>
  </div>;
}

function Grid({ boards, colors, onOpen }: { boards: Board[]; colors?: BoardColors; onOpen: (index: number) => void }) {
  return <ol className={styles.grid}>
    {boards.map((board, index) => <li key={board.date} style={{ '--i': index } as CSSProperties}>
      <button type="button" className={styles.card} onClick={() => onOpen(index)} aria-label={`${displayDate(board.date)} 빙고판 크게 보기`}>
        <Tilt max={8}><BoardPoster board={board} colors={colors} /></Tilt>
      </button>
      <div className={styles.cardMeta}>
        <time dateTime={board.date}>{displayDate(board.date, true)}</time>
        <span>{board.points ?? 0}줄</span>
      </div>
    </li>)}
  </ol>;
}

function RecordSummary({ streak, points }: { streak: number; points: number }) {
  return <dl className={styles.summary} aria-label="내 기록">
    <div><dt><Flame size={15} strokeWidth={2.2} />연속 달성</dt><dd><CountUp value={streak} /><small>일</small></dd></div>
    <div><dt><Sparkles size={15} strokeWidth={2.2} />누적 포인트</dt><dd><CountUp value={points} /><small>점</small></dd></div>
  </dl>;
}

export function HistoryPage({ streak, points, today, colors, notify }: { streak: number; points: number; today?: string; colors?: BoardColors; notify: (text: string) => void }) {
  const [result, setResult] = useState<{ days: HistoryDay[]; date?: string; request: number } | null>(null);
  const [problem, setProblem] = useState<{ text: string; date?: string; request: number } | null>(null);
  const [request, setRequest] = useState(0);
  const [layout, setLayout] = useState<Layout>('carousel');
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const layoutRef = useIndicator<HTMLDivElement>('[aria-pressed="true"]', [layout, result]);

  const days = result?.date === today && result?.request === request ? result.days : null;
  const error = problem?.date === today && problem?.request === request ? problem.text : '';

  useEffect(() => {
    let current = true;
    void api<HistoryDay[]>('history').then((days) => {
      if (current) setResult({ days, date: today, request });
    }).catch((error: unknown) => {
      if (current) setProblem({ text: message(error), date: today, request });
    });
    return () => { current = false; };
  }, [today, request]);

  // Oldest → newest, reading left to right.
  const timeline = days ? [...days].reverse() : [];
  const boards = timeline.flatMap(({ board }) => board ? [board] : []);
  const current = active ?? Math.max(0, boards.length - 1);
  const range = timeline.length ? `${displayDate(timeline[0].date, true)} – ${displayDate(timeline[timeline.length - 1].date, true)}` : '';
  const closeLightbox = useCallback(() => setOpen(null), []);

  function jump(index: number) {
    setActive(index);
    if (layout === 'carousel') document.querySelector('[data-gallery-track]')?.dispatchEvent(new CustomEvent('gallery-jump', { detail: index }));
    else setOpen(index);
  }

  return <main className="view">
    <header className={styles.heading}>
      <div>
        <h1>기록</h1>
        {range && <p>{range} · {boards.length}장</p>}
      </div>
      {boards.length > 0 && <div className={`segmented ${styles.layoutToggle}`} ref={layoutRef} aria-label="보기 방식">
        <span className="segmented-indicator" aria-hidden="true" />
        <button type="button" aria-pressed={layout === 'carousel'} onClick={() => setLayout('carousel')}>갤러리</button>
        <button type="button" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}>그리드</button>
      </div>}
    </header>
    <RecordSummary streak={streak} points={points} />

    {error ? <div role="alert" className={styles.notice}><p>{error}</p><button type="button" className="button outline" onClick={() => setRequest(request + 1)}>다시 시도</button></div>
      : !days ? <div className={styles.skeleton} role="status" aria-label="지난 빙고판을 불러오는 중"><span /><span /><span /></div>
      : <>
        <ol className={styles.timeline} aria-label="지난 7일">
          {timeline.map(({ date, board }) => {
            const index = board ? boards.indexOf(board) : -1;
            return <li key={date}>
              <button type="button" disabled={!board} onClick={() => jump(index)}
                aria-current={index === current && board ? 'true' : undefined}
                aria-label={`${displayDate(date)} ${board ? `빙고 ${board.points ?? 0}줄` : '기록 없음'}`}>
                <small>{weekdayOf(date)}</small>
                <strong>{dayOf(date)}</strong>
                <i data-level={board ? Math.min(3, board.points ?? 0) : undefined} />
              </button>
            </li>;
          })}
        </ol>
        {!boards.length ? <p className={styles.notice}>지난 7일 동안 마감된 빙고판이 없어요.</p>
          : layout === 'carousel'
            ? <Carousel key="carousel" boards={boards} colors={colors} active={current} setActive={setActive} onOpen={setOpen} />
            : <Grid boards={boards} colors={colors} onOpen={setOpen} />}
      </>}

    {open !== null && boards[open] && <Lightbox boards={boards} index={open} colors={colors} notify={notify}
      onIndex={(index) => { setOpen(index); setActive(index); }} onClose={closeLightbox} />}
  </main>;
}
