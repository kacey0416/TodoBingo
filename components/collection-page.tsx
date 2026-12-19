'use client';

import type { CSSProperties } from 'react';
import Image from 'next/image';
import { Check, Crown, Lock } from 'lucide-react';
import { sampleBoard } from '@/lib/board-poster';
import {
  backgroundItems, inkItems, isUnlocked, layoutItems, lookOf, progressToward, requirementLabel, stampItems,
  type Progress, type Requirement, type Style,
} from '@/lib/catalog';
import type { Snapshot } from '@/lib/model';
import { BoardView } from './board-view';
import { Heading } from './ui';
import styles from './collection-page.module.css';

function Condition({ requirement, progress }: { requirement: Requirement; progress: Progress }) {
  if (requirement.type === 'premium') return <span className={styles.condition}><span className={styles.rule}><Crown size={12} aria-hidden="true" />프리미엄</span></span>;
  const { current, goal } = progressToward(requirement, progress);
  return <span className={styles.condition}>
    <span className={styles.rule}><Lock size={11} aria-hidden="true" />{requirementLabel(requirement)}</span>
    <span className={styles.rule}>
      <span className={styles.meter} aria-hidden="true"><span style={{ transform: `scaleX(${current / goal})` }} /></span>
      <span className={styles.count}>{current}/{goal}</span>
    </span>
  </span>;
}

function Swatches<K extends 'ink' | 'background'>({ kind, items, style, progress, busy, onStyle }: {
  kind: K; items: readonly { id: Style[K]; name: string; color: string; requirement: Requirement }[];
  style: Style; progress: Progress; busy: boolean; onStyle: (change: Partial<Style>) => void;
}) {
  return <div className={styles.swatches}>
    {items.map(({ id, name, color, requirement }) => {
      const open = isUnlocked(requirement, progress);
      const chosen = style[kind] === id;
      return <button key={id} type="button" className={styles.swatch} aria-pressed={chosen} disabled={!open || busy}
        aria-label={open ? name : `${name}, 잠김: ${requirementLabel(requirement)}`}
        onClick={() => { if (!chosen) onStyle({ [kind]: id } as Partial<Style>); }}>
        <span className={styles.dot} style={{ '--swatch': color } as CSSProperties}>
          {chosen ? <Check size={16} strokeWidth={2.6} aria-hidden="true" /> : !open && <Lock size={13} aria-hidden="true" />}
        </span>
        <span className={styles.name}>{name}</span>
        {!open && <Condition requirement={requirement} progress={progress} />}
      </button>;
    })}
  </div>;
}

export function CollectionPage({ snapshot, busy, dev, onStyle, onPremium }: {
  snapshot: Snapshot; busy: boolean; dev: boolean; onStyle: (change: Partial<Style>) => void; onPremium: (premium: boolean) => void;
}) {
  const { style, progress } = snapshot;
  const look = lookOf(style);
  const date = snapshot.today?.date ?? new Date(snapshot.serverNow).toISOString().slice(0, 10);
  // Thumbnails drop the text, which cannot be read at this size anyway.
  const sample = sampleBoard(date, 3);
  const thumbnail = { ...sample, cells: sample.cells.map((cell) => ({ ...cell, title: '' })) };
  const openStamps = stampItems.filter(({ requirement }) => isUnlocked(requirement, progress)).length;

  return <main className={`view ${styles.page}`}>
    <Heading title="꾸미기" />
    <dl className={styles.stats} aria-label="해금 진행">
      <div><dt>누적 빙고</dt><dd>{progress.lines}<small>줄</small></dd></div>
      <div><dt>최고 연속</dt><dd>{progress.bestStreak}<small>일</small></dd></div>
      <div><dt>프리미엄</dt><dd className={styles.plan}>{progress.premium ? '사용 중' : '꺼짐'}</dd></div>
    </dl>
    {dev && <button type="button" className="dev-reset" disabled={busy} onClick={() => onPremium(!progress.premium)}>
      <span>DEV</span>프리미엄 {progress.premium ? '끄기' : '켜기'}
    </button>}

    <div className={styles.layout}>
      <div className={styles.preview} aria-label="지금 고른 빙고판 미리보기" role="img">
        <BoardView board={sampleBoard(date, 4)} look={look} />
      </div>

      <div className={styles.sections}>
        <section aria-labelledby="stamps-heading">
          <div className={styles.title}><h2 id="stamps-heading">도장</h2><span>{openStamps} / {stampItems.length}</span></div>
          <p className={styles.note}>열린 도장은 판 아래 도장 트레이에서 골라 찍어요. 빙고 줄과 연속 기록은 판이 마감된 다음 날 반영돼요.</p>
          <ul className={styles.stamps}>
            {stampItems.map(({ id, name, photo, requirement }) => {
              const open = isUnlocked(requirement, progress);
              return <li key={id} className={styles.stamp} data-open={open || undefined}>
                <Image src={photo} alt="" width={64} height={96} draggable={false} />
                <strong>{name}</strong>
                {open ? <span className={styles.ready}>사용 가능</span> : <Condition requirement={requirement} progress={progress} />}
              </li>;
            })}
          </ul>
        </section>

        <section aria-labelledby="ink-heading">
          <div className={styles.title}><h2 id="ink-heading">도장 색</h2></div>
          <Swatches kind="ink" items={inkItems} style={style} progress={progress} busy={busy} onStyle={onStyle} />
        </section>

        <section aria-labelledby="layout-heading">
          <div className={styles.title}><h2 id="layout-heading">빙고판 디자인</h2></div>
          <div className={styles.layouts}>
            {layoutItems.map(({ id, name, requirement }) => {
              const open = isUnlocked(requirement, progress);
              const chosen = style.layout === id;
              return <button key={id} type="button" className={styles.layoutCard} aria-pressed={chosen} disabled={!open || busy}
                onClick={() => { if (!chosen) onStyle({ layout: id }); }}>
                <span className={styles.thumb} aria-hidden="true"><BoardView board={thumbnail} look={{ ...look, layout: id }} /></span>
                <span className={styles.name}>{chosen && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}{name}</span>
                {!open && <Condition requirement={requirement} progress={progress} />}
              </button>;
            })}
            <div className={styles.soon} aria-label="새 디자인 준비 중">새 디자인<br />준비 중</div>
          </div>
        </section>

        <section aria-labelledby="background-heading">
          <div className={styles.title}><h2 id="background-heading">빙고판 색</h2></div>
          <Swatches kind="background" items={backgroundItems} style={style} progress={progress} busy={busy} onStyle={onStyle} />
        </section>
      </div>
    </div>
  </main>;
}
