import React, { useEffect, useRef, useState } from 'react';
import { X, Flag } from 'lucide-react';
import { evaluateChianinaThrow } from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  onClose: () => void;
}

export const CorsaChianineModal: React.FC<Props> = ({ onClose }) => {
  const [playerPos, setPlayerPos] = useState(0);
  const [rival1Pos, setRival1Pos] = useState(0);
  const [rival2Pos, setRival2Pos] = useState(0);
  const [power, setPower] = useState(0.5);
  const [lastResult, setLastResult] = useState('Premi LANCIA PALLINA quando la barra è nella zona Rosa (3x)!');
  const [winner, setWinner] = useState<string | null>(null);

  const dirRef = useRef(1);
  const powerRef = useRef(0.5);

  useEffect(() => {
    if (winner) return;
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
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [winner]);

  const handleThrow = () => {
    if (winner) return;
    const { holeLabel, advance } = evaluateChianinaThrow(powerRef.current);
    const nextP = Math.min(100, playerPos + advance);
    const nextR1 = Math.min(100, rival1Pos + 7 + Math.floor(Math.random() * 12));
    const nextR2 = Math.min(100, rival2Pos + 6 + Math.floor(Math.random() * 13));

    setPlayerPos(nextP);
    setRival1Pos(nextR1);
    setRival2Pos(nextR2);
    setLastResult(`${holeLabel} -> La tua Chianina avanza di +${advance}m!`);

    if (nextP >= 100) {
      setWinner('VITTORIA! La tua Chianina col cappello da clown ha vinto il Palio di Chiusi!');
      audioSynth.playFanfare();
    } else if (nextR1 >= 100 || nextR2 >= 100) {
      setWinner('Battuto al fotofinish! La prossima volta punta meglio la buca Rosa.');
      audioSynth.playTone(190, 0.2, 'sawtooth');
    } else {
      audioSynth.playTone(420 + advance * 14, 0.12, 'triangle');
    }
  };

  const handleReset = () => {
    setPlayerPos(0);
    setRival1Pos(0);
    setRival2Pos(0);
    setWinner(null);
    setLastResult('Nuova corsa! Centra la zona Rosa Fluo.');
  };

  const lanes = [
    { name: 'La Tua MVCCA (Rosa)', pos: playerPos, color: '#FF48B0' },
    { name: 'Chianina Cobalto', pos: rival1Pos, color: '#0078BF' },
    { name: 'Chianina Sole', pos: rival2Pos, color: '#FFB511' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Corsa delle Chianine"
        className="riso-box w-full max-w-xl p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FFB511]">
              LUNA PARK · DERBY CHIANINA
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

        {/* Track Lanes */}
        <div className="mt-4 space-y-3">
          {lanes.map((lane) => (
            <div key={lane.name} className="space-y-1">
              <div className="flex justify-between text-xs font-extrabold">
                <span>{lane.name}</span>
                <span className="tabular-nums">{lane.pos}%</span>
              </div>
              <div className="relative h-7 border-2 border-[#181818] dark:border-[#FAF7F0] bg-[#EFE0BE]/50 overflow-hidden">
                <div
                  className="h-full transition-all duration-200 border-r-2 border-[#181818]"
                  style={{ width: `${lane.pos}%`, backgroundColor: lane.color }}
                />
                <Flag className="absolute right-1.5 top-1 h-4 w-4 text-[#181818]" />
              </div>
            </div>
          ))}
        </div>

        {/* Oscillating Power Bar (Sweet spot around 72% - 88%) */}
        <div className="mt-5">
          <div className="flex justify-between text-xs font-bold mb-1">
            <span>Barra Potenza Tiro Pallina</span>
            <span className="text-[#FF48B0]">Sweet Spot Rosa = 3x</span>
          </div>
          <div className="relative h-8 border-2 border-[#181818] dark:border-[#FAF7F0] bg-[#FAF7F0]">
            <div
              className="absolute top-0 bottom-0 bg-[#FFB511]/45"
              style={{ left: '50%', width: '48%' }}
            />
            <div
              className="absolute top-0 bottom-0 bg-[#0078BF]/55"
              style={{ left: '62%', width: '36%' }}
            />
            <div
              className="absolute top-0 bottom-0 bg-[#FF48B0]"
              style={{ left: '72%', width: '16%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-2 bg-[#181818]"
              style={{ left: `calc(${power * 100}% - 4px)` }}
            />
          </div>
        </div>

        <p className="mt-3 text-sm font-bold">{winner || lastResult}</p>

        <div className="mt-4 flex justify-end gap-3">
          {winner ? (
            <button type="button" onClick={handleReset} className="riso-btn-pink px-5 py-2 text-sm font-extrabold">
              Corri Ancora
            </button>
          ) : (
            <button type="button" onClick={handleThrow} className="riso-btn-pink px-5 py-2 text-sm font-extrabold">
              Lancia Pallina!
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
