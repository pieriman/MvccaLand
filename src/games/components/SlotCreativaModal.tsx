import React, { useState } from 'react';
import { X, Dices } from 'lucide-react';
import { SLOT_SYMBOLS, evaluateSlotOutcome } from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  onClose: () => void;
}

export const SlotCreativaModal: React.FC<Props> = ({ onClose }) => {
  const [reels, setReels] = useState<[number, number, number]>([0, 1, 2]);
  const [spinning, setSpinning] = useState(false);
  const [outcome, setOutcome] = useState<{ won: boolean; title: string; prize: string } | null>(null);

  const handlePull = () => {
    if (spinning) return;
    setSpinning(true);
    setOutcome(null);
    audioSynth.playTone(360, 0.1, 'square');

    let ticks = 0;
    const interval = window.setInterval(() => {
      ticks++;
      setReels([
        Math.floor(Math.random() * SLOT_SYMBOLS.length),
        Math.floor(Math.random() * SLOT_SYMBOLS.length),
        Math.floor(Math.random() * SLOT_SYMBOLS.length),
      ]);
      if (ticks >= 12) {
        window.clearInterval(interval);
        const final: [number, number, number] = [
          Math.floor(Math.random() * SLOT_SYMBOLS.length),
          Math.floor(Math.random() * SLOT_SYMBOLS.length),
          Math.floor(Math.random() * SLOT_SYMBOLS.length),
        ];
        setReels(final);
        setSpinning(false);
        const res = evaluateSlotOutcome([
          SLOT_SYMBOLS[final[0]].id.toUpperCase(),
          SLOT_SYMBOLS[final[1]].id.toUpperCase(),
          SLOT_SYMBOLS[final[2]].id.toUpperCase(),
        ]);
        setOutcome(res);
        if (res.won) audioSynth.playFanfare();
        else audioSynth.playTone(190, 0.16, 'sawtooth');
      }
    }, 85);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Slot Machine Creativa"
        className="riso-box w-full max-w-md p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#E85D4A]">
              LUNA PARK · PREMIO AGENZIA
            </p>
            <h2 className="text-2xl font-extrabold">Slot Machine Creativa</h2>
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

        <div className="mt-5 grid grid-cols-3 gap-3">
          {reels.map((symIdx, idx) => {
            const sym = SLOT_SYMBOLS[symIdx];
            return (
              <div
                key={idx}
                className="h-28 border-2 border-[#181818] dark:border-[#FAF7F0] flex flex-col items-center justify-center text-white font-extrabold shadow-[3px_3px_0_#181818]"
                style={{ backgroundColor: sym.color }}
              >
                <span className="text-xl tracking-wider">{sym.label}</span>
              </div>
            );
          })}
        </div>

        {outcome && (
          <div
            className={`mt-4 border-2 border-[#181818] p-3 ${
              outcome.won ? 'bg-[#4DB870] text-[#181818]' : 'bg-[#FAF7F0] text-[#181818]'
            }`}
          >
            <p className="text-sm font-extrabold">{outcome.title}</p>
            <p className="text-xs mt-1 font-semibold">{outcome.prize}</p>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={handlePull}
            disabled={spinning}
            className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold flex items-center gap-2 disabled:opacity-50"
          >
            <Dices className="h-4 w-4" />
            {spinning ? 'Stampa in corso...' : 'Tira la Leva'}
          </button>
        </div>
      </div>
    </div>
  );
};
