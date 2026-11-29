export type ChordQuality = 'major' | 'minor' | '7th';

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
      // Keep warm pad voicing centered around C3–B4 (MIDI 48..66)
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
