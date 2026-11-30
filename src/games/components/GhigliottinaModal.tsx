import React, { useMemo, useState } from 'react';
import { Check, Coins, Sparkles, X } from 'lucide-react';
import { GhigliottinaRound, ThemeStyle } from '../../types/config';
import {
  GHIGLIOTTINA_START_PRIZE,
  buildGhigliottinaPairChoice,
  checkGhigliottinaSolution,
  ghigliottinaPrizeToCoins,
  halveGhigliottinaPrize,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  rounds: GhigliottinaRound[];
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

export const GhigliottinaModal: React.FC<Props> = ({
  themeStyle,
  rounds,
  onAddCoins,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const [roundIdx, setRoundIdx] = useState(0);
  const round = rounds[roundIdx] || rounds[0];

  // Build randomized left/right pairs once per round
  const randomizedRows = useMemo(
    () => round.pairs.slice(0, 5).map((pair) => buildGhigliottinaPairChoice(pair)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roundIdx, round]
  );

  const [stepIdx, setStepIdx] = useState(0);
  const [prize, setPrize] = useState(GHIGLIOTTINA_START_PRIZE);
  const [halvedFlash, setHalvedFlash] = useState(false);
  const [revealedClues, setRevealedClues] = useState<{ word: string; wasRight: boolean }[]>([]);
  const [stepFeedback, setStepFeedback] = useState<string | null>(null);

  const [guess, setGuess] = useState('');
  const [status, setStatus] = useState<'pairs' | 'final' | 'won' | 'wrong'>('pairs');
  const [coinsAwarded, setCoinsAwarded] = useState(0);

  const totalSteps = randomizedRows.length;
  const currentRow = randomizedRows[stepIdx];

  const handleChooseOption = (sideIdx: 0 | 1) => {
    if (status !== 'pairs' || !currentRow) return;
    const isCorrect = sideIdx === currentRow.correctIndex;

    let nextPrize = prize;
    if (isCorrect) {
      audioSynth.playTone(540 + stepIdx * 55, 0.1, 'triangle', 0.09);
      setStepFeedback(`Esatto! "${currentRow.correctWord}" confermata.`);
    } else {
      nextPrize = halveGhigliottinaPrize(prize);
      setPrize(nextPrize);
      setHalvedFlash(true);
      window.setTimeout(() => setHalvedFlash(false), 650);
      audioSynth.playGhigliottinaHalf();
      setStepFeedback(`Dimezzato! La parola giusta era "${currentRow.correctWord}".`);
    }

    const nextRevealed = [
      ...revealedClues,
      { word: currentRow.correctWord, wasRight: isCorrect },
    ];
    setRevealedClues(nextRevealed);

    if (stepIdx + 1 >= totalSteps) {
      setStatus('final');
    } else {
      setStepIdx((i) => i + 1);
    }
  };

  const handleCheckFinal = (e: React.FormEvent) => {
    e.preventDefault();
    if (status !== 'final' && status !== 'wrong') return;
    if (checkGhigliottinaSolution(round, guess)) {
      const rewardCoins = ghigliottinaPrizeToCoins(prize);
      setCoinsAwarded(rewardCoins);
      setStatus('won');
      onAddCoins(rewardCoins);
      audioSynth.playFanfare();
      audioSynth.playCoinClink(1.2);
    } else {
      setStatus('wrong');
      audioSynth.playGhigliottinaHalf();
    }
  };

  const handleNextRound = () => {
    const nextIdx = (roundIdx + 1) % rounds.length;
    setRoundIdx(nextIdx);
    setStepIdx(0);
    setPrize(GHIGLIOTTINA_START_PRIZE);
    setRevealedClues([]);
    setStepFeedback(null);
    setGuess('');
    setCoinsAwarded(0);
    setStatus('pairs');
  };

  const formattedPrize = String(prize).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const potentialCoins = ghigliottinaPrizeToCoins(prize);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="La Ghigliottina MVCCA"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-xl p-6 max-h-[92vh] overflow-y-auto`}
      >
        <div
          className={`flex items-start justify-between gap-4 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
              }`}
            >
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

        {/* Montepremi Bar */}
        <div
          data-testid="ghigliottina-prize-banner"
          className={`mt-4 px-4 py-3 flex flex-wrap items-center justify-between gap-2 transition-transform ${
            halvedFlash ? 'scale-[1.03]' : ''
          } ${
            isRiso
              ? `border-2 border-[#181818] ${
                  halvedFlash ? 'bg-[#E85D4A] text-[#FAF7F0]' : 'bg-[#FFB511] text-[#181818]'
                }`
              : `rounded-2xl ${
                  halvedFlash ? 'bg-[#E85D4A] text-white' : 'bg-[#FFB511] text-[#1E242E] shadow-sm'
                }`
          }`}
        >
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Montepremi in palio
            </div>
            <div className="text-2xl font-black tabular-nums leading-none mt-0.5">
              {formattedPrize} pt
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Premio finale
            </div>
            <div className="text-base font-extrabold tabular-nums flex items-center justify-end gap-1">
              <Coins className="h-4 w-4" />
              <span>+{potentialCoins} Monete</span>
            </div>
          </div>
        </div>

        {/* Progress Revealed Clues */}
        {revealedClues.length > 0 && (
          <div className="mt-4">
            <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-70 mb-1.5">
              Indizi ricostruiti ({revealedClues.length}/{totalSteps})
            </div>
            <div className="grid grid-cols-5 gap-1.5" data-testid="ghigliottina-clues-row">
              {revealedClues.map((clue, idx) => (
                <div
                  key={idx}
                  className={`px-2 py-2 text-center text-[11px] font-extrabold truncate ${
                    isRiso
                      ? `border-2 border-[#181818] ${
                          clue.wasRight
                            ? 'bg-[#4DB870] text-[#181818]'
                            : 'bg-[#E85D4A]/20 text-[#181818]'
                        }`
                      : `rounded-xl border ${
                          clue.wasRight
                            ? 'border-[#4DB870] bg-[#4DB870]/25 text-[#1E242E]'
                            : 'border-[#E85D4A]/60 bg-[#E85D4A]/12 text-[#1E242E]'
                        }`
                  }`}
                >
                  {clue.word}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step-by-Step Single Pair Reveal */}
        {status === 'pairs' && currentRow && (
          <div className="mt-5" data-testid="ghigliottina-active-pair">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider mb-2">
              <span className={isRiso ? 'text-[#0078BF]' : 'text-[#E85D4A]'}>
                Coppia {stepIdx + 1} di {totalSteps}
              </span>
              <span className="opacity-70">Scegli la parola giusta o dimezzi!</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {currentRow.options.map((word, sideIdx) => (
                <button
                  key={`${stepIdx}-${sideIdx}`}
                  type="button"
                  data-testid={`ghigliottina-choice-${sideIdx}`}
                  onClick={() => handleChooseOption(sideIdx as 0 | 1)}
                  className={`py-5 px-4 text-lg font-black tracking-wide transition-transform cursor-pointer hover:-translate-y-0.5 ${
                    isRiso
                      ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[4px_4px_0_#FF48B0] hover:bg-[#FF48B0] hover:text-[#FAF7F0]'
                      : 'rounded-2xl border border-black/15 bg-white text-[#1E242E] shadow-md hover:bg-[#E85D4A] hover:text-white'
                  }`}
                >
                  {word}
                </button>
              ))}
            </div>

            {stepFeedback && (
              <p className="mt-3 text-xs font-extrabold text-center opacity-85">
                {stepFeedback}
              </p>
            )}
          </div>
        )}

        {/* Final Word Phase */}
        {(status === 'final' || status === 'wrong' || status === 'won') && (
          <div className="mt-4">
            <p
              className={`text-xs font-extrabold mb-2 ${
                isRiso ? 'text-[#0078BF] dark:text-[#66C2FF]' : 'text-[#3B8BC4]'
              }`}
            >
              💡 Indizio redazione: {round.hint}
            </p>

            {status !== 'won' && (
              <form onSubmit={handleCheckFinal} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={guess}
                  onChange={(e) => {
                    setGuess(e.target.value);
                    if (status === 'wrong') setStatus('final');
                  }}
                  placeholder="Scrivi la parola finale..."
                  aria-label="Parola finale Ghigliottina"
                  className={`flex-1 min-w-[180px] bg-white dark:bg-[#12141E] px-3 py-2.5 text-sm font-extrabold uppercase focus:outline-none ${
                    isRiso
                      ? 'border-2 border-[#181818] dark:border-[#FAF7F0]'
                      : 'rounded-xl border border-black/20'
                  }`}
                />
                <button
                  type="submit"
                  data-testid="ghigliottina-submit-final"
                  className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold flex items-center gap-2 whitespace-nowrap"
                >
                  <Check className="h-4 w-4" /> Verifica
                </button>
              </form>
            )}
          </div>
        )}

        {status === 'won' && (
          <div
            className={`mt-4 p-4 flex flex-wrap items-center justify-between gap-3 ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#4DB870] text-[#181818]'
                : 'rounded-2xl bg-[#4DB870] text-[#181818] shadow-md'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Sparkles className="h-5 w-5 shrink-0" />
              <span>
                ESATTO! La parola è {round.solution} (+{coinsAwarded} 🪙)!
              </span>
            </div>
            <button
              type="button"
              onClick={handleNextRound}
              className="riso-btn px-3.5 py-1.5 text-xs font-extrabold whitespace-nowrap"
            >
              Prossimo Round
            </button>
          </div>
        )}

        {status === 'wrong' && (
          <div
            className={`mt-3 p-3 text-sm font-bold ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#E85D4A] text-[#FAF7F0]'
                : 'rounded-xl bg-[#E85D4A] text-white'
            }`}
          >
            Fuori registro! Riprova osservando tutti e 5 gli indizi sopra.
          </div>
        )}
      </div>
    </div>
  );
};
