import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Music, Sparkles, Square, Sliders, Hand } from 'lucide-react';
import { ThemeStyle } from '../types/config';
import { audioSynth } from '../world/audioSynth';
import {
  ChordQuality,
  OMNICHORD_EFFECT_PRESETS,
  OMNICHORD_ROOTS,
  OmnichordChordDef,
  OmnichordDistortionMode,
  buildOmnichordBank,
} from '../games/omnichordChords';

interface Props {
  themeStyle: ThemeStyle;
  onClose: () => void;
}

type TouchLayoutMode = 'two_hands' | 'one_hand';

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
  const [activePointerChordId, setActivePointerChordId] = useState<number | null>(null);

  const [layoutMode, setLayoutMode] = useState<TouchLayoutMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 680 ? 'one_hand' : 'two_hands'
  );
  const [fxMode, setFxMode] = useState<OmnichordDistortionMode>('clean');
  const [fxDrive, setFxDrive] = useState(0.45);
  const [fxTone, setFxTone] = useState(0.72);

  const [activeString, setActiveString] = useState<number | null>(null);
  const [strumming, setStrumming] = useState(false);
  const [activeKeyIdx, setActiveKeyIdx] = useState<number | null>(null);
  const strumRef = useRef<HTMLDivElement | null>(null);

  // Keep Web Audio WaveShaperNode / FX bus synchronized in real time
  useEffect(() => {
    audioSynth.setOmnichordFx(fxMode, fxDrive, fxTone);
  }, [fxMode, fxDrive, fxTone]);

  const handleChordDown = (
    chord: OmnichordChordDef,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setActivePointerChordId(e.pointerId);
    setSelectedChord(chord);
    setIsSustaining(true);
    audioSynth.startSustainedChord(chord.chordFreqs);
  };

  const handleChordUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerChordId === e.pointerId) {
      setActivePointerChordId(null);
    }
    if (!holdEnabled) {
      setIsSustaining(false);
      audioSynth.stopSustainedChord();
    }
  };

  const handleStopChord = () => {
    setIsSustaining(false);
    setActivePointerChordId(null);
    audioSynth.stopSustainedChord();
  };

  const toggleHold = () => {
    setHoldEnabled((prev) => {
      const next = !prev;
      if (!next && isSustaining && activePointerChordId === null) {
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

  const handleStrumMove = (clientX: number, clientY: number) => {
    const el = strumRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const n = selectedChord.harpFreqs.length;

    if (layoutMode === 'one_hand') {
      if (rect.width <= 0) return;
      const relX = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
      // Left = bass note (#1), Right = brightest note (#14) for thumb sweep
      const idx = Math.floor(relX * n);
      triggerStrumIndex(idx);
    } else {
      if (rect.height <= 0) return;
      const relY = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
      // Bottom = low note (#1), Top = high note (#14) like real vertical Strumplate
      const idx = n - 1 - Math.floor(relY * n);
      triggerStrumIndex(idx);
    }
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

  const activePreset = OMNICHORD_EFFECT_PRESETS.find((p) => p.id === fxMode) ?? OMNICHORD_EFFECT_PRESETS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Suzuki Omnichord OM-84 & FX"
        className={`${
          isRiso ? 'riso-box' : 'riso-box rounded-2xl'
        } w-full max-w-5xl max-h-[95vh] overflow-y-auto p-3.5 sm:p-5`}
      >
        {/* Header + 1-Hand / 2-Hand Touch Layout Toggle */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p
              className={`text-[11px] font-extrabold uppercase tracking-wider ${
                isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
              }`}
            >
              SUZUKI OMNICHORD · 36 ACCORDI + STRUMPLATE + DISTORSIONI
            </p>
            <h2 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
              <Music className="h-5 w-5" />
              Omnichord Studio MVCCA
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Touch Ergonomic Mode Switch: 2 Mani vs 1 Mano */}
            <div
              role="group"
              aria-label="Layout touch 1 o 2 mani"
              data-testid="omnichord-layout-switch"
              className={`flex items-center p-0.5 ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818]'
                  : 'rounded-xl bg-black/5 dark:bg-white/10 border border-black/15'
              }`}
            >
              <button
                type="button"
                data-testid="omnichord-layout-two-hands"
                onClick={() => setLayoutMode('two_hands')}
                className={`px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                  layoutMode === 'two_hands'
                    ? isRiso
                      ? 'bg-[#0078BF] text-[#FAF7F0]'
                      : 'bg-[#2C6B9E] text-white rounded-lg shadow-sm'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                <span>2 Mani</span>
              </button>
              <button
                type="button"
                data-testid="omnichord-layout-one-hand"
                onClick={() => setLayoutMode('one_hand')}
                className={`px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                  layoutMode === 'one_hand'
                    ? isRiso
                      ? 'bg-[#FF48B0] text-[#FAF7F0]'
                      : 'bg-[#E85D4A] text-white rounded-lg shadow-sm'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                <span>1 Mano</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                audioSynth.stopSustainedChord();
                onClose();
              }}
              aria-label="Chiudi Omnichord"
              className="riso-btn px-2.5 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Transport & FX Strip: HOLD/MEMORY + STOP + Distortion Selector + Drive/Tone */}
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-2.5 items-center">
          {/* Left: HOLD + STOP + Chord Readout */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="omnichord-hold-btn"
              onClick={toggleHold}
              aria-pressed={holdEnabled}
              className={`px-3 py-1.5 text-xs font-extrabold flex items-center gap-2 cursor-pointer transition-transform ${
                isRiso
                  ? `border-2 border-[#181818] ${
                      holdEnabled
                        ? 'bg-[#FFB511] text-[#181818] shadow-[2px_2px_0_#181818]'
                        : 'bg-[#FAF7F0] text-[#181818]'
                    }`
                  : `rounded-xl border ${
                      holdEnabled
                        ? 'bg-[#FFB511] text-[#1E242E] shadow-sm border-transparent'
                        : 'bg-white text-[#1E242E] border-black/15'
                    }`
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block w-2.5 h-2.5 rounded-full border border-[#181818] ${
                  holdEnabled ? 'bg-[#FF1E56] shadow-[0_0_8px_#FF1E56]' : 'bg-black/20'
                }`}
              />
              <span>HOLD: {holdEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              data-testid="omnichord-stop-btn"
              onClick={handleStopChord}
              className="riso-btn px-3 py-1.5 text-xs font-extrabold flex items-center gap-1.5"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>STOP</span>
            </button>

            <span
              data-testid="omnichord-active-chord"
              className={`px-2.5 py-1 text-xs font-extrabold text-white ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-lg'
              }`}
              style={{ backgroundColor: selectedChord.color }}
            >
              {selectedChord.name} {isSustaining ? '♪ HOLD' : ''}
            </span>
          </div>

          {/* Right: Distortion / FX Rack (WaveShaperNode + Chorus + Tone/Drive) */}
          <div
            data-testid="omnichord-fx-rack"
            className={`px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#EFE9DA] dark:bg-[#222638]'
                : 'rounded-xl bg-black/5 dark:bg-white/10 border border-black/10'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-70 mr-1 flex items-center gap-1">
                <Sliders className="h-3 w-3" />
                FX:
              </span>
              {OMNICHORD_EFFECT_PRESETS.map((preset) => {
                const active = fxMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`omnichord-fx-${preset.id}`}
                    title={preset.desc}
                    onClick={() => setFxMode(preset.id)}
                    className={`px-2 py-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
                      isRiso
                        ? `border border-[#181818] ${
                            active ? 'bg-[#FF48B0] text-white' : 'bg-[#FAF7F0] text-[#181818]'
                          }`
                        : `rounded-lg ${
                            active
                              ? 'bg-[#E85D4A] text-white shadow-sm'
                              : 'bg-white/80 text-[#1E242E] hover:bg-white'
                          }`
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-[11px] font-extrabold">
              <label className="flex items-center gap-1.5">
                <span className="opacity-75">Drive</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(fxDrive * 100)}
                  onChange={(e) => setFxDrive(Number(e.target.value) / 100)}
                  aria-label="Drive Distorsione"
                  data-testid="omnichord-drive-slider"
                  className="w-16 sm:w-20 accent-[#FF48B0] cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="opacity-75">Tone</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(fxTone * 100)}
                  onChange={(e) => setFxTone(Number(e.target.value) / 100)}
                  aria-label="Tone Filtro"
                  data-testid="omnichord-tone-slider"
                  className="w-16 sm:w-20 accent-[#0078BF] cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>

        {/* MAIN ERGONOMIC BODY: 2 MANI (Side-by-side Split) vs 1 MANO (Stacked Thumb Grid + Wide Bar) */}
        <div
          data-testid="omnichord-instrument-body"
          data-layout={layoutMode}
          className={
            layoutMode === 'two_hands'
              ? 'mt-3 grid grid-cols-1 md:grid-cols-[2.15fr_1fr] gap-3 items-stretch'
              : 'mt-3 flex flex-col gap-3'
          }
        >
          {/* 36-Chord Tactile Matrix */}
          <div
            className={`p-2.5 sm:p-3.5 ${
              isRiso
                ? 'border-2 border-[#181818] bg-[#F4EFE3] dark:bg-[#222638]'
                : 'rounded-2xl bg-black/5 dark:bg-white/5 border border-black/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider opacity-75 mb-2">
              <span>
                1. 36 Accordi Reali ({holdEnabled ? 'Hold Attivo' : 'Suona solo finché premi'})
              </span>
              <span className="text-[10px] opacity-80">Timbro: {activePreset.label}</span>
            </div>

            {layoutMode === 'one_hand' ? (
              /* 1-Hand Portrait-Friendly Matrix: 6 columns per half-octave so every pad is large & thumb-friendly */
              <div className="space-y-2">
                {QUALITY_ROWS.map((row) => (
                  <div key={row.quality} className="space-y-1">
                    <div className="text-[10px] font-extrabold uppercase opacity-70">
                      {row.label}
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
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
                            onPointerDown={(e) => handleChordDown(chord, e)}
                            onPointerUp={handleChordUpOrCancel}
                            onPointerCancel={handleChordUpOrCancel}
                            className={`h-10 text-xs font-extrabold text-center cursor-pointer select-none touch-none transition-transform ${
                              isRiso
                                ? `border-2 border-[#181818] ${
                                    active
                                      ? 'text-white shadow-[2px_2px_0_#181818]'
                                      : 'bg-[#FAF7F0] text-[#181818]'
                                  }`
                                : `rounded-lg border ${
                                    active
                                      ? 'text-white shadow-md scale-[1.03] border-transparent'
                                      : 'bg-white text-[#1E242E] border-black/15'
                                  }`
                            } ${lit ? 'ring-2 ring-[#FFB511]' : ''}`}
                            style={active ? { backgroundColor: chord.color } : undefined}
                          >
                            {chord.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* 2-Hands Split Matrix: 3 Rows (Major / Minor / 7th) x 12 Chromatic Roots */
              <div className="overflow-x-auto">
                <div className="min-w-[500px] space-y-2">
                  <div className="grid grid-cols-[54px_repeat(12,minmax(0,1fr))] gap-1 text-center text-[10px] font-extrabold opacity-70">
                    <div />
                    {OMNICHORD_ROOTS.map((r) => (
                      <div key={r}>{r}</div>
                    ))}
                  </div>

                  {QUALITY_ROWS.map((row) => (
                    <div
                      key={row.quality}
                      className="grid grid-cols-[54px_repeat(12,minmax(0,1fr))] gap-1 items-center"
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
                            onPointerDown={(e) => handleChordDown(chord, e)}
                            onPointerUp={handleChordUpOrCancel}
                            onPointerCancel={handleChordUpOrCancel}
                            className={`h-11 px-0.5 text-[11px] font-extrabold text-center cursor-pointer select-none touch-none transition-transform ${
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
            )}
          </div>

          {/* 14-String Electronic Harp Strumplate (Vertical in 2-Mani, Horizontal Thumb Bar in 1-Mano) */}
          <div
            className={`p-3 sm:p-3.5 flex flex-col justify-between ${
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
                handleStrumMove(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (strumming || e.buttons > 0) {
                  handleStrumMove(e.clientX, e.clientY);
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
              className={`touch-none select-none p-2 ${
                layoutMode === 'one_hand'
                  ? 'flex flex-row items-stretch justify-between gap-1 h-24 w-full cursor-ew-resize'
                  : 'flex flex-col justify-between gap-1 h-64 w-full cursor-ns-resize'
              } ${isRiso ? 'border border-[#FAF7F0]/30 bg-[#252525]' : 'rounded-xl bg-black/35'}`}
            >
              {(layoutMode === 'one_hand'
                ? selectedChord.harpFreqs
                : [...selectedChord.harpFreqs].reverse()
              ).map((_, mapIdx) => {
                const idx =
                  layoutMode === 'one_hand'
                    ? mapIdx
                    : selectedChord.harpFreqs.length - 1 - mapIdx;
                const lit = activeString === idx;
                return (
                  <div
                    key={idx}
                    onPointerEnter={() => {
                      if (strumming) triggerStrumIndex(idx);
                    }}
                    className={`${
                      layoutMode === 'one_hand'
                        ? 'flex-1 h-full flex flex-col items-center justify-between py-1.5'
                        : 'w-full flex-1 flex items-center justify-between px-2'
                    } transition-colors ${isRiso ? '' : 'rounded-sm'}`}
                    style={{
                      backgroundColor: lit
                        ? selectedChord.color
                        : idx % 2 === 0
                          ? 'rgba(255,255,255,0.24)'
                          : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <span className="text-[9px] font-bold opacity-65 tabular-nums">
                      {idx + 1}
                    </span>
                    <span
                      className={
                        layoutMode === 'one_hand'
                          ? 'w-[1px] flex-1 my-1 bg-white/35'
                          : 'h-[1px] flex-1 mx-2 bg-white/35'
                      }
                    />
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] opacity-75 mt-2">
              {layoutMode === 'one_hand'
                ? `Modalità 1 Mano: scorri a destra e sinistra col pollice per arpeggiare ${selectedChord.name}.`
                : `Modalità 2 Mani: seleziona gli accordi a sinistra e strimpella verticalmente a destra.`}
            </p>
          </div>
        </div>

        {/* Playable 9-Key Piano Row */}
        <div className="mt-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-75 mb-1.5">
            3. Tastiera Melodica (Clicca o usa tasti A – L)
          </div>
          <div className="grid grid-cols-9 gap-1 sm:gap-1.5">
            {PIANO_KEYS.map((k, idx) => {
              const lit = activeKeyIdx === idx;
              return (
                <button
                  key={k.note}
                  type="button"
                  onClick={() => playKey(idx)}
                  className={`py-2.5 px-0.5 text-center font-extrabold cursor-pointer transition-transform ${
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
                  <div className="text-[11px] sm:text-xs">{k.note}</div>
                  <div className="text-[9px] opacity-60 mt-0.5">[{k.keyHint}]</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
