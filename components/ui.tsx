'use client';

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

export function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>빙고데이</span></div>;
}

export function Heading({ title, aside }: { title: string; aside?: ReactNode }) {
  return <header className="page-heading"><h1>{title}</h1>{aside && <div className="page-heading-aside">{aside}</div>}</header>;
}

export function message(error: unknown) { return error instanceof Error ? error.message : '잠시 문제가 생겼어요. 다시 시도해 주세요.'; }

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pointer-following 3D tilt with a soft light sheen. Wraps content without touching it. */
export function Tilt({ children, className = '', max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || reducedMotion()) return;
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    node.style.setProperty('--rx', `${(.5 - y) * max}deg`);
    node.style.setProperty('--ry', `${(x - .5) * max}deg`);
    node.style.setProperty('--gx', `${x * 100}%`);
    node.style.setProperty('--gy', `${y * 100}%`);
    node.dataset.active = 'true';
  }
  function leave() {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty('--rx', '0deg');
    node.style.setProperty('--ry', '0deg');
    delete node.dataset.active;
  }
  return <div ref={ref} className={`tilt ${className}`} onPointerMove={move} onPointerLeave={leave}>
    <div className="tilt-inner">{children}<span className="tilt-sheen" aria-hidden="true" /></div>
  </div>;
}

/** Animates numeric changes. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reducedMotion() || from.current === value) { from.current = value; setShown(value); return; }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(origin + (value - origin) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className="count">{shown}</span>;
}

/** Positions a sliding indicator under the element marked aria-current / aria-pressed inside the container. */
export function useIndicator<T extends HTMLElement>(selector: string, deps: unknown[]) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    const place = () => {
      const active = container.querySelector<HTMLElement>(selector);
      if (!active) { container.style.setProperty('--ind-w', '0px'); return; }
      container.style.setProperty('--ind-x', `${active.offsetLeft}px`);
      container.style.setProperty('--ind-y', `${active.offsetTop}px`);
      container.style.setProperty('--ind-w', `${active.offsetWidth}px`);
      container.style.setProperty('--ind-h', `${active.offsetHeight}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
