import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Music, Sparkles, Square } from 'lucide-react';
import { ThemeStyle } from '../types/config';
import { audioSynth } from '../world/audioSynth';
import {
  ChordQuality,
  OMNICHORD_ROOTS,
  OmnichordChordDef,
  buildOmnichordBank,
} from '../games/omnichordChords';

interface Props {
  themeStyle: ThemeStyle;
  onClose: () => void;
}

const PIANO_KEYS: { note: string; keyHint: string; freq: number }[] = [
  { note: 'Do4', keyHint: 'A', freq: 261.63 },
  { note: 'Re4', keyHint: 'S', freq: 293.66 },
  { note: 'Mi4', keyHint: 'D', freq: 329.63 },
  { note: 'Fa4', keyHint: 'F', freq: 349.23 },
  { note: 'Sol4', keyHint: 'G', freq: 392.0 },
  { note: 'La4', keyHint: 'H', freq: 440.0 },
  { note: 'Si4', keyHint: 'J', freq: 493.88 },
  { note: 'Do5', keyHint: 'K', freq: 523.25 },
  { note: 'Re5', keyHint: 'L', freq: 587.33 },
];

const QUALITY_ROWS: { quality: ChordQuality; label: string }[] = [
  { quality: 'major', label: 'Major' },
  { quality: 'minor', label: 'Minor' },
  { quality: '7th', label: '7th' },
];

export const OmnichordModal: React.FC<Props> = ({ themeStyle, onClose }) => {
  const isRiso = themeStyle === 'riso';
  const chordBank = useMemo(() => buildOmnichordBank(14), []);

  const [selectedChord, setSelectedChord] = useState<OmnichordChordDef>(chordBank[0]);
  const [holdEnabled, setHoldEnabled] = useState(true);
  const [isSustaining, setIsSustaining] = useState(false);
  const [activeString, setActiveString] = useState<number | null>(null);
  const [strumming, setStrumming] = useState(false);
  const [activeKeyIdx, setActiveKeyIdx] = useState<number | null>(null);
  const strumRef = useRef<HTMLDivElement | null>(null);

  const handleChordDown = (chord: OmnichordChordDef) => {
    setSelectedChord(chord);
    setIsSustaining(true);
    audioSynth.startSustainedChord(chord.chordFreqs);
  };

  const handleChordRelease = () => {
    if (!holdEnabled) {
      setIsSustaining(false);
      audioSynth.stopSustainedChord();
    }
  };

  const handleStopChord = () => {
    setIsSustaining(false);
    audioSynth.stopSustainedChord();
  };

  const toggleHold = () => {
    setHoldEnabled((prev) => {
      const next = !prev;
      if (!next && isSustaining) {
        setIsSustaining(false);
        audioSynth.stopSustainedChord();
      }
      return next;
    });
  };

  const triggerStrumIndex = (idx: number) => {
    if (idx < 0 || idx >= selectedChord.harpFreqs.length || idx === activeString) return;
    setActiveString(idx);
    audioSynth.playHarpStrumNote(selectedChord.harpFreqs[idx]);
  };

  const handleStrumPointerMove = (clientY: number) => {
    const el = strumRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const rel = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
    // Bottom = low note (index 0), top = high note (index 13), matching real Omnichord harp
    const idx = selectedChord.harpFreqs.length - 1 - Math.floor(rel * selectedChord.harpFreqs.length);
    triggerStrumIndex(idx);
  };

  const playKey = (idx: number) => {
    const k = PIANO_KEYS[idx];
    if (!k) return;
    setActiveKeyIdx(idx);
    audioSynth.enableIfDisabled();
    audioSynth.playPianoNote(k.freq);
    window.setTimeout(() => setActiveKeyIdx((cur) => (cur === idx ? null : cur)), 180);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toUpperCase();
      const idx = PIANO_KEYS.findIndex((p) => p.keyHint === k);
      if (idx !== -1) playKey(idx);
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      audioSynth.stopSustainedChord();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Suzuki Omnichord OM-84 & Piano"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-4xl max-h-[94vh] overflow-y-auto p-4 sm:p-6`}
      >
        {/* Header */}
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
              SUZUKI OMNICHORD · 36 ACCORDI + STRUMPLATE 14 CORDE
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <Music className="h-5 w-5 sm:h-6 sm:w-6" />
              Omnichord MVCCA
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              audioSynth.stopSustainedChord();
              onClose();
            }}
            aria-label="Chiudi Omnichord"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Control Bar: HOLD/MEMORY LED + STOP + Active Chord Readout */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="omnichord-hold-btn"
              onClick={toggleHold}
              aria-pressed={holdEnabled}
              className={`px-3.5 py-2 text-xs font-extrabold flex items-center gap-2 cursor-pointer transition-transform ${
                isRiso
                  ? `border-2 border-[#181818] ${
                      holdEnabled ? 'bg-[#FFB511] text-[#181818] shadow-[3px_3px_0_#181818]' : 'bg-[#FAF7F0] text-[#181818]'
                    }`
                  : `rounded-xl border ${
                      holdEnabled ? 'bg-[#FFB511] text-[#1E242E] shadow-md border-transparent' : 'bg-white text-[#1E242E] border-black/15'
                    }`
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block w-2.5 h-2.5 rounded-full border border-[#181818] ${
                  holdEnabled ? 'bg-[#FF1E56] shadow-[0_0_8px_#FF1E56]' : 'bg-black/20'
                }`}
              />
              <span>HOLD / MEMORY: {holdEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              data-testid="omnichord-stop-btn"
              onClick={handleStopChord}
              className="riso-btn px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>STOP</span>
            </button>
          </div>

          <div className="text-xs font-extrabold flex items-center gap-2">
            <span className="opacity-70">Accordo attivo:</span>
            <span
              data-testid="omnichord-active-chord"
              className={`px-2.5 py-1 text-white ${isRiso ? 'border-2 border-[#181818]' : 'rounded-lg'}`}
              style={{ backgroundColor: selectedChord.color }}
            >
              {selectedChord.name} {isSustaining ? '♪' : ''}
            </span>
          </div>
        </div>

        {/* Main Instrument Body: 36-Chord Matrix (Left) + Vertical 14-String Strumplate (Right) */}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[2.3fr_1fr] gap-4 items-stretch">
          {/* 36-Chord Matrix (3 rows x 12 chromatic roots) */}
          <div
            className={`p-3 sm:p-4 overflow-x-auto ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#F4EFE3] dark:bg-[#222638]'
                : 'rounded-2xl bg-black/5 dark:bg-white/5 border border-black/10'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider opacity-75 mb-2.5">
              <span>1. Matrice 36 Accordi (C → B)</span>
              <span>{holdEnabled ? 'Clicca per tenere in Hold' : 'Tieni premuto per suonare'}</span>
            </div>

            <div className="min-w-[540px] space-y-2">
              {/* Root Column Headers */}
              <div className="grid grid-cols-[58px_repeat(12,minmax(0,1fr))] gap-1 text-center text-[10px] font-extrabold opacity-70">
                <div />
                {OMNICHORD_ROOTS.map((r) => (
                  <div key={r}>{r}</div>
                ))}
              </div>

              {QUALITY_ROWS.map((row) => (
                <div
                  key={row.quality}
                  className="grid grid-cols-[58px_repeat(12,minmax(0,1fr))] gap-1 items-center"
                >
                  <div className="text-[10px] font-extrabold uppercase opacity-80 pr-1">
                    {row.label}
                  </div>
                  {OMNICHORD_ROOTS.map((root) => {
                    const chord = chordBank.find(
                      (c) => c.root === root && c.quality === row.quality
                    )!;
                    const active = selectedChord.id === chord.id;
                    const lit = active && isSustaining;
                    return (
                      <button
                        key={chord.id}
                        type="button"
                        data-testid={`chord-${chord.id}`}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleChordDown(chord);
                        }}
                        onPointerUp={handleChordRelease}
                        onPointerLeave={handleChordRelease}
                        onPointerCancel={handleChordRelease}
                        className={`py-2 px-0.5 text-[11px] font-extrabold text-center cursor-pointer select-none transition-transform ${
                          isRiso
                            ? `border-2 border-[#181818] ${
                                active
                                  ? 'text-white shadow-[2px_2px_0_#181818] -translate-y-0.5'
                                  : 'bg-[#FAF7F0] text-[#181818] hover:bg-white'
                              }`
                            : `rounded-lg border ${
                                active
                                  ? 'text-white shadow-md scale-[1.04] border-transparent'
                                  : 'bg-white text-[#1E242E] border-black/15 hover:bg-white/90'
                              }`
                        } ${lit ? 'ring-2 ring-[#FFB511]' : ''}`}
                        style={active ? { backgroundColor: chord.color } : undefined}
                      >
                        {chord.name}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Vertical 14-String Electronic Harp Strumplate */}
          <div
            className={`p-3.5 sm:p-4 flex flex-col justify-between ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#181818] text-[#FAF7F0]'
                : 'rounded-2xl bg-[#1E242E] text-white shadow-inner'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider mb-2">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#FFB511]" />
                2. Strumplate (14 corde)
              </span>
              <span className="text-[#FFB511]">{selectedChord.name}</span>
            </div>

            <div
              ref={strumRef}
              data-testid="omnichord-strumplate"
              onPointerDown={(e) => {
                setStrumming(true);
                e.currentTarget.setPointerCapture?.(e.pointerId);
                handleStrumPointerMove(e.clientY);
              }}
              onPointerMove={(e) => {
                // Trigger smoothly on drag OR when hovering with mouse button/touch active
                if (strumming || e.buttons > 0 || e.pointerType === 'mouse') {
                  if (strumming || e.buttons > 0) {
                    handleStrumPointerMove(e.clientY);
                  }
                }
              }}
              onPointerUp={() => {
                setStrumming(false);
                setActiveString(null);
              }}
              onPointerCancel={() => {
                setStrumming(false);
                setActiveString(null);
              }}
              onPointerLeave={() => {
                setStrumming(false);
                setActiveString(null);
              }}
              className={`flex flex-col justify-between gap-1 h-52 sm:h-56 p-2 touch-none select-none cursor-ns-resize ${
                isRiso ? 'border border-[#FAF7F0]/30 bg-[#252525]' : 'rounded-xl bg-black/35'
              }`}
            >
              {[...selectedChord.harpFreqs].reverse().map((_, revIdx) => {
                const idx = selectedChord.harpFreqs.length - 1 - revIdx;
                const lit = activeString === idx;
                return (
                  <div
                    key={idx}
                    onPointerEnter={() => {
                      // Allow effortless glide across the harp plate with mouse or drag!
                      triggerStrumIndex(idx);
                    }}
                    className={`w-full flex-1 flex items-center justify-between px-2 transition-colors ${
                      isRiso ? '' : 'rounded-sm'
                    }`}
                    style={{
                      backgroundColor: lit
                        ? selectedChord.color
                        : idx % 2 === 0
                          ? 'rgba(255,255,255,0.22)'
                          : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <span className="text-[9px] font-bold opacity-60 tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="h-[1px] flex-1 mx-2 bg-white/35" />
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] opacity-75 mt-2">
              Scorri su e giù con dito o mouse sulla placca verticale per arpeggiare {selectedChord.name}.
            </p>
          </div>
        </div>

        {/* Playable 9-Key Piano Row */}
        <div className="mt-4">
          <div className="text-xs font-extrabold uppercase tracking-wider opacity-75 mb-2">
            3. Tastiera Piano (Clicca o usa tasti A – L)
          </div>
          <div className="grid grid-cols-9 gap-1.5">
            {PIANO_KEYS.map((k, idx) => {
              const lit = activeKeyIdx === idx;
              return (
                <button
                  key={k.note}
                  type="button"
                  onClick={() => playKey(idx)}
                  className={`py-3 px-1 text-center font-extrabold cursor-pointer transition-transform ${
                    isRiso
                      ? `border-2 border-[#181818] ${
                          lit
                            ? 'bg-[#FFB511] text-[#181818] translate-y-0.5'
                            : 'bg-[#FAF7F0] text-[#181818] shadow-[2px_2px_0_#181818]'
                        }`
                      : `rounded-b-xl border border-black/15 ${
                          lit
                            ? 'bg-[#FFB511] text-[#1E242E] translate-y-0.5'
                            : 'bg-white text-[#1E242E] shadow-sm hover:bg-[#FAF7F0]'
                        }`
                  }`}
                >
                  <div className="text-xs">{k.note}</div>
                  <div className="text-[10px] opacity-60 mt-1">[{k.keyHint}]</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
