import React, { useState } from 'react';
import { X, Gem, Lock, Unlock } from 'lucide-react';
import { CrystalState } from '../../types/config';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  crystals: CrystalState;
  clues: string[];
  onUnlockSecret: () => void;
  onClose: () => void;
}

export const EnigmaModal: React.FC<Props> = ({ crystals, clues, onUnlockSecret, onClose }) => {
  const [revealedSecret, setRevealedSecret] = useState(crystals.secretUnlocked);
  const allFound = crystals.collectedIds.length >= 3;

  const handleDecrypt = () => {
    if (!allFound) return;
    setRevealedSecret(true);
    onUnlockSecret();
    audioSynth.playFanfare();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="L'Enigma della Lettera A"
        className="riso-box-blue w-full max-w-lg p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0078BF]">
              TERMINALE SEGRETO · DIETRO LA RISOGRAPH
            </p>
            <h2 className="text-2xl font-extrabold">L’Enigma della Lettera A</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Enigma"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm opacity-85">
          MVCCA significa Museo Virtuale della Comunicazione, la Creatività e... <strong>A</strong>. Ma cosa significa davvero la A? Trova i 3 Cristalli Blu sparsi sull’isola di Chiusi!
        </p>

        {/* 3 Crystal Slots */}
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[1, 2, 3].map((id, idx) => {
            const found = crystals.collectedIds.includes(id);
            return (
              <div
                key={id}
                className={`border-2 border-[#181818] dark:border-[#FAF7F0] p-3 text-center ${
                  found
                    ? 'bg-[#0078BF] text-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]'
                    : 'bg-[#FAF7F0]/70 dark:bg-[#222638] opacity-70'
                }`}
              >
                <Gem className="h-6 w-6 mx-auto mb-1" />
                <p className="text-xs font-extrabold">Cristallo #{id}</p>
                <p className="text-[11px] mt-0.5">{found ? 'Raccolto' : 'Da trovare'}</p>
                <p className="text-[10px] mt-1 opacity-80 leading-tight">{clues[idx]}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-5 border-2 border-[#181818] dark:border-[#FAF7F0] bg-[#181818] text-[#FAF7F0] p-4">
          {revealedSecret ? (
            <div>
              <div className="flex items-center gap-2 text-[#FF48B0] text-xs font-extrabold uppercase">
                <Unlock className="h-4 w-4" /> ARCHIVIO DECIFRATO
              </div>
              <p className="mt-2 text-sm font-bold leading-relaxed">
                “La lettera A sta per... <span className="text-[#FFB511]">ALTRO</span> (oppure <span className="text-[#FF48B0]">AGGIUSTIAMO IN POST</span>, <span className="text-[#4DB870]">ARROSTICINI DI CHIANINA</span> o <span className="text-[#0078BF]">ABBIAMO PERSO IL FILE INDD</span>). Non lo sappiamo nemmeno noi, ma se hai trovato tutti e 3 i cristalli sei ufficialmente un membro onorario dell’ultimo piano!”
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Lock className="h-4 w-4 text-[#0078BF]" />
                <span>
                  Cristalli raccolti: <span className="tabular-nums">{crystals.collectedIds.length}/3</span>
                </span>
              </div>
              <button
                type="button"
                disabled={!allFound}
                onClick={handleDecrypt}
                className="riso-btn-pink px-4 py-1.5 text-xs font-extrabold disabled:opacity-40"
              >
                Sblocca Terminale
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
