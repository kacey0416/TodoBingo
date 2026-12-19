'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, LoaderCircle, X } from 'lucide-react';
import { api, ApiError } from '@/lib/client';
import { lookOf, unlockedKeys, type Style } from '@/lib/catalog';
import type { Board, SessionInfo, Size, Snapshot, Theme } from '@/lib/model';
import { AuthScreen } from './auth-screen';
import { LinkedBoardPage, Recap, TodayPage } from './board';
import { CandidatesPage } from './candidates';
import { CollectionPage } from './collection-page';
import { HistoryPage } from './history-page';
import { SettingsPage, SetupPage } from './settings';
import { Brand, message, useIndicator } from './ui';

const navigation = [
  { id: 'today', label: '오늘' },
  { id: 'candidates', label: '후보' },
  { id: 'history', label: '기록' },
  { id: 'collection', label: '꾸미기' },
  { id: 'settings', label: '설정' },
] as const;
type View = (typeof navigation)[number]['id'] | 'board';
const unlockKey = 'bingo-unlocked';
const kindNames: Record<string, string> = { stamp: '도장', ink: '잉크', background: '판 색', layout: '판 디자인' };

export function BingoApp({ initialDate }: { initialDate?: string }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>(initialDate ? 'board' : 'today');
  const [linkedBoard, setLinkedBoard] = useState<Board | null>(null);
  const [linkError, setLinkError] = useState('');
  const [bootError, setBootError] = useState('');
  const [size, setSize] = useState<Size>(3);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [recap, setRecap] = useState<Board | null>(null);
  const [pulse, setPulse] = useState(0);
  const [fresh, setFresh] = useState<string[]>([]);
  const receivedAt = useRef(0);
  const notification = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applying = useRef(false);
  const refreshingRecap = useRef(false);
  const pendingDraw = useRef<{ date: string; size: Size; expectedDraws: number; requestId: string } | null>(null);

  const notify = useCallback((text: string) => {
    if (notification.current) clearTimeout(notification.current);
    setToast(text);
    notification.current = setTimeout(() => setToast(''), 4400);
  }, []);

  const refresh = useCallback(async () => {
    const data = await api<Snapshot>('today');
    receivedAt.current = Date.now();
    setPulse(receivedAt.current);
    setSnapshot(data);
    return data;
  }, []);

  const loadLink = useCallback(async () => {
    if (!initialDate) return;
    try { setLinkedBoard(await api<Board>(`boards/${encodeURIComponent(initialDate)}`)); setLinkError(''); }
    catch (error) { setLinkedBoard(null); setLinkError(message(error)); }
  }, [initialDate]);

  const requestRecap = useCallback(async () => {
    if (refreshingRecap.current) return;
    refreshingRecap.current = true;
    try {
      const board = await api<Board | null>('recap/claim', 'POST');
      if (board) setRecap(board);
    } finally { refreshingRecap.current = false; }
  }, []);

  const load = useCallback(async () => {
    setBootError('');
    const current = await api<SessionInfo>('session');
    if (current.user) {
      const state = await refresh();
      if (state.board?.status === 'preview') setSize(state.board.size);
      if (initialDate) await loadLink();
    } else setSnapshot(null);
    setSession(current);
  }, [initialDate, loadLink, refresh]);

  useEffect(() => { void load().catch((error: unknown) => setBootError(message(error))); }, [load]);
  const stage = snapshot?.stage;
  const email = session?.user?.email;
  const closesAt = snapshot?.today?.closesAt;
  useEffect(() => {
    if (stage === 'ready' && email) void requestRecap().catch(() => undefined);
  }, [stage, email, requestRecap]);

  useEffect(() => {
    if (stage !== 'ready' || !email) return;
    const sync = async () => {
      if (applying.current) return;
      try { await refresh(); await requestRecap(); if (view === 'board') await loadLink(); }
      catch (error) {
        if (error instanceof ApiError && error.status === 401) void load().catch(() => undefined);
      }
    };
    const tick = window.setInterval(() => setPulse(Date.now()), 1000);
    const delay = closesAt === undefined ? 60_000 : Math.min(2_147_483_000, Math.max(500, closesAt - (snapshot?.serverNow ?? closesAt) + 200));
    const deadline = window.setTimeout(() => void sync(), delay);
    const extras = window.setInterval(() => { if (document.visibilityState === 'visible') void sync(); }, 60_000);
    const visible = () => { if (document.visibilityState === 'visible') void sync(); };
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearInterval(tick); window.clearTimeout(deadline); window.clearInterval(extras); document.removeEventListener('visibilitychange', visible); };
    // Schedule against the timestamp captured for each refreshed snapshot.
  }, [stage, email, closesAt, snapshot?.serverNow, view, refresh, requestRecap, loadLink, load]);

  async function run(action: () => Promise<unknown>) {
    if (applying.current) return false;
    applying.current = true; setBusy(true);
    try { await action(); await refresh(); if (view === 'board') await loadLink(); return true; }
    catch (error) {
      notify(message(error));
      if (error instanceof ApiError && error.status === 409) await refresh().catch(() => undefined);
      if (error instanceof ApiError && error.status === 401) await load().catch(() => undefined);
      return false;
    } finally { applying.current = false; setBusy(false); }
  }

  async function drawBoard() {
    if (!snapshot?.today) return;
    const { date } = snapshot.today;
    const expectedDraws = snapshot.board?.draws ?? 0;
    const existing = pendingDraw.current;
    const request = existing && existing.date === date && existing.size === size && existing.expectedDraws === expectedDraws
      ? existing : { date, size, expectedDraws, requestId: crypto.randomUUID() };
    pendingDraw.current = request;
    await run(async () => {
      await api('today/draw', 'POST', request);
      pendingDraw.current = null;
    });
  }

  async function changeTheme(theme: Theme) {
    await api('settings/theme', 'PATCH', { theme });
    setSnapshot((previous) => previous && ({ ...previous, theme }));
  }

  // Shows the pick at once; the refresh after the request (or after a refusal) settles the real state.
  function changeStyle(change: Partial<Style>) {
    if (applying.current) return;
    setSnapshot((previous) => previous && ({ ...previous, style: { ...previous.style, ...change } }));
    void run(async () => {
      try { await api('settings/style', 'PATCH', change); }
      catch (error) { await refresh().catch(() => undefined); throw error; }
    });
  }

  async function logout() {
    try {
      await api('auth/logout', 'POST');
      setSnapshot(null); setRecap(null); setLinkedBoard(null); setSize(3);
      await load();
    } catch (error) { notify(message(error)); }
  }

  function navigate(target: View) {
    setView(target);
    if (initialDate && target !== 'board' && window.location.pathname !== '/') window.history.replaceState(null, '', '/');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Announce newly opened items once per device. The first visit on a device only records what is open.
  const progressKey = snapshot?.stage === 'ready' ? JSON.stringify(snapshot.progress) : '';
  useEffect(() => {
    if (!progressKey) return;
    const open = unlockedKeys(JSON.parse(progressKey));
    let seen: string[] | null = null;
    try {
      seen = JSON.parse(window.localStorage.getItem(unlockKey) ?? 'null');
      window.localStorage.setItem(unlockKey, JSON.stringify(open.map(({ key }) => key)));
    } catch { return; }
    if (!Array.isArray(seen)) return;
    const added = open.filter(({ key }) => !seen.includes(key)).map(({ kind, name }) => `${name} ${kindNames[kind]}`);
    if (added.length) setFresh((previous) => [...previous, ...added]);
  }, [progressKey]);
  // Give a pending recap a moment to arrive so the news can sit on it; otherwise use a toast.
  useEffect(() => {
    if (!fresh.length || recap) return;
    const timer = window.setTimeout(() => { notify(`새로 열렸어요 · ${fresh.join(', ')}`); setFresh([]); }, 1500);
    return () => window.clearTimeout(timer);
  }, [fresh, recap, notify]);

  const closeRecap = useCallback(() => { setRecap(null); setFresh([]); }, []);
  const theme = snapshot?.theme ?? 'light';
  const look = snapshot ? lookOf(snapshot.style) : undefined;
  const elapsed = Math.max(0, pulse - receivedAt.current);
  const user = session?.user;
  const toastNode = toast && <div className="toast" role="status"><span>{toast}</span><button className="icon-button bare" aria-label="알림 닫기" onClick={() => setToast('')}><X size={16} /></button></div>;

  if (!session || (user && !snapshot)) return <main className="loading-page"><Brand />
    {bootError ? <div><p role="alert">{bootError}</p><button className="button outline" onClick={() => void load().catch((error: unknown) => setBootError(message(error)))}>다시 시도</button></div> : <span role="status"><LoaderCircle className="spinner" size={19} /> 빙고데이를 불러오고 있어요</span>}
  </main>;
  if (!user) return <><AuthScreen local={session.local} onAuthenticated={load} />{toastNode}</>;
  if (!snapshot) return null;

  if (snapshot.stage !== 'ready') return <div className="app-root onboarding" data-theme={theme}>
    <header className="onboarding-header"><Brand /><button className="button outline" onClick={() => void logout()}>로그아웃</button></header>
    {snapshot.stage === 'setup' ? <SetupPage onSaved={refresh} /> : <CandidatesPage onboarding onChange={refresh} onComplete={async () => { await refresh(); setView('today'); }} />}
    {toastNode}
  </div>;

  return <div className="app-root" data-theme={theme}>
    <div className="app-shell" data-view={view}>
      <header className="top-bar">
        <div className="top-bar-inner">
          <button className="brand-button" type="button" onClick={() => navigate('today')} aria-label="빙고데이 홈"><Brand /></button>
          <button className="streak-chip" type="button" onClick={() => navigate('history')} aria-label={`연속 달성 ${snapshot.streak}일, 기록 보기`} data-on={snapshot.streak > 0 || undefined}>
            <Flame size={15} strokeWidth={2.2} /><span>{snapshot.streak}</span>
          </button>
        </div>
      </header>
      {session.dev && view === 'today' && <button type="button" className="dev-reset" disabled={busy}
        onClick={() => void run(async () => { await api('dev/reset-today', 'POST'); pendingDraw.current = null; notify('오늘 판을 리셋했어요.'); })}>
        <span>DEV</span>오늘 판 리셋
      </button>}
      <div className="main-shell" key={view}>
        {view === 'today' && <TodayPage snapshot={snapshot} look={look!} elapsed={elapsed} busy={busy} selectedSize={size} selectSize={setSize} onDraw={() => void drawBoard()}
          onStart={() => void run(() => api('today/start', 'POST', { date: snapshot.board?.date }))}
          onCheck={(cell, checked, stamp) => run(() => api('today/check', 'PATCH', { date: snapshot.board?.date, cell, checked, stamp }))}
          onCandidates={() => navigate('candidates')} kakaoKey={session.kakaoKey} notify={notify} />}
        {view === 'candidates' && <CandidatesPage onboarding={false} onChange={refresh} onComplete={refresh} />}
        {view === 'history' && <HistoryPage streak={snapshot.streak} points={snapshot.points} today={snapshot.today?.date} look={look} notify={notify} />}
        {view === 'collection' && <CollectionPage snapshot={snapshot} busy={busy} dev={Boolean(session.dev)} onStyle={changeStyle}
          onPremium={(premium: boolean) => void run(() => api('dev/premium', 'POST', { premium }))} />}
        {view === 'settings' && <SettingsPage snapshot={snapshot} email={user.email} onTheme={changeTheme} onRefresh={refresh} onLogout={logout} />}
        {view === 'board' && <LinkedBoardPage board={linkedBoard} error={linkError} look={look} progress={snapshot.progress} kakaoKey={session.kakaoKey} busy={busy}
          onCheck={(cell, checked, stamp) => run(() => api('today/check', 'PATCH', { date: linkedBoard?.date, cell, checked, stamp }))} notify={notify} />}
      </div>
      <Navigation view={view} onNavigate={navigate} />
    </div>
    {recap && <Recap board={recap} look={look} streak={snapshot.streak} unlocked={fresh} close={closeRecap} />}
    {toastNode}
  </div>;
}

function Navigation({ view, onNavigate }: { view: View; onNavigate: (target: View) => void }) {
  const ref = useIndicator<HTMLElement>('[aria-current="page"]', [view]);
  return <nav className="app-nav" aria-label="주 메뉴" ref={ref}>
    <span className="nav-indicator" aria-hidden="true" />
    {navigation.map(({ id, label }) => <button type="button" className="nav-item" key={id} aria-current={view === id ? 'page' : undefined} onClick={() => onNavigate(id)}>{label}</button>)}
  </nav>;
}
