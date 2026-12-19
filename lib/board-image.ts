import type { Look } from './catalog';
import type { Board } from './model';
import { makeImage } from './share-image';

/** Renders a board to PNG in the chosen layout. Each layout in lib/catalog.ts gets a case here. */
export function boardImage(board: Board, look?: Look): Promise<Blob> {
  switch (look?.layout ?? 'classic') {
    case 'classic': return makeImage(board, look?.colors);
  }
}
