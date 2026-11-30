// Guitar chords: frets low E -> high e, -1 = muted. Standard tuning MIDI.
export const TUNING = [40, 45, 50, 55, 59, 64];
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const TYPES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], aug: [0, 4, 8] };
// Open-position shapes people actually learn first; everything else falls back to a movable barre shape.
export const CHORDS = {
  C: [-1, 3, 2, 0, 1, 0], G: [3, 2, 0, 0, 0, 3], Am: [-1, 0, 2, 2, 1, 0], F: [1, 3, 3, 2, 1, 1],
  Dm: [-1, -1, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0], D: [-1, -1, 0, 2, 3, 2], A: [-1, 0, 2, 2, 2, 0],
  E: [0, 2, 2, 1, 0, 0], G7: [3, 2, 0, 0, 0, 1], C7: [-1, 3, 2, 3, 1, 0], Bm: [-1, 2, 4, 4, 3, 2],
  Csus4: [-1, 3, 3, 0, 1, 1], Dsus4: [-1, -1, 0, 2, 3, 3], Dsus2: [-1, -1, 0, 2, 3, 0], Asus4: [-1, 0, 2, 2, 3, 0],
  Asus2: [-1, 0, 2, 2, 0, 0], Esus4: [0, 2, 2, 2, 0, 0], Gsus4: [3, -1, 0, 0, 1, 3], Am7: [-1, 0, 2, 0, 1, 0],
  Em7: [0, 2, 0, 0, 0, 0], Dm7: [-1, -1, 0, 2, 1, 1], Cmaj7: [-1, 3, 2, 0, 0, 0], Fmaj7: [-1, -1, 3, 2, 1, 0],
  D7: [-1, -1, 0, 2, 1, 2], A7: [-1, 0, 2, 0, 2, 0], E7: [0, 2, 0, 1, 0, 0], B7: [-1, 2, 1, 2, 0, 2],
};
// Movable shapes, frets relative to the root on the low E string (E shape) or the A string (A shape).
const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], maj7: [0, -1, 1, 1, 0, -1], m7: [0, 2, 0, 0, 0, 0], sus4: [0, 2, 2, 2, 0, 0], sus2: [0, 2, 4, 4, 0, 0], dim: [0, 1, 2, 0, -1, -1], aug: [0, 3, 2, 1, 1, 0] };
const A_SHAPE = { '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], 7: [-1, 0, 2, 0, 2, 0], maj7: [-1, 0, 2, 1, 2, 0], m7: [-1, 0, 2, 0, 1, 0], sus4: [-1, 0, 2, 2, 3, 0], sus2: [-1, 0, 2, 2, 0, 0], dim: [-1, 0, 1, 2, 1, -1], aug: [-1, 0, 3, 2, 2, 1] };

export const pitchClasses = notes => [...new Set(notes.map(n => n % 12))].sort((a, b) => a - b);
export function parseChord(name) {
  const m = /^([A-G](?:#|b)?)(.*)$/.exec(name || '');
  const root = m ? ROOTS.indexOf(m[1]) : -1;
  return root < 0 || !(m[2] in TYPES) ? null : { root, type: m[2] };
}
export const chordTones = name => { const c = parseChord(name); return c ? TYPES[c.type].map(i => (c.root + i) % 12) : []; };
export function chordShape(name) {
  if (CHORDS[name]) return CHORDS[name];
  const c = parseChord(name);
  if (!c) return null;
  const shapes = [[4, E_SHAPE[c.type]], [9, A_SHAPE[c.type]]].map(([base, tpl]) => {
    const off = (c.root - base + 12) % 12;
    return tpl.map(f => (f < 0 ? -1 : f + off));
  });
  return shapes.sort((a, b) => Math.max(...a) - Math.max(...b))[0]; // lowest position wins
}
export const chordNotes = name => (chordShape(name) || []).map((f, i) => (f < 0 ? null : TUNING[i] + f)).filter(n => n !== null);

// Name the chord in a set of MIDI notes: every chord tone must be present; extra notes cost, a root in the bass helps.
export function nameChord(notes) {
  const pcs = pitchClasses(notes);
  if (pcs.length < 3) return null;
  const bass = Math.min(...notes) % 12;
  let best = null, bestScore = 3; // below this the window is mostly melody, not a chord
  for (const root of pcs) for (const [type, iv] of Object.entries(TYPES)) {
    const tones = iv.map(i => (root + i) % 12);
    if (!tones.every(x => pcs.includes(x))) continue;
    const score = tones.length * 2 - pcs.filter(x => !tones.includes(x)).length * 3 + (root === bass ? 1 : 0);
    if (score > bestScore) { bestScore = score; best = ROOTS[root] + type; }
  }
  return best;
}

// Boehm flute basic fingerings C4..C6. Keys: T thumb B, Tb thumb Bb, L1 L2 L3, Gs (L pinky G#),
// R1 R2 R3, Eb (R pinky), foot: 'C' | 'C#' roller keys.
const F = (keys, foot) => ({ keys: keys.split(' ').filter(Boolean), foot });
const LOW = {
  60: F('T L1 L2 L3 R1 R2 R3', 'C'), 61: F('T L1 L2 L3 R1 R2 R3', 'C#'), 62: F('T L1 L2 L3 R1 R2 R3'),
  63: F('T L1 L2 L3 R1 R2 R3 Eb'), 64: F('T L1 L2 L3 R1 R2 Eb'), 65: F('T L1 L2 L3 R1 Eb'),
  66: F('T L1 L2 L3 R3 Eb'), 67: F('T L1 L2 L3 Eb'), 68: F('T L1 L2 L3 Gs Eb'), 69: F('T L1 L2 Eb'),
  70: F('Tb L1 Eb'), 71: F('T L1 Eb'), 72: F('L1 Eb'), 73: F('Eb'),
};
export const FLUTE = {
  ...LOW,
  74: F('T L2 L3 R1 R2 R3'), 75: F('T L2 L3 R1 R2 R3 Eb'),
  ...Object.fromEntries([64, 65, 66, 67, 68, 69, 70, 71, 72].map(n => [n + 12, LOW[n]])),
};
export const FLUTE_RANGE = [60, 84];
