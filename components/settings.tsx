'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronDown, LogOut, TriangleAlert, Volume2, VolumeX } from 'lucide-react';
import { defaultBoardColors, sameBoardColors, sampleBoard } from '@/lib/board-poster';
import { api, displayDate } from '@/lib/client';
import type { BoardColors, ClockSettings, Snapshot, Theme } from '@/lib/model';
import { BoardPoster } from './board-poster';
import { setSoundEnabled, soundEnabled } from '@/lib/sound';
import { Heading, message } from './ui';

const zones: Record<string, string> = {
  'Asia/Seoul': '대한민국 · 서울', 'Asia/Tokyo': '일본 · 도쿄', 'Asia/Singapore': '싱가포르',
  'Asia/Taipei': '대만 · 타이베이', 'Asia/Shanghai': '중국 · 상하이', 'Asia/Hong_Kong': '홍콩',
  'America/Toronto': '캐나다 · 토론토', 'America/Vancouver': '캐나다 · 밴쿠버',
  'America/New_York': '미국 · 뉴욕', 'America/Chicago': '미국 · 시카고', 'America/Los_Angeles': '미국 · 로스앤젤레스',
  'Europe/London': '영국 · 런던', 'Europe/Paris': '프랑스 · 파리', 'Australia/Sydney': '호주 · 시드니', UTC: '협정 세계시 · UTC',
};

type Warning = { from: string; to: string; next: string };

export function ClockEditor({ clock, pending, first, onSaved }: { clock: ClockSettings | null; pending?: ClockSettings | null; first: boolean; onSaved: () => Promise<unknown> }) {
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
  const [zone, setZone] = useState((pending ?? clock)?.zone ?? deviceZone);
  const [cutoff, setCutoff] = useState((pending ?? clock)?.cutoff ?? '00:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [warning, setWarning] = useState<Warning | null>(null);
  const zoneOptions = Array.from(new Set([deviceZone, zone, ...Object.keys(zones), ...Intl.supportedValuesOf('timeZone')]));

  async function save(confirmed = false, values: ClockSettings = { zone, cutoff }) {
    setBusy(true); setError(''); setSaved(false);
    try {
      const result = await api<{ warning: Warning | null }>('settings/clock', 'POST', { ...values, confirmed });
      setWarning(result.warning);
      if (!result.warning) { await onSaved(); setSaved(true); }
    } catch (problem) { setError(message(problem)); }
    finally { setBusy(false); }
  }

  return <form className="clock-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = { zone: String(fields.get('zone')), cutoff: String(fields.get('cutoff')) };
    setZone(values.zone);
    setCutoff(values.cutoff);
    void save(false, values);
  }}>
    <label className="field"><span>시간대</span><div className="select-shell"><select name="zone" value={zone} onChange={(e) => { setZone(e.target.value); setWarning(null); setSaved(false); }}>{zoneOptions.map((entry) => <option key={entry} value={entry}>{zones[entry] ?? entry.replaceAll('_', ' ')}</option>)}</select><ChevronDown size={17} /></div></label>
    <label className="field"><span>하루 마감 시각</span><input className="input" name="cutoff" type="time" defaultValue={cutoff} onInput={(e) => { setCutoff(e.currentTarget.value); setWarning(null); setSaved(false); }} required /></label>
    <p className="form-note">{first ? '이 시각에 판이 마감되고 새 빙고 날짜가 열려요.' : '변경한 시간대와 마감 시각은 다음 판부터 적용돼요.'}</p>
    {pending && <p className="soft-notice" role="status">다음 판부터 {zones[pending.zone] ?? pending.zone} · {pending.cutoff} 적용 예정</p>}
    {warning && <div className="warning-box" role="alert"><TriangleAlert size={20} /><div><strong>스트릭이 끊길 수 있어요</strong><p>{displayDate(warning.from, true)}{warning.from !== warning.to && `~${displayDate(warning.to, true)}`} 판을 건너뛰고 {displayDate(warning.next, true)} 판이 열려요.</p><div className="button-row"><button className="button outline" type="button" onClick={() => setWarning(null)}>취소</button><button className="button primary" type="button" disabled={busy} onClick={() => void save(true)}>변경하기</button></div></div></div>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {saved && !first && <p className="soft-notice" role="status"><Check size={16} />설정을 저장했어요.</p>}
    <button className="button primary" disabled={busy || !cutoff || Boolean(warning)}>{busy ? '저장 중…' : first ? '후보 고르기' : '시간 설정 저장'}</button>
  </form>;
}

export function SetupPage({ onSaved }: { onSaved: () => Promise<unknown> }) {
  return <main className="view narrow-view setup-view">
    <Heading title="하루 마감 설정" />
    <section className="setup-card"><ClockEditor clock={null} first onSaved={onSaved} /></section>
  </main>;
}

function BoardColorEditor({ date, savedColors, onSave }: { date: string; savedColors: BoardColors | null; onSave: (colors: BoardColors | null) => Promise<void> }) {
  const [draft, setDraft] = useState<BoardColors | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const current = savedColors ?? defaultBoardColors;
  const colors = draft ?? current;
  const changed = !sameBoardColors(colors, current);
  function update(colors: BoardColors) {
    setDraft(colors);
    setError('');
    setSaved(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(sameBoardColors(colors, defaultBoardColors) ? null : colors);
      setDraft(null);
      setSaved(true);
    } catch (problem) {
      setError(message(problem));
    } finally { setBusy(false); }
  }

  return <section className="settings-card" aria-labelledby="board-color-heading">
    <div className="section-title"><h2 id="board-color-heading">빙고판 색상</h2></div>
    <div className="board-color-layout">
      <form className="board-color-form" onSubmit={save}>
        <label className="board-color-field"><span>배경색</span>
          <input type="color" value={colors.background} onInput={(event) => update({ ...colors, background: event.currentTarget.value })} disabled={busy} />
          <code aria-hidden="true">{colors.background.toUpperCase()}</code>
        </label>
        <label className="board-color-field"><span>도장색</span>
          <input type="color" value={colors.stamp} onInput={(event) => update({ ...colors, stamp: event.currentTarget.value })} disabled={busy} />
          <code aria-hidden="true">{colors.stamp.toUpperCase()}</code>
        </label>
        <div className="board-color-actions">
          <button className="button primary" disabled={!changed || busy}>{busy ? '저장 중…' : '색상 저장'}</button>
          <button className="button outline" type="button" disabled={busy || sameBoardColors(colors, defaultBoardColors)} onClick={() => update(defaultBoardColors)}>기본 색상</button>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {saved && <p className="form-note" role="status">빙고판 색상을 저장했어요.</p>}
      </form>
      <div className="board-color-preview" role="group" aria-label="빙고판 색상 미리보기"><BoardPoster board={sampleBoard(date, 5)} colors={colors} /></div>
    </div>
  </section>;
}

function SoundSettings() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const sync = () => setEnabled(soundEnabled());
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return <section className="settings-card sound-settings">
    <div><h2 id="sound-heading">효과음</h2><p className="form-note" id="sound-note">도장을 찍고 지울 때 소리가 나요. 이 기기에 저장돼요.</p></div>
    <button className="chip" type="button" role="switch" aria-labelledby="sound-heading" aria-describedby="sound-note" aria-checked={enabled} onClick={() => {
      setSoundEnabled(!enabled);
      setEnabled(!enabled);
    }}>
      {enabled ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
      {enabled ? '켜짐' : '꺼짐'}
    </button>
  </section>;
}

export function SettingsPage({ snapshot, email, onTheme, onBoardColors, onRefresh, onLogout }: {
  snapshot: Snapshot; email: string; onTheme: (theme: Theme) => Promise<void>; onBoardColors: (colors: BoardColors | null) => Promise<void>;
  onRefresh: () => Promise<unknown>; onLogout: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = async (theme: Theme) => {
    if (theme === snapshot.theme) return;
    setBusy(true); setError('');
    try { await onTheme(theme); }
    catch (problem) { setError(message(problem)); }
    finally { setBusy(false); }
  };
  return <main className="view narrow-view">
    <Heading title="설정" />
    <BoardColorEditor date={snapshot.today?.date ?? new Date(snapshot.serverNow).toISOString().slice(0, 10)} savedColors={snapshot.boardColors} onSave={onBoardColors} />
    <section className="settings-card"><div className="section-title"><h2>시간대와 마감</h2></div>
      <ClockEditor clock={snapshot.clock} pending={snapshot.pending} first={false} onSaved={onRefresh} />
    </section>
    <section className="settings-card"><div className="section-title"><h2>화면 테마</h2></div>
      <div className="theme-grid">{(['light', 'dark'] as const).map((theme) => <button key={theme} type="button" className="theme-option" aria-pressed={snapshot.theme === theme} disabled={busy} onClick={() => void choose(theme)}>
        <span className={`theme-swatch ${theme}`} aria-hidden="true" />
        {theme === 'light' ? 'Light' : 'Dark'}{snapshot.theme === theme && <Check size={17} className="theme-check" />}
      </button>)}</div>
      {error && <p className="inline-error" role="alert">{error}</p>}
    </section>
    <SoundSettings />
    <section className="settings-card account-card"><div><h2>계정</h2><p className="muted">{email}</p></div><button className="button outline" onClick={() => void onLogout()}><LogOut size={17} /> 로그아웃</button></section>
  </main>;
}
