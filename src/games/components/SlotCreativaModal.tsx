import React, { useEffect, useRef, useState } from 'react';
import { Coins, X } from 'lucide-react';
import { ThemeStyle } from '../../types/config';
import {
  SLOT_SPIN_COST,
  SLOT_SYMBOLS,
  SlotOutcome,
  evaluateSlotOutcome,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  coins: number;
  onSpendCoins: (amount: number) => boolean;
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

interface CoinDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  color: string;
}

export const SlotCreativaModal: React.FC<Props> = ({
  themeStyle,
  coins,
  onSpendCoins,
  onAddCoins,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const [reels, setReels] = useState<[number, number, number]>([0, 1, 2]);
  const [reelLocked, setReelLocked] = useState<[boolean, boolean, boolean]>([true, true, true]);
  const [spinning, setSpinning] = useState(false);
  const [outcome, setOutcome] = useState<SlotOutcome | null>(null);
  const [leverPull01, setLeverPull01] = useState(0);

  const leverTrackRef = useRef<HTMLDivElement | null>(null);
  const draggingLeverRef = useRef(false);
  const dragStartYRef = useRef(0);
  const triggeredThisDragRef = useRef(false);

  const rainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rainDropsRef = useRef<CoinDrop[]>([]);

  const spawnCoinRain = (count: number) => {
    const canvas = rainCanvasRef.current;
    const w = canvas?.width || 560;
    const colors = ['#FFB511', '#FFD24C', '#FF48B0', '#0078BF'];
    const spawned: CoinDrop[] = [];
    for (let i = 0; i < count; i++) {
      spawned.push({
        x: 30 + Math.random() * (w - 60),
        y: -20 - Math.random() * 180,
        vx: (Math.random() - 0.5) * 140,
        vy: 80 + Math.random() * 200,
        r: 9 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8,
        color: colors[i % colors.length],
      });
    }
    rainDropsRef.current = [...rainDropsRef.current, ...spawned];

    const bursts = Math.min(8, Math.max(2, Math.floor(count / 8)));
    for (let b = 0; b < bursts; b++) {
      window.setTimeout(() => audioSynth.playCoinClink(1.1), b * 95);
    }
  };

  useEffect(() => {
    const canvas = rainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    const render = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const drops = rainDropsRef.current;
      if (drops.length > 0) {
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i];
          d.vy += 880 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.rot += d.vrot * dt;

          if (d.y > canvas.height - d.r - 4 && d.vy > 0) {
            d.y = canvas.height - d.r - 4;
            d.vy *= -0.52;
            d.vx *= 0.82;
          }

          if (d.y > canvas.height + 40 || (Math.abs(d.vy) < 12 && d.y >= canvas.height - d.r - 6)) {
            drops.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.scale(Math.max(0.25, Math.abs(Math.cos(d.rot))), 1);
          ctx.beginPath();
          ctx.arc(0, 0, d.r, 0, Math.PI * 2);
          ctx.fillStyle = d.color;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#181818';
          ctx.stroke();
          ctx.fillStyle = '#181818';
          ctx.font = '900 9px "PP Mori", Manrope, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('M', 0, 0.5);
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const startSpin = () => {
    if (spinning || coins < SLOT_SPIN_COST) return;
    if (!onSpendCoins(SLOT_SPIN_COST)) return;

    setSpinning(true);
    setOutcome(null);
    setReelLocked([false, false, false]);
    setLeverPull01(1);
    audioSynth.playLeverPull();
    window.setTimeout(() => setLeverPull01(0), 260);

    const targets: [number, number, number] = [
      Math.floor(Math.random() * SLOT_SYMBOLS.length),
      Math.floor(Math.random() * SLOT_SYMBOLS.length),
      Math.floor(Math.random() * SLOT_SYMBOLS.length),
    ];

    let ticks = 0;
    const interval = window.setInterval(() => {
      ticks++;
      const lock0 = ticks >= 9;
      const lock1 = ticks >= 14;
      const lock2 = ticks >= 19;

      if (ticks === 9) audioSynth.playReelLock(0);
      else if (ticks === 14) audioSynth.playReelLock(1);
      else if (ticks === 19) audioSynth.playReelLock(2);
      else audioSynth.playReelTick();

      setReelLocked([lock0, lock1, lock2]);
      setReels([
        lock0 ? targets[0] : Math.floor(Math.random() * SLOT_SYMBOLS.length),
        lock1 ? targets[1] : Math.floor(Math.random() * SLOT_SYMBOLS.length),
        lock2 ? targets[2] : Math.floor(Math.random() * SLOT_SYMBOLS.length),
      ]);

      if (lock2) {
        window.clearInterval(interval);
        setSpinning(false);
        const res = evaluateSlotOutcome([
          SLOT_SYMBOLS[targets[0]].id,
          SLOT_SYMBOLS[targets[1]].id,
          SLOT_SYMBOLS[targets[2]].id,
        ]);
        setOutcome(res);
        if (res.won && res.coinsWon > 0) {
          onAddCoins(res.coinsWon);
          spawnCoinRain(Math.min(65, Math.max(14, res.coinsWon)));
          if (res.jackpot) audioSynth.playFanfare();
        } else {
          audioSynth.playTone(185, 0.16, 'sawtooth');
        }
      }
    }, 78);
  };

  const handleLeverPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (spinning || coins < SLOT_SPIN_COST) return;
    draggingLeverRef.current = true;
    triggeredThisDragRef.current = false;
    dragStartYRef.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLeverPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingLeverRef.current || triggeredThisDragRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartYRef.current);
    const ratio = Math.min(1, dy / 76);
    setLeverPull01(ratio);
    if (ratio >= 0.72) {
      triggeredThisDragRef.current = true;
      draggingLeverRef.current = false;
      startSpin();
    }
  };

  const handleLeverPointerUp = () => {
    if (!draggingLeverRef.current) return;
    draggingLeverRef.current = false;
    if (!triggeredThisDragRef.current) {
      // Short click also triggers lever pull cleanly!
      startSpin();
    }
    setLeverPull01(0);
  };

  const canAfford = coins >= SLOT_SPIN_COST;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Slot Machine Creativa"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} relative w-full max-w-lg p-6 overflow-hidden`}
      >
        {/* Coin Rain Overlay Canvas */}
        <canvas
          ref={rainCanvasRef}
          width={520}
          height={440}
          className="pointer-events-none absolute inset-0 w-full h-full z-20"
        />

        <div
          className={`relative z-10 flex items-start justify-between gap-4 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#E85D4A]">
              LUNA PARK · GIRO {SLOT_SPIN_COST} 🪙 · JACKPOT +150 🪙
            </p>
            <h2 className="text-2xl font-extrabold">Slot Machine Creativa</h2>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`px-2.5 py-1 text-xs font-extrabold flex items-center gap-1 tabular-nums ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                  : 'rounded-xl bg-[#FFB511] text-[#1E242E]'
              }`}
            >
              <Coins className="h-3.5 w-3.5" />
              <span>{coins} Monete</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Slot Machine"
              className="riso-btn px-3 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Slot Reels + Mechanical Side Lever */}
        <div className="relative z-10 mt-5 flex items-center gap-4">
          <div className="flex-1 grid grid-cols-3 gap-2.5">
            {reels.map((symIdx, idx) => {
              const sym = SLOT_SYMBOLS[symIdx];
              const locked = reelLocked[idx];
              return (
                <div
                  key={idx}
                  data-testid={`slot-reel-${idx}`}
                  className={`h-28 flex flex-col items-center justify-center text-white font-extrabold transition-transform ${
                    !locked ? 'scale-[0.97] opacity-90' : 'scale-100'
                  } ${
                    isRiso
                      ? 'border-2 border-[#181818] dark:border-[#FAF7F0] shadow-[3px_3px_0_#181818]'
                      : 'rounded-2xl border border-black/15 shadow-md'
                  }`}
                  style={{ backgroundColor: sym.color }}
                >
                  <span className="text-3xl leading-none">{sym.emoji}</span>
                  <span className="text-xs tracking-wider mt-1.5">{sym.label}</span>
                </div>
              );
            })}
          </div>

          {/* Interactive Mechanical Side Lever */}
          <div
            ref={leverTrackRef}
            className="w-12 h-32 flex flex-col items-center justify-start relative shrink-0"
          >
            <div
              className={`w-3.5 h-full bg-[#181818]/20 dark:bg-white/20 ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-full'
              }`}
            />
            <button
              type="button"
              data-testid="slot-lever-btn"
              aria-label="Tira o trascina la leva della Slot"
              disabled={spinning || !canAfford}
              onPointerDown={handleLeverPointerDown}
              onPointerMove={handleLeverPointerMove}
              onPointerUp={handleLeverPointerUp}
              onPointerCancel={handleLeverPointerUp}
              style={{ transform: `translateY(${leverPull01 * 76}px)` }}
              className={`absolute top-0 w-11 h-11 flex items-center justify-center font-black text-xs transition-transform touch-none ${
                canAfford && !spinning
                  ? 'bg-[#FF48B0] text-white cursor-grab active:cursor-grabbing'
                  : 'bg-neutral-400 text-neutral-700 cursor-not-allowed'
              } ${
                isRiso
                  ? 'border-2 border-[#181818] shadow-[2px_2px_0_#181818]'
                  : 'rounded-full shadow-lg border-2 border-white'
              }`}
            >
              LEVA
            </button>
          </div>
        </div>

        {/* Paytable */}
        <div
          className={`relative z-10 mt-4 px-3 py-2 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 ${
            isRiso
              ? 'border-2 border-[#181818]/30 bg-white/60 text-[#181818]'
              : 'rounded-xl bg-black/5 text-[#1E242E] dark:bg-white/10 dark:text-white'
          }`}
        >
          <span>Coppia: +5 🪙</span>
          <span>Coppia con 🅰️: +12 🪙</span>
          <span>Tris: +45 🪙</span>
          <span className="text-[#FF48B0] font-black">🐮🐮🐮 / 🅰️🅰️🅰️: +150 🪙</span>
        </div>

        {!canAfford && !spinning && (
          <div
            className={`relative z-10 mt-3 p-3 text-xs font-extrabold ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                : 'rounded-xl bg-[#FFB511] text-[#1E242E]'
            }`}
          >
            Servono almeno {SLOT_SPIN_COST} 🪙 per tirare la leva! Vinci monete a Ghigliottina, Ruota del Brief o Corsa delle Chianine.
          </div>
        )}

        {outcome && (
          <div
            data-testid="slot-outcome"
            className={`relative z-10 mt-4 p-3 ${
              isRiso ? 'border-2 border-[#181818]' : 'rounded-xl border border-black/15'
            } ${
              outcome.jackpot
                ? 'bg-[#FFB511] text-[#181818]'
                : outcome.won
                  ? 'bg-[#4DB870] text-[#181818]'
                  : 'bg-[#FAF7F0] text-[#181818]'
            }`}
          >
            <p className="text-sm font-black">{outcome.title}</p>
            <p className="text-xs mt-1 font-bold">{outcome.prize}</p>
          </div>
        )}

        <div className="relative z-10 mt-4 flex items-center justify-between gap-3">
          <span className="text-[11px] font-bold opacity-75">
            Trascina la leva verso il basso o premi il bottone
          </span>
          <button
            type="button"
            data-testid="slot-spin-btn"
            onClick={startSpin}
            disabled={spinning || !canAfford}
            className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold disabled:opacity-45"
          >
            {spinning ? 'Rulli in corsa...' : `Tira Leva (-${SLOT_SPIN_COST} 🪙)`}
          </button>
        </div>
      </div>
    </div>
  );
};
