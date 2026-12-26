'use client';

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

interface CricketAntiGravityStageProps {
  children: ReactNode;
  className?: string;
}

const MAX_OFFSET_PX = 8;

/**
 * GPU-only pointer-parallax stage strictly scoped to the hero/scoreboard header.
 * Sets `--gx` / `--gy` CSS variables on pointer move and resets smoothly on leave.
 * Completely disabled when `prefers-reduced-motion: reduce` is active.
 */
export function CricketAntiGravityStage({ children, className = '' }: CricketAntiGravityStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
      if (mq.matches && stageRef.current) {
        stageRef.current.style.setProperty('--gx', '0px');
        stageRef.current.style.setProperty('--gy', '0px');
      }
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => {
      mq.removeEventListener?.('change', sync);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reducedMotionRef.current || e.pointerType === 'touch') return;
    const el = stageRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const normX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const normY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const gx = Math.max(-MAX_OFFSET_PX, Math.min(MAX_OFFSET_PX, normX * MAX_OFFSET_PX));
    const gy = Math.max(-MAX_OFFSET_PX, Math.min(MAX_OFFSET_PX, normY * MAX_OFFSET_PX));

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      el.style.setProperty('--gx', `${gx.toFixed(2)}px`);
      el.style.setProperty('--gy', `${gy.toFixed(2)}px`);
    });
  };

  const handlePointerLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    el.style.setProperty('--gx', '0px');
    el.style.setProperty('--gy', '0px');
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ '--gx': '0px', '--gy': '0px' } as React.CSSProperties}
      className={`relative ${className}`}
    >
      {children}
    </div>
  );
}
