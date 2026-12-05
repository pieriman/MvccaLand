import React, { useRef, useState } from 'react';
import { ThemeStyle } from '../types/config';
import { applySoftJoypadCurve } from '../world/controlCurves';

interface Props {
  themeStyle: ThemeStyle;
  onChange: (steer: number, throttle: number) => void;
}

export const Joypad: React.FC<Props> = ({ themeStyle, onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const activePointerId = useRef<number | null>(null);
  const maxR = 40;
  const isRiso = themeStyle === 'riso';

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    const curved = applySoftJoypadCurve(dx / maxR, -dy / maxR);
    onChange(curved.steer, curved.throttle);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    activePointerId.current = e.pointerId;
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerId.current = null;
    setDragging(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      data-testid="analog-joypad"
      aria-label="Joypad analogico 360 gradi"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={handlePointerUp}
      className={`joypad-round shrink-0 relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing pointer-events-auto ${
        isRiso
          ? 'bg-[#FAF7F0]/80 dark:bg-[#1A1D2B]/80 border-2 border-[#181818] dark:border-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]'
          : 'bg-[#1F2430]/55 backdrop-blur-md border border-white/30 shadow-[0_10px_26px_rgba(0,0,0,0.28)]'
      }`}
    >
      <div
        className={`joypad-round absolute inset-2.5 pointer-events-none ${
          isRiso
            ? 'border border-dashed border-[#181818]/45 dark:border-[#FAF7F0]/45'
            : 'border border-white/20'
        }`}
      />
      <div
        className={`joypad-round absolute w-2 h-2 pointer-events-none ${
          isRiso ? 'bg-[#181818]/25 dark:bg-[#FAF7F0]/25' : 'bg-white/35'
        }`}
      />
      <div
        className={`joypad-round w-10 h-10 pointer-events-none ${
          isRiso
            ? 'bg-[#FF48B0] border-2 border-[#181818] shadow-[2px_2px_0_#181818]'
            : 'bg-gradient-to-br from-[#FFB511] to-[#E85D4A] border border-white/65 shadow-[0_4px_12px_rgba(232,93,74,0.45)]'
        }`}
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </div>
  );
};
