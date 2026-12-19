'use client';

import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { eraserDuration, eraserStrokes } from '@/lib/eraser';
import type { Cell } from '@/lib/model';
import styles from './board-poster.module.css';

export type ErasingStamp = {
  date: string;
  index: number;
  cell: Cell;
  phase: 'pending' | 'rubbing';
};

export function EraseInk({ placement, color, onComplete }: {
  placement: CSSProperties; color: string; onComplete: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef<{ canvas: HTMLCanvasElement; color: string; start: number; progress: number[] } | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) { onComplete(); return; }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) { onComplete(); return; }

    const side = canvas.width;
    // Keep the rubbed surface if React restarts the effect on the same canvas.
    if (progressRef.current?.canvas !== canvas || progressRef.current.color !== color) {
      context.globalCompositeOperation = 'source-over';
      context.clearRect(0, 0, side, side);
      canvas.style.opacity = '1';
      context.fillStyle = color;
      context.fillRect(0, 0, side, side);
      progressRef.current = { canvas, color, start: performance.now(), progress: eraserStrokes.map(() => 0) };
    }
    const brush = document.createElement('canvas');
    brush.width = 80;
    brush.height = 120;
    const brushContext = brush.getContext('2d');
    if (!brushContext) { onComplete(); return; }
    const pixels = brushContext.createImageData(brush.width, brush.height);
    // A solid contact patch with a porous fringe leaves rubbed, uneven edges.
    for (let y = 0; y < brush.height; y++) for (let x = 0; x < brush.width; x++) {
      const radius = Math.hypot((x + .5) / 40 - 1, (y + .5) / 60 - 1);
      const edge = Math.max(0, Math.min(1, (1 - radius) / .25));
      pixels.data[(y * brush.width + x) * 4 + 3] = Math.round(255 * edge * (edge === 1 ? 1 : .35 + Math.random() * .65));
    }
    brushContext.putImageData(pixels, 0, 0);
    context.globalCompositeOperation = 'destination-out';

    const { progress, start } = progressRef.current;
    let frame = 0, completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      onComplete();
    };
    const render = (now: number) => {
      const elapsed = (now - start) / 1000;
      for (const [index, stroke] of eraserStrokes.entries()) {
        if (elapsed < stroke.start) continue;
        const next = Math.min(1, (elapsed - stroke.start) / stroke.length);
        const direction = index % 2 ? -1 : 1;
        const point = (p: number) => ({
          x: direction === 1 ? -.18 + p * 1.36 : 1.18 - p * 1.36,
          y: stroke.y + Math.sin(p * Math.PI) * .018 * direction,
        });
        // Interpolate skipped frames, so fast strokes never leave holes in the trail.
        const previous = progress[index];
        const steps = Math.ceil((next - previous) * 136);
        for (let step = 1; step <= steps; step++) {
          const p = point(previous + (next - previous) * step / steps);
          context.drawImage(brush, (p.x - .12) * side, (p.y - .2) * side, side * .24, side * .4);
        }
        progress[index] = next;
      }
      // Let the last traces lift away after the final pass.
      canvas.style.opacity = String(Math.max(0, Math.min(1, (eraserDuration - elapsed) / .055)));
      if (elapsed >= eraserDuration) { finish(); return; }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    const preferenceChanged = () => { if (reducedMotion.matches) finish(); };
    reducedMotion.addEventListener('change', preferenceChanged);
    return () => {
      completed = true;
      cancelAnimationFrame(frame);
      reducedMotion.removeEventListener('change', preferenceChanged);
    };
  }, [color, onComplete]);

  return <span className={styles.stamp} style={{ ...placement, backgroundColor: 'transparent' }} data-erasing="true">
    <canvas ref={canvasRef} className={styles.eraseCanvas} width={384} height={384} />
  </span>;
}
