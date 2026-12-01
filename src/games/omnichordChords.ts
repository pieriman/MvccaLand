export type ChordQuality = 'major' | 'minor' | '7th';

export type OmnichordDistortionMode =
  | 'clean'
  | 'overdrive'
  | 'fuzz'
  | 'chorus'
  | 'bitcrush';

export interface OmnichordEffectPreset {
  id: OmnichordDistortionMode;
  label: string;
  shortLabel: string;
  desc: string;
}

export const OMNICHORD_EFFECT_PRESETS: OmnichordEffectPreset[] = [
  { id: 'clean', label: 'Clean', shortLabel: 'Clean', desc: 'Suono Suzuki originale caldo' },
  { id: 'overdrive', label: 'Overdrive', shortLabel: 'Drive', desc: 'Saturazione valvolare morbida' },
  { id: 'fuzz', label: 'Fuzz', shortLabel: 'Fuzz', desc: 'Distorsione sporca e graffiante' },
  { id: 'chorus', label: 'Space Chorus', shortLabel: 'Space', desc: 'Coro spaziale etereo con LFO' },
  { id: 'bitcrush', label: 'Bitcrush', shortLabel: '8-Bit', desc: 'Granulosità lo-fi a gradini' },
];

export interface OmnichordChordDef {
  id: string;
  root: string;
  quality: ChordQuality;
  name: string;
  chordFreqs: number[];
  harpFreqs: number[];
  color: string;
}

export const OMNICHORD_ROOTS = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

const ROOT_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

const QUALITY_INTERVALS: Record<ChordQuality, number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  '7th': [0, 4, 7, 10],
};

const QUALITY_COLORS: Record<ChordQuality, string> = {
  major: '#E85D4A',
  minor: '#0078BF',
  '7th': '#FF48B0',
};

function midiToFreq(midi: number): number {
  return Math.round(440 * Math.pow(2, (midi - 69) / 12) * 100) / 100;
}

export function buildOmnichordBank(harpStringCount = 14): OmnichordChordDef[] {
  const bank: OmnichordChordDef[] = [];
  const qualities: ChordQuality[] = ['major', 'minor', '7th'];

  for (const quality of qualities) {
    const intervals = QUALITY_INTERVALS[quality];
    for (const root of OMNICHORD_ROOTS) {
      const semi = ROOT_SEMITONES[root];
      // Warm organ voicing centered around C3–B3 (MIDI 48..59) + intervals
      const baseMidi = 48 + semi;
      const chordFreqs = intervals.map((iv) => midiToFreq(baseMidi + iv));

      // Build ascending 14-string crystalline harp arpeggio across ~3.5 octaves
      const harpFreqs: number[] = [];
      let octave = 0;
      let idxInChord = 0;
      while (harpFreqs.length < harpStringCount) {
        const noteMidi = 60 + semi + intervals[idxInChord] + octave * 12;
        harpFreqs.push(midiToFreq(noteMidi));
        idxInChord++;
        if (idxInChord >= intervals.length) {
          idxInChord = 0;
          octave++;
        }
      }

      const suffix = quality === 'major' ? '' : quality === 'minor' ? 'm' : '7';
      const name = `${root}${suffix}`;
      bank.push({
        id: name,
        root,
        quality,
        name,
        chordFreqs,
        harpFreqs,
        color: QUALITY_COLORS[quality],
      });
    }
  }

  return bank;
}

/**
 * Generates a real WaveShaper transfer curve for the Web Audio API distortion stage.
 */
export function buildWaveShaperCurve(
  mode: OmnichordDistortionMode,
  drive01: number,
  samples = 1025
): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buf);
  const drive = Math.max(0, Math.min(1, drive01));

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    if (mode === 'clean') {
      curve[i] = x;
    } else if (mode === 'chorus') {
      // Subtle tape warmth saturation before modulated chorus delay
      const g = 1 + drive * 1.4;
      curve[i] = Math.tanh(x * g) / Math.tanh(g);
    } else if (mode === 'overdrive') {
      const k = 1.8 + drive * 14;
      // Slightly asymmetrical soft-clipping tube drive
      const shaped = x >= 0 ? Math.tanh(x * k) : Math.tanh(x * k * 0.88);
      curve[i] = shaped / Math.tanh(k);
    } else if (mode === 'fuzz') {
      const k = 4 + drive * 36;
      // Hard asymmetrical fuzz clipping + slight harmonic fold
      const boosted = x * k + 0.18 * drive * Math.sin(x * Math.PI * 3);
      curve[i] = Math.max(-0.92, Math.min(0.92, Math.tanh(boosted) * 1.05));
    } else {
      // Bitcrush staircase quantizer (fewer steps at higher drive)
      const steps = Math.max(2, Math.round(24 - drive * 20));
      const gain = 1 + drive * 1.6;
      const clamped = Math.max(-1, Math.min(1, x * gain));
      curve[i] = Math.round(clamped * steps) / steps;
    }
  }
  return curve;
}
