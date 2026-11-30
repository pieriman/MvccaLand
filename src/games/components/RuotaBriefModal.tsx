import React, { useEffect, useRef, useState } from 'react';
import { Bot, Coins, RotateCw, Users, X } from 'lucide-react';
import { RuotaPhrase, ThemeStyle } from '../../types/config';
import {
  RUOTA_SEGMENTS,
  RUOTA_VOWEL_COST,
  calculateRuotaWinCoins,
  countLetterInPhrase,
  isRuotaSolved,
  resolveWheelPegIndex,
  resolveWheelSegment,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  phrases: RuotaPhrase[];
  coins: number;
  onSpendCoins: (amount: number) => boolean;
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

const CONSONANTS = ['B', 'C', 'D', 'F', 'G', 'H', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'V', 'Z'];
const VOWELS = ['A', 'E', 'I', 'O', 'U'];
const BOT_CONSONANT_PRIORITY = ['R', 'S', 'T', 'L', 'N', 'C', 'M', 'P', 'D', 'G', 'V', 'B', 'F', 'Z', 'H', 'Q'];

type OpponentMode = 'pvp' | 'bot';

export const RuotaBriefModal: React.FC<Props> = ({
  themeStyle,
  phrases,
  coins,
  onSpendCoins,
  onAddCoins,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [phraseIdx, setPhraseIdx] = useState(0);
  const current = phrases[phraseIdx] || phrases[0];

  const [opponentMode, setOpponentMode] = useState<OpponentMode>('pvp');
  const [activePlayer, setActivePlayer] = useState<1 | 2>(1);
  const [scores, setScores] = useState<[number, number]>([0, 0]);

  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [spinning, setSpinning] = useState(false);
  const [actionPhase, setActionPhase] = useState<'spin' | 'consonant' | 'vowel'>('spin');
  const [spinPrize, setSpinPrize] = useState<number | 'RADDOPPIA'>(150);
  const [solveInput, setSolveInput] = useState('');
  const [winnerPlayer, setWinnerPlayer] = useState<1 | 2 | null>(null);
  const [coinsEarned, setCoinsEarned] = useState(0);
  const [message, setMessage] = useState('Giocatore 1: gira la ruota per chiamare una consonante!');

  const rotRef = useRef(0);
  const velRef = useRef(0);
  const lastPegRef = useRef(resolveWheelPegIndex(0));
  const flapperKickRef = useRef(0);
  const onSpinFinishRef = useRef<() => void>(() => {});

  const solved = winnerPlayer !== null || isRuotaSolved(current, revealed);

  const completeRoundWin = (playerNum: 1 | 2, finalScores: [number, number]) => {
    setWinnerPlayer(playerNum);
    // Reveal full phrase
    const allChars = new Set(revealed);
    for (const ch of current.phrase.toUpperCase()) {
      if (/[A-ZÀÈÉÌÒÙ]/.test(ch)) allChars.add(ch);
    }
    setRevealed(allChars);

    const bestScore = finalScores[playerNum - 1];
    const payout = opponentMode === 'bot' && playerNum === 2 ? 0 : calculateRuotaWinCoins(bestScore);
    setCoinsEarned(payout);
    if (payout > 0) {
      onAddCoins(payout);
      audioSynth.playCoinClink(1.3);
    }
    audioSynth.playFanfare();
    const who = playerNum === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
    setMessage(
      payout > 0
        ? `🎉 ${who} ha risolto il manifesto! (+${payout} 🪙)`
        : `🤖 ${who} ha risolto il manifesto! Ritenta la rivincita.`
    );
  };

  onSpinFinishRef.current = () => {
    setSpinning(false);
    const seg = resolveWheelSegment(rotRef.current);
    const pName =
      activePlayer === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

    if (seg.value === 'PASSA') {
      const nextP: 1 | 2 = activePlayer === 1 ? 2 : 1;
      setActivePlayer(nextP);
      setActionPhase('spin');
      const nextName = nextP === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
      setMessage(`${pName} pesca PASSA! Tocca a ${nextName}.`);
      audioSynth.playTone(175, 0.16, 'sawtooth');
    } else if (seg.value === 'BANCAROTTA') {
      const nextScores: [number, number] = [...scores] as [number, number];
      nextScores[activePlayer - 1] = 0;
      setScores(nextScores);
      const nextP: 1 | 2 = activePlayer === 1 ? 2 : 1;
      setActivePlayer(nextP);
      setActionPhase('spin');
      const nextName = nextP === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
      setMessage(`💥 BANCAROTTA per ${pName}! Punteggio azzerato. Tocca a ${nextName}.`);
      audioSynth.playGhigliottinaHalf();
    } else {
      setSpinPrize(seg.value);
      setActionPhase('consonant');
      setMessage(`${pName} ha fatto ${seg.label}! Ora chiama una CONSONANTE.`);
      audioSynth.playTone(620, 0.12, 'triangle');
    }
  };

  // Canvas animation loop with 16 slices, rim pegs, flapper deflection & CLANG audio
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      if (velRef.current > 0.0018) {
        rotRef.current += velRef.current;
        velRef.current *= 0.982;

        const peg = resolveWheelPegIndex(rotRef.current);
        if (peg !== lastPegRef.current) {
          lastPegRef.current = peg;
          flapperKickRef.current = 1.0;
          audioSynth.playWheelClang(Math.min(1, velRef.current / 0.25));
        }

        if (velRef.current <= 0.0018) {
          velRef.current = 0;
          onSpinFinishRef.current();
        }
      }

      flapperKickRef.current *= 0.78;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2 + 6;
      const r = Math.min(cx, cy) - 18;

      ctx.clearRect(0, 0, w, h);
      const n = RUOTA_SEGMENTS.length;
      const slice = (Math.PI * 2) / n;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotRef.current - Math.PI / 2);

      for (let i = 0; i < n; i++) {
        const seg = RUOTA_SEGMENTS[i];
        const a0 = i * slice;
        const a1 = a0 + slice;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, a0, a1);
        ctx.closePath();
        ctx.fillStyle = seg.color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#181818';
        ctx.stroke();

        // Slice label
        ctx.save();
        ctx.rotate(a0 + slice / 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.font = seg.label.length > 5 ? '900 8px "PP Mori", Manrope, sans-serif' : '900 11px "PP Mori", Manrope, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(seg.label, r - 12, 0);
        ctx.restore();

        // Rim peg between slices
        const px = Math.cos(a0) * (r - 2);
        const py = Math.sin(a0) * (r - 2);
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#181818';
        ctx.stroke();
      }
      ctx.restore();

      // Center hub
      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#181818';
      ctx.stroke();

      ctx.fillStyle = '#181818';
      ctx.font = '900 10px "PP Mori", Manrope, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MVCCA', cx, cy);

      // Hinged Top Flapper (deflects dynamically as pegs hit)
      ctx.save();
      ctx.translate(cx, cy - r - 8);
      ctx.rotate(-flapperKickRef.current * 0.42);
      ctx.beginPath();
      ctx.moveTo(-8, -4);
      ctx.lineTo(8, -4);
      ctx.lineTo(0, 20);
      ctx.closePath();
      ctx.fillStyle = isRiso ? '#FF48B0' : '#E85D4A';
      ctx.fill();
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isRiso]);

  const handleSpin = () => {
    if (spinning || solved || actionPhase !== 'spin') return;
    setSpinning(true);
    velRef.current = 0.24 + Math.random() * 0.19;
    audioSynth.playTone(360, 0.08, 'triangle');
  };

  const handlePickLetter = (letter: string, isVowelPick: boolean) => {
    if (spinning || solved || revealed.has(letter)) return;
    if (!isVowelPick && actionPhase !== 'consonant') return;
    if (isVowelPick && actionPhase !== 'vowel') return;

    const nextRevealed = new Set(revealed);
    nextRevealed.add(letter);
    setRevealed(nextRevealed);

    const hits = countLetterInPhrase(current, letter);
    const pName =
      activePlayer === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

    if (hits > 0) {
      const nextScores: [number, number] = [...scores] as [number, number];
      if (!isVowelPick) {
        if (spinPrize === 'RADDOPPIA') {
          nextScores[activePlayer - 1] = Math.max(250, nextScores[activePlayer - 1] * 2);
        } else {
          nextScores[activePlayer - 1] += spinPrize * hits;
        }
        setScores(nextScores);
      }

      if (isRuotaSolved(current, nextRevealed)) {
        completeRoundWin(activePlayer, nextScores);
      } else {
        setActionPhase('spin');
        setMessage(
          `✅ ${pName} trova "${letter}" x${hits}! Tocca ancora a ${pName}: gira o compra una vocale.`
        );
        audioSynth.playTone(760, 0.12, 'triangle');
      }
    } else {
      const nextP: 1 | 2 = activePlayer === 1 ? 2 : 1;
      setActivePlayer(nextP);
      setActionPhase('spin');
      const nextName = nextP === 1 ? 'Giocatore 1' : opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
      setMessage(`❌ Nessuna "${letter}"! Il turno passa a ${nextName}.`);
      audioSynth.playTone(205, 0.14, 'sawtooth');
    }
  };

  const handleBuyVowel = () => {
    if (spinning || solved || actionPhase === 'vowel') return;
    if (coins < RUOTA_VOWEL_COST) {
      setMessage(`Servono ${RUOTA_VOWEL_COST} 🪙 per comprare una vocale!`);
      return;
    }
    const remainingVowels = VOWELS.filter((v) => !revealed.has(v));
    if (remainingVowels.length === 0) {
      setMessage('Tutte le vocali sono già state chiamate!');
      return;
    }
    if (!onSpendCoins(RUOTA_VOWEL_COST)) return;
    audioSynth.playCoinClink(0.9);
    setActionPhase('vowel');
    setMessage('Vocale sbloccata (-15 🪙)! Scegli A, E, I, O oppure U.');
  };

  const handleSolvePhrase = (e: React.FormEvent) => {
    e.preventDefault();
    if (solved) return;
    const cleanGuess = solveInput.trim().toUpperCase().replace(/[^A-ZÀÈÉÌÒÙ ]/g, '');
    const cleanTarget = current.phrase.trim().toUpperCase().replace(/[^A-ZÀÈÉÌÒÙ ]/g, '');
    if (!cleanGuess) return;

    if (cleanGuess === cleanTarget) {
      const nextScores: [number, number] = [...scores] as [number, number];
      nextScores[activePlayer - 1] += 300;
      setScores(nextScores);
      setSolveInput('');
      completeRoundWin(activePlayer, nextScores);
    } else {
      const nextP: 1 | 2 = activePlayer === 1 ? 2 : 1;
      setActivePlayer(nextP);
      setActionPhase('spin');
      setSolveInput('');
      setMessage('Frase non esatta! Il turno passa all’avversario.');
      audioSynth.playTone(185, 0.16, 'sawtooth');
    }
  };

  // Bot AI Turn Automation
  useEffect(() => {
    if (opponentMode !== 'bot' || activePlayer !== 2 || solved || spinning) return;

    if (actionPhase === 'spin') {
      const id = window.setTimeout(() => {
        handleSpin();
      }, 650);
      return () => window.clearTimeout(id);
    }

    if (actionPhase === 'consonant') {
      const id = window.setTimeout(() => {
        const pick =
          BOT_CONSONANT_PRIORITY.find((c) => !revealed.has(c)) ??
          CONSONANTS.find((c) => !revealed.has(c));
        if (pick) {
          handlePickLetter(pick, false);
        } else {
          // If no consonants left, bot solves
          const nextScores: [number, number] = [...scores] as [number, number];
          nextScores[1] += 200;
          setScores(nextScores);
          completeRoundWin(2, nextScores);
        }
      }, 700);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opponentMode, activePlayer, actionPhase, solved, spinning]);

  const handleResetPhrase = (nextPhraseIndex = phraseIdx) => {
    setPhraseIdx(nextPhraseIndex);
    setRevealed(new Set());
    setScores([0, 0]);
    setActivePlayer(1);
    setActionPhase('spin');
    setWinnerPlayer(null);
    setCoinsEarned(0);
    setSolveInput('');
    setMessage('Nuova sfida! Giocatore 1 gira la ruota.');
  };

  const handleSwitchOpponentMode = (mode: OpponentMode) => {
    setOpponentMode(mode);
    handleResetPhrase(phraseIdx);
  };

  const unrevealedVowelsExist = VOWELS.some((v) => !revealed.has(v));
  const isHumanTurn = activePlayer === 1 || opponentMode === 'pvp';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="La Ruota del Brief"
        className={`${isRiso ? 'riso-box-blue' : 'riso-box rounded-2xl'} w-full max-w-3xl p-5 sm:p-6 max-h-[94vh] overflow-y-auto`}
      >
        <div
          className={`flex flex-wrap items-start justify-between gap-3 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isRiso ? 'text-[#0078BF]' : 'text-[#E85D4A]'
              }`}
            >
              {current.category} · 16 SPICCHI · CONSONANTI & VOCALI
            </p>
            <h2 className="text-2xl font-extrabold">La Ruota del Brief</h2>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`flex items-center p-0.5 ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FAF7F0]'
                  : 'rounded-xl border border-black/15 bg-white/80'
              }`}
            >
              <button
                type="button"
                data-testid="ruota-mode-pvp"
                onClick={() => handleSwitchOpponentMode('pvp')}
                className={`px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                  opponentMode === 'pvp'
                    ? isRiso
                      ? 'bg-[#FF48B0] text-[#FAF7F0]'
                      : 'bg-[#E85D4A] text-white rounded-lg'
                    : 'text-[#181818]'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> 2P Locale
              </button>
              <button
                type="button"
                data-testid="ruota-mode-bot"
                onClick={() => handleSwitchOpponentMode('bot')}
                className={`px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                  opponentMode === 'bot'
                    ? isRiso
                      ? 'bg-[#0078BF] text-[#FAF7F0]'
                      : 'bg-[#2C6B9E] text-white rounded-lg'
                    : 'text-[#181818]'
                }`}
              >
                <Bot className="h-3.5 w-3.5" /> vs Bot AI
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Ruota del Brief"
              className="riso-btn px-3 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 2-Player Scoreboard */}
        <div className="mt-3 grid grid-cols-2 gap-3" data-testid="ruota-scoreboard">
          <div
            className={`px-3.5 py-2 flex items-center justify-between transition-all ${
              activePlayer === 1 && !solved
                ? isRiso
                  ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818] shadow-[3px_3px_0_#FF48B0]'
                  : 'rounded-xl bg-[#FFB511] text-[#1E242E] shadow-md'
                : isRiso
                  ? 'border-2 border-[#181818]/40 bg-white/60 text-[#181818]'
                  : 'rounded-xl bg-white/60 text-[#1E242E]'
            }`}
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase">
                {activePlayer === 1 && !solved ? '▶ TURNO ATTIVO' : 'GIOCATORE 1'}
              </div>
              <div className="text-sm font-black">Giocatore 1</div>
            </div>
            <div className="text-xl font-black tabular-nums">{scores[0]} pt</div>
          </div>

          <div
            className={`px-3.5 py-2 flex items-center justify-between transition-all ${
              activePlayer === 2 && !solved
                ? isRiso
                  ? 'border-2 border-[#181818] bg-[#0078BF] text-[#FAF7F0] shadow-[3px_3px_0_#181818]'
                  : 'rounded-xl bg-[#2C6B9E] text-white shadow-md'
                : isRiso
                  ? 'border-2 border-[#181818]/40 bg-white/60 text-[#181818]'
                  : 'rounded-xl bg-white/60 text-[#1E242E]'
            }`}
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase">
                {activePlayer === 2 && !solved
                  ? '▶ TURNO ATTIVO'
                  : opponentMode === 'bot'
                    ? 'AVVERSARIO AI'
                    : 'GIOCATORE 2'}
              </div>
              <div className="text-sm font-black">
                {opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2'}
              </div>
            </div>
            <div className="text-xl font-black tabular-nums">{scores[1]} pt</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-[260px_1fr] gap-5 items-start">
          <div className="flex flex-col items-center gap-3">
            <canvas ref={canvasRef} width={254} height={254} className="block" />
            <button
              type="button"
              data-testid="ruota-spin-btn"
              onClick={handleSpin}
              disabled={spinning || solved || actionPhase !== 'spin' || !isHumanTurn}
              className="riso-btn-pink w-full py-2.5 px-4 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <RotateCw className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
              {spinning ? 'Ruota in movimento...' : 'Gira la Ruota'}
            </button>
          </div>

          <div>
            {/* Phrase Board */}
            <div
              className={`bg-[#181818] p-3.5 flex flex-wrap gap-2 justify-center ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-2xl shadow-inner'
              }`}
            >
              {current.phrase.split(' ').map((word, wIdx) => (
                <div key={wIdx} className="flex gap-1 mr-1.5 mb-1">
                  {word.split('').map((ch, cIdx) => {
                    const upper = ch.toUpperCase();
                    const isShown = !/[A-ZÀÈÉÌÒÙ]/.test(upper) || revealed.has(upper);
                    return (
                      <div
                        key={cIdx}
                        className={`w-6 h-8 sm:w-7 sm:h-9 border border-[#181818] flex items-center justify-center text-xs sm:text-sm font-extrabold ${
                          isShown ? 'bg-[#FAF7F0] text-[#181818]' : 'bg-[#0078BF] text-transparent'
                        }`}
                      >
                        {isShown ? upper : '_'}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <p className="mt-2.5 text-xs sm:text-sm font-extrabold">{message}</p>

            {/* Consonants (free after spin) */}
            <div className="mt-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-70 mb-1">
                Consonanti (Gratis dopo il giro)
              </div>
              <div className="flex flex-wrap gap-1.5" data-testid="ruota-consonants">
                {CONSONANTS.map((letter) => {
                  const used = revealed.has(letter);
                  const canPick = !solved && !spinning && actionPhase === 'consonant' && isHumanTurn && !used;
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={!canPick}
                      onClick={() => handlePickLetter(letter, false)}
                      className={`w-8 h-8 text-xs font-extrabold ${
                        isRiso ? 'border-2 border-[#181818]' : 'rounded-lg border border-black/20'
                      } ${
                        used
                          ? 'opacity-30 bg-neutral-300 text-[#181818]'
                          : canPick
                            ? 'bg-[#FFB511] text-[#181818] hover:bg-[#FF48B0] hover:text-white cursor-pointer'
                            : 'bg-[#FAF7F0] text-[#181818] opacity-55'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vowels (paid!) */}
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">
                  Vocali (Solo acquisto con Monete)
                </span>
                <button
                  type="button"
                  data-testid="btn-buy-vowel"
                  disabled={
                    solved ||
                    spinning ||
                    actionPhase === 'vowel' ||
                    !isHumanTurn ||
                    !unrevealedVowelsExist ||
                    coins < RUOTA_VOWEL_COST
                  }
                  onClick={handleBuyVowel}
                  className="riso-btn px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-45"
                >
                  <Coins className="h-3.5 w-3.5 text-[#FFB511]" />
                  <span>
                    {actionPhase === 'vowel'
                      ? 'Scegli Vocale ↓'
                      : `Compra Vocale (-${RUOTA_VOWEL_COST})`}
                  </span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5" data-testid="ruota-vowels">
                {VOWELS.map((letter) => {
                  const used = revealed.has(letter);
                  const canPick = !solved && !spinning && actionPhase === 'vowel' && isHumanTurn && !used;
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={!canPick}
                      onClick={() => handlePickLetter(letter, true)}
                      className={`w-9 h-8 text-xs font-extrabold ${
                        isRiso ? 'border-2 border-[#181818]' : 'rounded-lg border border-black/20'
                      } ${
                        used
                          ? 'opacity-30 bg-neutral-300 text-[#181818]'
                          : canPick
                            ? 'bg-[#FF48B0] text-white cursor-pointer shadow-sm'
                            : 'bg-[#FAF7F0] text-[#181818] opacity-50'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Solve Full Phrase */}
            {!solved && isHumanTurn && (
              <form onSubmit={handleSolvePhrase} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={solveInput}
                  onChange={(e) => setSolveInput(e.target.value)}
                  placeholder="Risolvi tutta la frase (+300 pt)..."
                  aria-label="Soluzione completa Ruota del Brief"
                  className={`flex-1 min-w-0 bg-white px-3 py-1.5 text-xs font-bold uppercase text-[#181818] focus:outline-none ${
                    isRiso
                      ? 'border-2 border-[#181818]'
                      : 'rounded-xl border border-black/20'
                  }`}
                />
                <button type="submit" className="riso-btn px-3 py-1.5 text-xs font-extrabold">
                  Risolvi!
                </button>
              </form>
            )}

            {solved && (
              <div
                className={`mt-3 p-3 flex items-center justify-between gap-3 ${
                  isRiso
                    ? 'border-2 border-[#181818] bg-[#4DB870] text-[#181818]'
                    : 'rounded-xl bg-[#4DB870] text-[#181818]'
                }`}
              >
                <span className="text-xs font-extrabold">
                  {coinsEarned > 0
                    ? `Vittoria! Hai incassato +${coinsEarned} 🪙!`
                    : 'Round concluso! Gioca la prossima frase.'}
                </span>
                <button
                  type="button"
                  onClick={() => handleResetPhrase((phraseIdx + 1) % phrases.length)}
                  className="riso-btn px-3.5 py-1.5 text-xs font-extrabold shrink-0"
                >
                  Prossima Frase
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
