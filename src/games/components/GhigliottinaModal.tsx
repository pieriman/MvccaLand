import React, { useState } from 'react';
import { X, Check, Sparkles } from 'lucide-react';
import { GhigliottinaRound } from '../../types/config';
import { checkGhigliottinaSolution } from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  rounds: GhigliottinaRound[];
  onClose: () => void;
}

export const GhigliottinaModal: React.FC<Props> = ({ rounds, onClose }) => {
  const [roundIdx, setRoundIdx] = useState(0);
  const round = rounds[roundIdx] || rounds[0];
  const [chosen, setChosen] = useState<(number | null)[]>(() => round.pairs.map(() => null));
  const [guess, setGuess] = useState('');
  const [status, setStatus] = useState<'playing' | 'won' | 'wrong'>('playing');

  const handleSelectPair = (rowIdx: number, side: number) => {
    const next = [...chosen];
    next[rowIdx] = side;
    setChosen(next);
    audioSynth.playTone(460 + rowIdx * 40, 0.08, 'triangle');
  };

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (checkGhigliottinaSolution(round, guess)) {
      setStatus('won');
      audioSynth.playFanfare();
    } else {
      setStatus('wrong');
      audioSynth.playTone(180, 0.16, 'sawtooth');
    }
  };

  const handleNextRound = () => {
    const nextIdx = (roundIdx + 1) % rounds.length;
    setRoundIdx(nextIdx);
    setChosen(rounds[nextIdx].pairs.map(() => null));
    setGuess('');
    setStatus('playing');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="La Ghigliottina MVCCA"
        className="riso-box w-full max-w-xl p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
              LUNA PARK CHIUSI · ROUND {roundIdx + 1}/{rounds.length}
            </p>
            <h2 className="text-2xl font-extrabold">La Ghigliottina MVCCA</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Ghigliottina"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm opacity-85">
          Seleziona la parola giusta in ciascuna delle 5 coppie per ricostruire gli indizi, poi scrivi la parola segreta finale.
        </p>

        <div className="mt-4 space-y-2">
          {round.pairs.map(([left, right], idx) => (
            <div key={idx} className="grid grid-cols-2 gap-3">
              {[left, right].map((word, side) => {
                const isSelected = chosen[idx] === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => handleSelectPair(idx, side)}
                    className={`border-2 border-[#181818] dark:border-[#FAF7F0] px-3 py-2 text-sm font-extrabold transition-transform cursor-pointer ${
                      isSelected
                        ? 'bg-[#FF48B0] text-[#FAF7F0] shadow-[3px_3px_0_#181818]'
                        : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0] hover:bg-[#FFB511]/25'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs font-semibold text-[#0078BF] dark:text-[#66C2FF]">
          Indizio redazione: {round.hint}
        </p>

        <form onSubmit={handleCheck} className="mt-4 flex flex-wrap gap-2">
          <input
            type="text"
            value={guess}
            onChange={(e) => {
              setGuess(e.target.value);
              if (status === 'wrong') setStatus('playing');
            }}
            placeholder="Scrivi la parola finale..."
            aria-label="Parola finale Ghigliottina"
            className="flex-1 min-w-[180px] border-2 border-[#181818] dark:border-[#FAF7F0] bg-white dark:bg-[#12141E] px-3 py-2 text-sm font-bold uppercase focus:outline-none"
          />
          <button
            type="submit"
            className="riso-btn-pink px-5 py-2 text-sm font-extrabold flex items-center gap-2 whitespace-nowrap"
          >
            <Check className="h-4 w-4" /> Verifica
          </button>
        </form>

        {status === 'won' && (
          <div className="mt-4 border-2 border-[#181818] bg-[#4DB870] text-[#181818] p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Sparkles className="h-5 w-5" />
              <span>ESATTO! La parola è {round.solution}.</span>
            </div>
            <button
              type="button"
              onClick={handleNextRound}
              className="riso-btn px-3 py-1 text-xs font-extrabold whitespace-nowrap"
            >
              Prossimo Round
            </button>
          </div>
        )}

        {status === 'wrong' && (
          <div className="mt-4 border-2 border-[#181818] bg-[#E85D4A] text-[#FAF7F0] p-3 text-sm font-bold">
            Fuori registro! Riprova leggendo gli indizi.
          </div>
        )}
      </div>
    </div>
  );
};
