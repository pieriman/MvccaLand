import React, { useRef, useState } from 'react';

interface Props {
  onChange: (steer: number, throttle: number) => void;
}

export const Joypad: React.FC<Props> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const activePointerId = useRef<number | null>(null);
  const maxR = 36;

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
    onChange(dx / maxR, -dy / maxR);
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
      className="joypad-round relative w-28 h-28 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing pointer-events-auto bg-[#FAF7F0]/75 dark:bg-[#1A1D2B]/75 border-2 border-[#181818] dark:border-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]"
    >
      <div className="joypad-round absolute inset-2.5 border border-dashed border-[#181818]/45 dark:border-[#FAF7F0]/45 pointer-events-none" />
      <div className="joypad-round absolute w-2 h-2 bg-[#181818]/25 dark:bg-[#FAF7F0]/25 pointer-events-none" />
      <div
        className="joypad-round w-10 h-10 bg-[#FF48B0] border-2 border-[#181818] shadow-[2px_2px_0_#181818] pointer-events-none"
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </div>
  );
};
