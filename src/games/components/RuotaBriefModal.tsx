import React, { useEffect, useRef, useState } from 'react';
import { X, RotateCw } from 'lucide-react';
import { RuotaPhrase } from '../../types/config';
import {
  RUOTA_SEGMENTS,
  countLetterInPhrase,
  isRuotaSolved,
  resolveWheelSegment,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  phrases: RuotaPhrase[];
  onClose: () => void;
}

const ALPHABET = 'ABCDEFGHILMNOPQRSTUVZ'.split('');

export const RuotaBriefModal: React.FC<Props> = ({ phrases, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const current = phrases[phraseIdx] || phrases[0];

  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [score, setScore] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [canGuessLetter, setCanGuessLetter] = useState(false);
  const [spinPrize, setSpinPrize] = useState<number | 'RADDOPPIA'>(100);
  const [message, setMessage] = useState('Gira la ruota Risograph per iniziare!');

  const rotRef = useRef(0);
  const velRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      if (velRef.current > 0.002) {
        rotRef.current += velRef.current;
        velRef.current *= 0.972;
        if (velRef.current <= 0.002) {
          velRef.current = 0;
          setSpinning(false);
          const seg = resolveWheelSegment(rotRef.current);
          if (seg.value === 'PASSA') {
            setMessage('PASSA! Inchiostro esaurito, gira di nuovo!');
            setCanGuessLetter(false);
            audioSynth.playTone(170, 0.16, 'sawtooth');
          } else {
            setSpinPrize(seg.value);
            setCanGuessLetter(true);
            setMessage(`Uscito: ${seg.label}! Scegli una lettera.`);
            audioSynth.playTone(620, 0.12, 'triangle');
          }
        }
      }

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(cx, cy) - 14;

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
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#181818';
        ctx.stroke();

        ctx.save();
        ctx.rotate(a0 + slice / 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.font = '800 14px "PP Mori", Manrope, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(seg.label, r - 14, 0);
        ctx.restore();
      }
      ctx.restore();

      // Center hub
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#181818';
      ctx.stroke();

      // Top Pointer
      ctx.beginPath();
      ctx.moveTo(cx - 10, 4);
      ctx.lineTo(cx + 10, 4);
      ctx.lineTo(cx, 24);
      ctx.closePath();
      ctx.fillStyle = '#FF48B0';
      ctx.fill();
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.stroke();

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleSpin = () => {
    if (spinning) return;
    setSpinning(true);
    setCanGuessLetter(false);
    velRef.current = 0.28 + Math.random() * 0.22;
    audioSynth.playTone(380, 0.1, 'triangle');
  };

  const handlePickLetter = (letter: string) => {
    if (!canGuessLetter || revealed.has(letter)) return;
    const next = new Set(revealed);
    next.add(letter);
    setRevealed(next);
    setCanGuessLetter(false);

    const hits = countLetterInPhrase(current, letter);
    if (hits > 0) {
      const gained = spinPrize === 'RADDOPPIA' ? Math.max(200, score) : spinPrize * hits;
      setScore((s) => (spinPrize === 'RADDOPPIA' ? Math.max(200, s * 2) : s + gained));
      if (isRuotaSolved(current, next)) {
        setMessage('MANIFESTO COMPLETATO! Sei ufficialmente un direttore artistico MVCCA.');
        audioSynth.playFanfare();
      } else {
        setMessage(`Trovata "${letter}" x${hits}! Gira ancora la ruota.`);
        audioSynth.playTone(740, 0.12, 'triangle');
      }
    } else {
      setMessage(`Nessuna "${letter}". Gira di nuovo la ruota!`);
      audioSynth.playTone(210, 0.14, 'sawtooth');
    }
  };

  const handleNextPhrase = () => {
    const nextIdx = (phraseIdx + 1) % phrases.length;
    setPhraseIdx(nextIdx);
    setRevealed(new Set());
    setCanGuessLetter(false);
    setMessage('Nuova frase! Gira la ruota Risograph.');
  };

  const solved = isRuotaSolved(current, revealed);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="La Ruota del Brief"
        className="riso-box-blue w-full max-w-2xl p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0078BF]">
              {current.category} · PUNTEGGIO: <span className="tabular-nums">{score}</span>
            </p>
            <h2 className="text-2xl font-extrabold">La Ruota del Brief</h2>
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

        <div className="mt-4 grid grid-cols-1 md:grid-cols-[230px_1fr] gap-5 items-center">
          <div className="flex flex-col items-center gap-3">
            <canvas ref={canvasRef} width={220} height={220} className="block" />
            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning || solved}
              className="riso-btn-pink px-4 py-2 text-sm font-extrabold flex items-center gap-2 disabled:opacity-50"
            >
              <RotateCw className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
              {spinning ? 'Gira...' : 'Gira la Ruota'}
            </button>
          </div>

          <div>
            {/* Phrase Board */}
            <div className="border-2 border-[#181818] dark:border-[#FAF7F0] bg-[#181818] p-4 flex flex-wrap gap-2 justify-center">
              {current.phrase.split(' ').map((word, wIdx) => (
                <div key={wIdx} className="flex gap-1 mr-2 mb-1">
                  {word.split('').map((ch, cIdx) => {
                    const upper = ch.toUpperCase();
                    const isShown = !/[A-ZÀÈÉÌÒÙ]/.test(upper) || revealed.has(upper);
                    return (
                      <div
                        key={cIdx}
                        className={`w-7 h-9 border border-[#181818] flex items-center justify-center text-sm font-extrabold ${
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

            <p className="mt-3 text-sm font-bold">{message}</p>

            {/* Alphabet keyboard */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ALPHABET.map((letter) => {
                const used = revealed.has(letter);
                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={!canGuessLetter || used}
                    onClick={() => handlePickLetter(letter)}
                    className={`w-8 h-8 border-2 border-[#181818] dark:border-[#FAF7F0] text-xs font-extrabold cursor-pointer ${
                      used
                        ? 'opacity-30 bg-neutral-300 text-[#181818]'
                        : canGuessLetter
                        ? 'bg-[#FFB511] text-[#181818] hover:bg-[#FF48B0] hover:text-white'
                        : 'bg-[#FAF7F0] text-[#181818] opacity-60'
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>

            {solved && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleNextPhrase}
                  className="riso-btn px-4 py-1.5 text-xs font-extrabold"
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
