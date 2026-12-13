'use client';

import { useState, type FormEvent } from 'react';
import { sampleBoard } from '@/lib/board-poster';
import { api } from '@/lib/client';
import { BoardPoster } from './board-poster';
import { Brand, message, Tilt } from './ui';
import styles from './auth-screen.module.css';

export function AuthScreen({ local, onAuthenticated }: { local: boolean; onAuthenticated: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [shownCode, setShownCode] = useState<string | undefined>();
  const [sent, setSent] = useState(false);
  const [sampleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('login') === 'failed' ? '구글 로그인을 완료하지 못했어요. 다시 시도해 주세요.' : '');

  async function send(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await api<{ code?: string }>('auth/code', 'POST', { email: email.trim() });
      setShownCode(response.code); setCode(''); setSent(true);
    } catch (problem) { setError(message(problem)); }
    finally { setBusy(false); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api('auth/verify', 'POST', { email: email.trim(), code });
      await onAuthenticated();
    } catch (problem) { setError(message(problem)); }
    finally { setBusy(false); }
  }

  async function google() {
    setBusy(true); setError('');
    try { window.location.assign((await api<{ url: string }>('auth/google', 'POST', { next: window.location.pathname })).url); }
    catch (problem) { setError(message(problem)); setBusy(false); }
  }

  return <main className="auth-page">
    <div className="auth-top"><Brand /></div>
    <div className="auth-layout">
      <section className="auth-form-panel">
        <h1>로그인</h1>
        {!sent ? <>
          {!local && <>
            <button className="button outline google-button" type="button" onClick={google} disabled={busy}>Google로 계속하기</button>
            <div className="form-divider"><span />또는<span /></div>
          </>}
          <form onSubmit={send} className="form-stack">
            <label htmlFor="login-email">이메일</label>
            <input id="login-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" required />
            <button className="button primary" disabled={busy}>{busy ? '보내는 중…' : '일회용 코드 받기'}</button>
          </form>
          {local && <p className="form-note">로컬 실행 중에는 인증 코드를 이 화면에서 확인할 수 있어요.</p>}
        </> : <form onSubmit={verify} className="form-stack verify-form">
          <p className="muted"><strong>{email}</strong>의 인증 코드를 입력해 주세요.</p>
          {shownCode && <div className="local-code"><span>로컬 인증 코드</span><strong>{shownCode}</strong><button type="button" className="text-button" onClick={() => setCode(shownCode)}>코드 입력</button></div>}
          <label htmlFor="login-code">인증 코드</label>
          <input id="login-code" className="input code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} autoFocus required />
          <button className="button primary" disabled={busy || code.length !== 6}>{busy ? '확인 중…' : '로그인'}</button>
          <div className="form-links"><button type="button" className="text-button" onClick={() => { setSent(false); setError(''); }} disabled={busy}>이메일 바꾸기</button><button type="button" className="text-button" onClick={() => void send()} disabled={busy}>코드 다시 받기</button></div>
        </form>}
        {error && <p className="inline-error" role="alert">{error}</p>}
      </section>
      <div className={styles.art} aria-hidden="true">
        <div className={styles.board}><Tilt max={10}><BoardPoster board={sampleBoard(sampleDate, 3)} /></Tilt></div>
      </div>
    </div>
  </main>;
}
