import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  buildWaveShaperCurve,
} from '../games/omnichordChords';

interface Props {
  themeStyle: ThemeStyle;
  onClose: () => void;
}

type TouchLayoutMode = 'two_hands' | 'one_hand';

interface IsolatedChordEngine {
  ctx: AudioContext;
  fxInput: GainNode;
  preGain: GainNode;
  shaper: WaveShaperNode;
  toneFilter: BiquadFilterNode;
  chorusLfo: OscillatorNode;
  chorusWet: GainNode;
  outGain: GainNode;
  activeOscs: OscillatorNode[];
  activeGain: GainNode | null;
  activeFilter: BiquadFilterNode | null;
  fadeTimeouts: Set<number>;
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

function applyChordFxParams(
  engine: IsolatedChordEngine,
  mode: OmnichordDistortionMode,
  drive01: number,
  tone01: number
): void {
  const t = engine.ctx.currentTime;
  const drive = Math.max(0, Math.min(1, drive01));
  const tone = Math.max(0, Math.min(1, tone01));

  engine.shaper.curve = buildWaveShaperCurve(mode, drive);

  const preVal =
    mode === 'clean'
      ? 1.0
      : mode === 'chorus'
        ? 1.05
        : mode === 'overdrive'
          ? 1.15 + drive * 0.85
          : mode === 'fuzz'
            ? 1.3 + drive * 1.1
            : 1.1 + drive * 0.4;

  const outVal =
    mode === 'fuzz' ? 0.62 : mode === 'overdrive' ? 0.78 : mode === 'bitcrush' ? 0.72 : 0.94;

  engine.preGain.gain.setTargetAtTime(preVal, t, 0.02);
  engine.outGain.gain.setTargetAtTime(outVal, t, 0.02);

  const minCutoff = mode === 'fuzz' || mode === 'overdrive' ? 720 : 950;
  const maxCutoff = mode === 'bitcrush' ? 6800 : 7600;
  const cutoff = minCutoff * Math.pow(maxCutoff / minCutoff, tone);
  engine.toneFilter.frequency.setTargetAtTime(cutoff, t, 0.025);

  const chorusMix = mode === 'chorus' ? 0.58 + drive * 0.35 : 0;
  engine.chorusWet.gain.setTargetAtTime(chorusMix, t, 0.03);
}

export const OmnichordModal: React.FC<Props> = ({ themeStyle, onClose }) => {
  const isRiso = themeStyle === 'riso';
  const chordBank = useMemo(() => buildOmnichordBank(14), []);

  const [selectedChord, setSelectedChord] = useState<OmnichordChordDef>(chordBank[0]);
  const [holdEnabled, setHoldEnabled] = useState(true);
  const [isSustaining, setIsSustaining] = useState(false);
  const [activeVoiceCount, setActiveVoiceCount] = useState(0);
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

  // Completely isolated AudioContext + active chord oscillators inside useRef
  // so React re-renders NEVER interrupt or recreate playing notes.
  const chordEngineRef = useRef<IsolatedChordEngine | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const holdEnabledRef = useRef(holdEnabled);
  holdEnabledRef.current = holdEnabled;
  const fxParamsRef = useRef({ fxMode, fxDrive, fxTone });
  fxParamsRef.current = { fxMode, fxDrive, fxTone };

  const stopChord = useCallback((immediate = false) => {
    const engine = chordEngineRef.current;
    if (!engine) {
      setActiveVoiceCount(0);
      return;
    }

    const oldOscs = engine.activeOscs;
    const oldGain = engine.activeGain;
    const oldFilter = engine.activeFilter;
    engine.activeOscs = [];
    engine.activeGain = null;
    engine.activeFilter = null;
    setActiveVoiceCount(0);

    if (!oldGain && oldOscs.length === 0) return;

    const cleanupNodes = () => {
      oldOscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
      try {
        oldFilter?.disconnect();
        oldGain?.disconnect();
      } catch {
        // ignore
      }
    };

    if (immediate) {
      cleanupNodes();
      return;
    }

    if (oldGain) {
      const now = engine.ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
        // Gentle ~30ms exponential fade out
        oldGain.gain.setTargetAtTime(0.0001, now, 0.008);
      } catch {
        // ignore
      }
    }

    const timerId = window.setTimeout(() => {
      engine.fadeTimeouts.delete(timerId);
      cleanupNodes();
    }, 45);
    engine.fadeTimeouts.add(timerId);
  }, []);

  const ensureChordEngine = useCallback((): IsolatedChordEngine | null => {
    if (chordEngineRef.current) {
      if (chordEngineRef.current.ctx.state === 'suspended') {
        void chordEngineRef.current.ctx.resume();
      }
      return chordEngineRef.current;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const fxInput = ctx.createGain();
    fxInput.gain.value = 1.0;

    const preGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.oversample = '2x';

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.Q.value = 0.85;

    const outGain = ctx.createGain();
    outGain.gain.value = 0.92;

    const chorusDelay = ctx.createDelay(0.1);
    chorusDelay.delayTime.value = 0.019;
    const chorusLfo = ctx.createOscillator();
    chorusLfo.type = 'sine';
    chorusLfo.frequency.value = 0.52;
    const chorusDepth = ctx.createGain();
    chorusDepth.gain.value = 0.0055;
    const chorusWet = ctx.createGain();
    chorusWet.gain.value = 0;

    chorusLfo.connect(chorusDepth);
    chorusDepth.connect(chorusDelay.delayTime);
    chorusLfo.start();

    fxInput.connect(preGain);
    preGain.connect(shaper);
    shaper.connect(toneFilter);
    toneFilter.connect(outGain);

    toneFilter.connect(chorusDelay);
    chorusDelay.connect(chorusWet);
    chorusWet.connect(outGain);

    outGain.connect(ctx.destination);

    const engine: IsolatedChordEngine = {
      ctx,
      fxInput,
      preGain,
      shaper,
      toneFilter,
      chorusLfo,
      chorusWet,
      outGain,
      activeOscs: [],
      activeGain: null,
      activeFilter: null,
      fadeTimeouts: new Set<number>(),
    };
    applyChordFxParams(
      engine,
      fxParamsRef.current.fxMode,
      fxParamsRef.current.fxDrive,
      fxParamsRef.current.fxTone
    );
    chordEngineRef.current = engine;
    return engine;
  }, []);

  const startChord = useCallback(
    (chord: OmnichordChordDef) => {
      const engine = ensureChordEngine();
      if (!engine || chord.chordFreqs.length === 0) return;

      // Gently fade out previous chord (30ms) without interfering with new oscillators
      stopChord(false);

      const now = engine.ctx.currentTime;
      const warmFilter = engine.ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.setValueAtTime(1450, now);
      warmFilter.Q.value = 0.78;

      const chordGain = engine.ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      // Smooth attack to 0.18 with NO scheduled stop timer -> sustains continuously until stopped
      chordGain.gain.setTargetAtTime(0.18, now, 0.03);

      warmFilter.connect(chordGain);
      chordGain.connect(engine.fxInput);

      const oscs: OscillatorNode[] = [];

      // Warm sub-root octave anchor
      const subOsc = engine.ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(chord.chordFreqs[0] * 0.5, now);
      const subGain = engine.ctx.createGain();
      subGain.gain.value = 0.34;
      subOsc.connect(subGain);
      subGain.connect(warmFilter);
      subOsc.start(now);
      oscs.push(subOsc);

      chord.chordFreqs.forEach((f, idx) => {
        const osc = engine.ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(idx % 2 === 0 ? -4.5 : 4.5, now);
        const voiceGain = engine.ctx.createGain();
        voiceGain.gain.value = idx === 0 ? 0.38 : 0.24;
        osc.connect(voiceGain);
        voiceGain.connect(warmFilter);
        osc.start(now);
        oscs.push(osc);
      });

      engine.activeOscs = oscs;
      engine.activeGain = chordGain;
      engine.activeFilter = warmFilter;
      setActiveVoiceCount(oscs.length);
    },
    [ensureChordEngine, stopChord]
  );

  // Sync FX bus parameters without ever stopping active sustained notes
  useEffect(() => {
    audioSynth.setOmnichordFx(fxMode, fxDrive, fxTone);
    if (chordEngineRef.current) {
      applyChordFxParams(chordEngineRef.current, fxMode, fxDrive, fxTone);
    }
  }, [fxMode, fxDrive, fxTone]);

  // Only clean up audio on genuine component unmount
  useEffect(() => {
    return () => {
      const engine = chordEngineRef.current;
      if (engine) {
        engine.fadeTimeouts.forEach((tid) => window.clearTimeout(tid));
        engine.fadeTimeouts.clear();
        engine.activeOscs.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // ignore
          }
        });
        try {
          engine.chorusLfo.stop();
          void engine.ctx.close();
        } catch {
          // ignore
        }
        chordEngineRef.current = null;
      }
    };
  }, []);

  const handleChordDown = (
    chord: OmnichordChordDef,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    setActivePointerChordId(e.pointerId);
    setSelectedChord(chord);
    setIsSustaining(true);
    startChord(chord);
  };

  const handleChordUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerChordId === e.pointerId) {
      setActivePointerChordId(null);
    }
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (!holdEnabledRef.current) {
      setIsSustaining(false);
      stopChord(false);
    }
  };

  const handleStopChord = () => {
    setIsSustaining(false);
    setActivePointerChordId(null);
    stopChord(false);
  };

  const toggleHold = () => {
    setHoldEnabled((prev) => {
      const next = !prev;
      holdEnabledRef.current = next;
      if (!next && isSustaining && activePointerChordId === null) {
        setIsSustaining(false);
        stopChord(false);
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
      const idx = Math.floor(relX * n);
      triggerStrumIndex(idx);
    } else {
      if (rect.height <= 0) return;
      const relY = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
      const idx = n - 1 - Math.floor(relY * n);
      triggerStrumIndex(idx);
    }
  };

  const playKey = useCallback((idx: number) => {
    const k = PIANO_KEYS[idx];
    if (!k) return;
    setActiveKeyIdx(idx);
    audioSynth.enableIfDisabled();
    audioSynth.playPianoNote(k.freq);
    window.setTimeout(() => setActiveKeyIdx((cur) => (cur === idx ? null : cur)), 180);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toUpperCase();
      const idx = PIANO_KEYS.findIndex((p) => p.keyHint === k);
      if (idx !== -1) playKey(idx);
      if (e.key === 'Escape') {
        stopChord(false);
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [playKey, stopChord]);

  const activePreset =
    OMNICHORD_EFFECT_PRESETS.find((p) => p.id === fxMode) ?? OMNICHORD_EFFECT_PRESETS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Suzuki Omnichord OM-84 & FX"
        data-testid="omnichord-dialog"
        data-sustaining={isSustaining ? 'true' : 'false'}
        data-hold={holdEnabled ? 'true' : 'false'}
        data-active-voices={activeVoiceCount}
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
                stopChord(false);
                onCloseRef.current();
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
              {selectedChord.name} {isSustaining ? '♪ ATTIVO' : ''}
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

          {/* 14-String Electronic Harp Strumplate */}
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
