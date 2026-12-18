import type { ComponentProps } from 'react';
import type { Look } from '@/lib/catalog';
import { BoardPoster } from './board-poster';

type Props = Omit<ComponentProps<typeof BoardPoster>, 'colors'> & { look?: Look };

/** Draws a board in the chosen layout. Each layout in lib/catalog.ts gets a case here. */
export function BoardView({ look, ...props }: Props) {
  switch (look?.layout ?? 'classic') {
    case 'classic': return <BoardPoster {...props} colors={look?.colors} />;
  }
}
