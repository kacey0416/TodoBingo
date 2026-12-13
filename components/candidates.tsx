'use client';

import { useEffect, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/client';
import type { Category } from '@/lib/model';
import { Heading, message } from './ui';

type Editing = { id: string; title: string; categoryId: string };

export function CandidatesPage({ onboarding, onChange, onComplete }: {
  onboarding: boolean;
  onChange: () => Promise<unknown>;
  onComplete: () => Promise<unknown>;
}) {
  const [groups, setGroups] = useState<Category[] | null>(null);
  const [adding, setAdding] = useState<{ categoryId: string; title: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { void api<Category[]>('candidates').then(setGroups).catch((problem: unknown) => setError(message(problem))); }, []);
  const count = groups?.reduce((sum, group) => sum + group.items.length, 0) ?? 0;

  async function act(path: string, method: string, body?: unknown, after?: () => void) {
    setBusy(true); setError('');
    try {
      await api(path, method, body);
      after?.();
      const [updated] = await Promise.all([api<Category[]>('candidates'), onChange()]);
      setGroups(updated);
    } catch (problem) { setError(message(problem)); }
    finally { setBusy(false); }
  }

  async function finish() {
    setBusy(true); setError('');
    try { await api('onboarding/complete', 'POST'); await onComplete(); }
    catch (problem) { setError(message(problem)); setBusy(false); }
  }

  function removeCategory(group: Category) {
    if (group.items.length && !window.confirm(`'${group.name}' 카테고리와 후보 ${group.items.length}개를 삭제할까요?`)) return;
    void act(`categories/${group.id}`, 'DELETE');
  }

  const escape = (close: () => void) => (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
  const submit = (handler: () => void) => (event: FormEvent) => { event.preventDefault(); handler(); };

  return <main className="view candidates-view">
    <Heading title={onboarding ? '첫 빙고판에 넣을 루틴' : '후보'} aside={groups && <span>모두 {count}개</span>} />
    {onboarding && <p className="candidates-intro">카테고리별로 기본 루틴을 넣어 뒀어요. 마음대로 고치고, 지우고, 더해 보세요.</p>}
    {error && <p role="alert" className="inline-error">{error}</p>}

    {groups === null ? <p className="small-empty muted">후보를 불러오는 중…</p> : <div className="category-list">
      {groups.map((group, index) => <section className="category-card" key={group.id} style={{ '--i': index } as CSSProperties} aria-label={group.name}>
        <header className="category-head">
          {renaming?.id === group.id
            ? <form className="inline-form" onSubmit={submit(() => { if (renaming.name.trim()) void act(`categories/${group.id}`, 'PATCH', { name: renaming.name }, () => setRenaming(null)); })}>
              <input className="input" aria-label="카테고리 이름" autoFocus value={renaming.name} maxLength={20}
                onChange={(event) => setRenaming({ ...renaming, name: event.target.value })} onKeyDown={escape(() => setRenaming(null))} />
              <button className="icon-button bare" type="submit" aria-label="이름 저장" disabled={busy || !renaming.name.trim()}><Check size={17} /></button>
              <button className="icon-button bare" type="button" aria-label="이름 바꾸기 취소" onClick={() => setRenaming(null)}><X size={17} /></button>
            </form>
            : <>
              <h2>{group.name}<span>{group.items.length}</span></h2>
              <button className="icon-button bare" type="button" aria-label={`${group.name} 이름 바꾸기`} disabled={busy} onClick={() => setRenaming({ id: group.id, name: group.name })}><Pencil size={15} /></button>
              <button className="icon-button bare danger" type="button" aria-label={`${group.name} 삭제`} disabled={busy} onClick={() => removeCategory(group)}><Trash2 size={15} /></button>
            </>}
        </header>

        <ul className="chip-list">
          {group.items.map((item) => <li key={item.id}>
            {editing?.id === item.id
              ? <form className="chip-editor" onSubmit={submit(() => {
                if (editing.title.trim()) void act(`candidates/${item.id}`, 'PATCH', { title: editing.title, categoryId: editing.categoryId }, () => setEditing(null));
              })}>
                <input className="input" aria-label="후보 이름 수정" autoFocus value={editing.title} maxLength={40}
                  onChange={(event) => setEditing({ ...editing, title: event.target.value })} onKeyDown={escape(() => setEditing(null))} />
                {groups.length > 1 && <select className="chip-select" aria-label="카테고리 옮기기" value={editing.categoryId} onChange={(event) => setEditing({ ...editing, categoryId: event.target.value })}>
                  {groups.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>}
                <button className="icon-button bare" type="submit" aria-label="수정 저장" disabled={busy || !editing.title.trim()}><Check size={16} /></button>
                <button className="icon-button bare" type="button" aria-label="수정 취소" onClick={() => setEditing(null)}><X size={16} /></button>
              </form>
              : <span className="candidate-chip">
                <button type="button" className="chip-label" disabled={busy} aria-label={`${item.title} 수정`} onClick={() => setEditing({ id: item.id, title: item.title, categoryId: group.id })}>{item.title}</button>
                <button type="button" className="chip-remove" disabled={busy} aria-label={`${item.title} 삭제`} onClick={() => void act(`candidates/${item.id}`, 'DELETE')}><X size={13} strokeWidth={2.4} /></button>
              </span>}
          </li>)}
          <li>
            {adding?.categoryId === group.id
              ? <form className="chip-editor" onSubmit={submit(() => {
                if (adding.title.trim()) void act('candidates', 'POST', { title: adding.title, categoryId: group.id }, () => setAdding({ categoryId: group.id, title: '' }));
              })}>
                <input className="input" aria-label={`${group.name}에 새 후보`} placeholder="새 루틴" autoFocus value={adding.title} maxLength={40}
                  onChange={(event) => setAdding({ ...adding, title: event.target.value })} onKeyDown={escape(() => setAdding(null))}
                  onBlur={() => { if (!adding.title.trim()) setAdding(null); }} />
                <button className="icon-button bare" type="submit" aria-label="후보 추가" disabled={busy || !adding.title.trim()}><Check size={16} /></button>
              </form>
              : <button type="button" className="chip-add" disabled={busy} onClick={() => setAdding({ categoryId: group.id, title: '' })}><Plus size={14} />추가</button>}
          </li>
        </ul>
      </section>)}

      {newCategory !== null
        ? <form className="category-card category-new" onSubmit={submit(() => { if (newCategory.trim()) void act('categories', 'POST', { name: newCategory }, () => setNewCategory(null)); })}>
          <input className="input" aria-label="새 카테고리 이름" placeholder="카테고리 이름 (예: 운동)" autoFocus value={newCategory} maxLength={20}
            onChange={(event) => setNewCategory(event.target.value)} onKeyDown={escape(() => setNewCategory(null))} />
          <button className="button primary" type="submit" disabled={busy || !newCategory.trim()}>만들기</button>
          <button className="button outline" type="button" onClick={() => setNewCategory(null)}>취소</button>
        </form>
        : <button type="button" className="category-add" disabled={busy} onClick={() => setNewCategory('')}><Plus size={16} />새 카테고리</button>}
    </div>}

    {onboarding && <div className="onboarding-actions">
      {count < 9 && <span className="muted">후보가 {9 - count}개 더 필요해요.</span>}
      <button className="button primary" disabled={busy || count < 9} onClick={() => void finish()}>첫 판 뽑으러 가기</button>
    </div>}
  </main>;
}
