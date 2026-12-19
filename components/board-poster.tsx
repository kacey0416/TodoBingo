import type { CSSProperties } from 'react';
import { defaultBoardColors, paperGrain, posterCellFont, posterDate, posterGeometry, posterPalette, posterTitleFont, stampImpression, stampPigments, stampSize } from '@/lib/board-poster';
import { displayDate } from '@/lib/client';
import type { Board, BoardColors } from '@/lib/model';
import styles from './board-poster.module.css';
import { EraseInk, type ErasingStamp } from './erase-ink';

export function BoardPoster({ board, colors = defaultBoardColors, onCheck, disabled, erasing, onEraseComplete }: {
  board: Board;
  colors?: BoardColors;
  onCheck?: (index: number, checked: boolean) => void;
  disabled?: boolean;
  erasing?: ErasingStamp | null;
  onEraseComplete?: () => void;
}) {
  const palette = posterPalette(colors);
  const pigments = stampPigments(colors.stamp, palette.label);
  const style = {
    '--poster-background': colors.background,
    '--poster-stamp-size': `${stampSize * 100}%`,
    '--poster-paper': palette.paper,
    '--poster-heading': palette.heading,
    '--poster-ink': palette.label,
    '--poster-inset': `${posterGeometry.inset * 100}cqi`,
    '--poster-header': `${posterGeometry.header * 100}cqi`,
    '--poster-footer': `${posterGeometry.footer * 100}cqi`,
    '--poster-gap': `${posterGeometry.gap * 100}cqi`,
    '--poster-title-font': posterTitleFont,
    '--poster-cell-font': posterCellFont,
    '--poster-grain': `url("${paperGrain}")`,
    '--poster-size': board.size,
  } as CSSProperties;

  return <div className={styles.poster} style={style}>
    <div className={styles.sheet}>
      <header className={styles.masthead}>
        <h2 className={styles.title} aria-label="BINGO">{'BINGO'.split('').map((letter) => <span aria-hidden="true" key={letter}>{letter}</span>)}</h2>
        <time className={styles.date} dateTime={board.date} aria-label={displayDate(board.date)}>{posterDate(board.date)}</time>
      </header>
      <div className={styles.grid} role="group" aria-label={`${board.size}×${board.size} 빙고판`} data-size={board.size}>
        {board.cells.map((cell, index) => {
          const common = {
            className: styles.cell,
            'data-checked': cell.checked || undefined,
            title: cell.title,
          };
          const label = <span className={styles.label}>{cell.title}</span>;
          return onCheck
            ? <button key={index} {...common} type="button" disabled={disabled} aria-pressed={cell.checked} onClick={() => onCheck(index, !cell.checked)}>{label}</button>
            : <div key={index} {...common}>{label}{cell.checked && <span className={styles.srOnly}> 달성</span>}</div>;
        })}
        <div className={styles.stamps} aria-hidden="true">
          {board.cells.map((cell, index) => {
            const removal = erasing?.date === board.date && erasing.index === index ? erasing : null;
            if (!cell.checked && !removal) return null;
            const { x, y, angle, mask, strength, tone, scale } = stampImpression(index, removal?.cell ?? cell, board.size);
            const pigment = pigments[tone];
            const placement = {
              gridColumn: index % board.size + 1,
              gridRow: Math.floor(index / board.size) + 1,
              transform: `translate(${x * 100}%, ${y * 100}%) rotate(${angle}deg) scale(${scale})`,
              opacity: pigment.opacity * strength,
              backgroundColor: pigment.color,
              '--stamp-mask': `url("${mask}")`,
            } as CSSProperties;
            return removal?.phase === 'rubbing' && onEraseComplete
              ? <EraseInk key={index} placement={placement} color={pigment.color} onComplete={onEraseComplete} />
              : <span key={index} className={styles.stamp} style={placement} />;
          })}
        </div>
      </div>
    </div>
  </div>;
}
