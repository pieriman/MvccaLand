import React, { useEffect, useRef, useState } from 'react';
import { Coins, Flag, Shuffle, X } from 'lucide-react';
import { ThemeStyle } from '../../types/config';
import {
  CHIANINA_BET_COST,
  ChianinaCow,
  calculateChianinePayout,
  evaluateChianinaThrow,
  pickRandomChianine,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  coins: number;
  onSpendCoins: (amount: number) => boolean;
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

const CowGallopSvg: React.FC<{ color: string; gallopPhase: number }> = ({ color, gallopPhase }) => {
  const legSwing = Math.sin(gallopPhase) * 7;
  const headBob = Math.sin(gallopPhase * 2) * 1.4;
  return (
    <svg width="46" height="30" viewBox="0 0 46 30" className="shrink-0 overflow-visible">
      {/* Legs */}
      <line
        x1="12"
        y1="19"
        x2={10 + legSwing}
        y2="28"
        stroke="#181818"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <line
        x1="18"
        y1="19"
        x2={18 - legSwing * 0.7}
        y2="28"
        stroke="#181818"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <line
        x1="28"
        y1="19"
        x2={28 - legSwing}
        y2="28"
        stroke="#181818"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <line
        x1="33"
        y1="19"
        x2={34 + legSwing * 0.7}
        y2="28"
        stroke="#181818"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Chianina White Body */}
      <rect x="9" y="8" width="25" height="12" rx="4" fill="#FAF7F0" stroke="#181818" strokeWidth="2" />
      {/* Colored Racing Saddle */}
      <rect x="16" y="8" width="11" height="9" rx="2" fill={color} stroke="#181818" strokeWidth="1.5" />
      {/* Bobbing Head + Horns */}
      <g transform={`translate(0, ${headBob})`}>
        <rect x="31" y="5" width="11" height="9" rx="3" fill="#FAF7F0" stroke="#181818" strokeWidth="2" />
        <path d="M33 5 L30 1 M39 5 L42 1" stroke="#181818" strokeWidth="2" strokeLinecap="round" />
        <circle cx="38" cy="8.5" r="1.2" fill="#181818" />
        {/* Pink Clown Nose */}
        <circle cx="42.5" cy="10.5" r="2.2" fill="#FF48B0" stroke="#181818" strokeWidth="1" />
      </g>
    </svg>
  );
};

export const CorsaChianineModal: React.FC<Props> = ({
  themeStyle,
  coins,
  onSpendCoins,
  onAddCoins,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const [lineup, setLineup] = useState<ChianinaCow[]>(() => pickRandomChianine(5));
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [betPlaced, setBetPlaced] = useState<boolean>(false);
  const [raceStarted, setRaceStarted] = useState<boolean>(false);
  const [positions, setPositions] = useState<number[]>([0, 0, 0, 0, 0]);
  const [gallopPhase, setGallopPhase] = useState<number>(0);
  const [power, setPower] = useState<number>(0.5);
  const [lastResult, setLastResult] = useState(
    'Scegli la tua Chianina tra le 5 sorteggiate, poi lancia la pallina nelle buche 10 / 20 / 30!'
  );
  const [winnerIdx, setWinnerIdx] = useState<number | null>(null);
  const [coinsWon, setCoinsWon] = useState<number>(0);

  const dirRef = useRef(1);
  const powerRef = useRef(0.5);

  useEffect(() => {
    if (winnerIdx !== null) return;
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      powerRef.current += dirRef.current * dt * 1.65;
      if (powerRef.current >= 1) {
        powerRef.current = 1;
        dirRef.current = -1;
      } else if (powerRef.current <= 0) {
        powerRef.current = 0;
        dirRef.current = 1;
      }
      setPower(powerRef.current);
      if (raceStarted) {
        setGallopPhase((p) => p + dt * 11);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [winnerIdx, raceStarted]);

  const handleToggleBet = () => {
    if (raceStarted) return;
    if (!betPlaced && coins < CHIANINA_BET_COST) return;
    setBetPlaced((b) => !b);
  };

  const handleThrow = () => {
    if (winnerIdx !== null) return;

    // Lock bet on first throw of the race
    let activeBet = betPlaced;
    if (!raceStarted) {
      if (activeBet) {
        const spent = onSpendCoins(CHIANINA_BET_COST);
        if (!spent) {
          activeBet = false;
          setBetPlaced(false);
        } else {
          audioSynth.playCoinClink(0.9);
        }
      }
      setRaceStarted(true);
    }

    const { holeLabel, advance } = evaluateChianinaThrow(powerRef.current);
    const nextPositions = positions.map((pos, idx) => {
      if (idx === selectedIdx) {
        return Math.min(100, pos + advance);
      }
      return Math.min(100, pos + 6 + Math.floor(Math.random() * 14));
    });

    setPositions(nextPositions);
    setGallopPhase((p) => p + 3.2);

    const playerCow = lineup[selectedIdx];
    setLastResult(`${holeLabel} -> ${playerCow.name} avanza di +${advance}m!`);

    // Check finish line
    let bestIdx = -1;
    let bestPos = -1;
    nextPositions.forEach((p, idx) => {
      if (p >= 100 && p > bestPos) {
        bestPos = p;
        bestIdx = idx;
      }
    });
    // Tie goes to player if player reached 100
    if (nextPositions[selectedIdx] >= 100) {
      bestIdx = selectedIdx;
    }

    if (bestIdx !== -1) {
      setWinnerIdx(bestIdx);
      const playerWon = bestIdx === selectedIdx;
      const payout = calculateChianinePayout(playerWon, activeBet);
      setCoinsWon(payout);
      if (playerWon) {
        onAddCoins(payout);
        audioSynth.playFanfare();
        audioSynth.playCoinClink(1.3);
        setLastResult(
          `🏆 ${playerCow.name} taglia il traguardo per prima! Hai vinto +${payout} 🪙!`
        );
      } else {
        audioSynth.playTone(190, 0.2, 'sawtooth');
        setLastResult(
          `🏁 Vince ${lineup[bestIdx].name}! ${playerCow.name} arriva dietro al fotofinish.`
        );
      }
    } else {
      audioSynth.playTone(420 + advance * 14, 0.12, 'triangle');
    }
  };

  const handleNewRace = () => {
    setLineup(pickRandomChianine(5));
    setSelectedIdx(0);
    setBetPlaced(false);
    setRaceStarted(false);
    setPositions([0, 0, 0, 0, 0]);
    setWinnerIdx(null);
    setCoinsWon(0);
    setLastResult('Nuove 5 Chianine sorteggiate su 15! Scegli la tua campionessa.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Corsa delle Chianine"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-2xl p-4 sm:p-5 max-h-[86vh] overflow-y-auto`}
      >
        <div
          className={`flex items-start justify-between gap-4 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FFB511]">
              LUNA PARK · 5 ESTRATTE SU 15 CHIANINE TIPOGRAFICHE
            </p>
            <h2 className="text-2xl font-extrabold">Corsa delle Chianine</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Corsa delle Chianine"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Bet & Lineup Controls before Race */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold opacity-80">
            {raceStarted
              ? `In sella a: ${lineup[selectedIdx].name} (#${lineup[selectedIdx].number})`
              : 'Clicca su una corsia per scegliere la tua Chianina:'}
          </div>
          <div className="flex items-center gap-2">
            {!raceStarted && (
              <>
                <button
                  type="button"
                  data-testid="chianine-reroll-btn"
                  onClick={() => setLineup(pickRandomChianine(5))}
                  className="riso-btn px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1"
                >
                  <Shuffle className="h-3.5 w-3.5" /> Sorteggia 5
                </button>
                <button
                  type="button"
                  data-testid="chianine-bet-toggle"
                  disabled={!betPlaced && coins < CHIANINA_BET_COST}
                  onClick={handleToggleBet}
                  className={`px-3 py-1 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                    betPlaced
                      ? isRiso
                        ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                        : 'rounded-xl bg-[#FFB511] text-[#1E242E] shadow-sm'
                      : 'riso-btn'
                  }`}
                >
                  <Coins className="h-3.5 w-3.5" />
                  <span>
                    {betPlaced ? 'Scommessa 10 ATTIVA (Premio 40)' : 'Scommetti 10'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 5 Animated Racing Lanes */}
        <div className="mt-2.5 space-y-1.5" data-testid="chianine-lanes">
          {lineup.map((cow, idx) => {
            const isSelected = idx === selectedIdx;
            const pos = positions[idx];
            return (
              <button
                key={cow.id}
                type="button"
                disabled={raceStarted}
                data-testid={`chianine-lane-${idx}`}
                onClick={() => setSelectedIdx(idx)}
                className={`w-full text-left p-1.5 transition-all ${
                  raceStarted ? 'cursor-default' : 'cursor-pointer'
                } ${
                  isRiso
                    ? `border-2 ${
                        isSelected
                          ? 'border-[#FF48B0] bg-[#FF48B0]/12 shadow-[3px_3px_0_#181818]'
                          : 'border-[#181818]/45 bg-[#FAF7F0]/75'
                      }`
                    : `rounded-2xl border ${
                        isSelected
                          ? 'border-[#E85D4A] bg-[#E85D4A]/10 shadow-md'
                          : 'border-black/10 bg-white/75'
                      }`
                }`}
              >
                <div className="flex items-center justify-between text-xs font-extrabold mb-1 text-[#181818]">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="px-1.5 py-0.5 text-[10px] text-white font-black"
                      style={{ backgroundColor: cow.color }}
                    >
                      #{cow.number}
                    </span>
                    <span>{cow.name}</span>
                    {isSelected && (
                      <span className="text-[10px] uppercase px-1.5 py-0.5 bg-[#181818] text-[#FAF7F0]">
                        TUA SCELTA
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums">{pos}%</span>
                </div>

                <div
                  className={`relative h-9 bg-[#EFE0BE]/55 overflow-hidden flex items-center ${
                    isRiso ? 'border-2 border-[#181818]' : 'rounded-xl border border-black/15'
                  }`}
                >
                  <div
                    className="absolute left-0 top-0 bottom-0 opacity-30 transition-all duration-200"
                    style={{ width: `${pos}%`, backgroundColor: cow.color }}
                  />
                  <div
                    className="relative z-10 transition-all duration-200 flex items-center"
                    style={{
                      transform: `translateX(${Math.min(82, pos * 0.82)}%)`,
                      width: '100%',
                    }}
                  >
                    <CowGallopSvg
                      color={cow.color}
                      gallopPhase={gallopPhase + idx * 1.1 + pos * 0.25}
                    />
                  </div>
                  <Flag className="absolute right-2 top-2 h-4 w-4 text-[#181818]" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Ball Throw Power Bar (10 / 20 / 30 pt holes) */}
        <div className="mt-3">
          <div className="flex justify-between text-xs font-extrabold mb-1">
            <span>Lancio Pallina (Buche Punteggio)</span>
            <span className="text-[#FF48B0]">Rosa = 30 pt · Blu = 20 pt · Giallo = 10 pt</span>
          </div>
          <div
            className={`relative h-8 bg-[#FAF7F0] ${
              isRiso ? 'border-2 border-[#181818]' : 'rounded-xl border border-black/20 overflow-hidden'
            }`}
          >
            <div className="absolute top-0 bottom-0 bg-[#FFB511]/50" style={{ left: '48%', width: '50%' }} />
            <div className="absolute top-0 bottom-0 bg-[#0078BF]/60" style={{ left: '62%', width: '36%' }} />
            <div className="absolute top-0 bottom-0 bg-[#FF48B0]" style={{ left: '72%', width: '16%' }} />
            <div
              className="absolute top-0 bottom-0 w-2 bg-[#181818]"
              style={{ left: `calc(${power * 100}% - 4px)` }}
            />
          </div>
        </div>

        <p className="mt-3 text-sm font-extrabold">{lastResult}</p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="text-xs font-bold opacity-75">
            {winnerIdx !== null && coinsWon > 0 && `Accredito portafoglio: +${coinsWon} 🪙`}
          </div>
          {winnerIdx !== null ? (
            <button type="button" onClick={handleNewRace} className="riso-btn-pink px-5 py-2 text-sm font-extrabold">
              Nuova Corsa (5 su 15)
            </button>
          ) : (
            <button
              type="button"
              data-testid="chianine-throw-btn"
              onClick={handleThrow}
              className="riso-btn-pink px-5 py-2 text-sm font-extrabold"
            >
              Lancia Pallina!
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
