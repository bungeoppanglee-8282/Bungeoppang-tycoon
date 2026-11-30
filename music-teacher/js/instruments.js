// Guitar chords: frets low E -> high e, -1 = muted. Standard tuning MIDI.
export const TUNING = [40, 45, 50, 55, 59, 64];
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// Chord types: intervals from the root (9/11/13 written above the octave); `opt` tones may be left out of a voicing.
export const TYPES = {
  '': { iv: [0, 4, 7] }, m: { iv: [0, 3, 7] }, dim: { iv: [0, 3, 6] }, aug: { iv: [0, 4, 8] },
  sus4: { iv: [0, 5, 7] }, sus2: { iv: [0, 2, 7] },
  // 6 chords need their 5th (C-E-A alone is Am/C) and lose ties to the m7 with the same notes (C-D-F-A over C = Dm7/C, not F6/C)
  6: { iv: [0, 4, 7, 9], bias: -1.5 }, m6: { iv: [0, 3, 7, 9], bias: -1.5 },
  7: { iv: [0, 4, 7, 10], opt: [7] }, maj7: { iv: [0, 4, 7, 11], opt: [7] }, m7: { iv: [0, 3, 7, 10], opt: [7] },
  '7sus4': { iv: [0, 5, 7, 10], opt: [7] }, add9: { iv: [0, 4, 7, 14], opt: [7] },
  9: { iv: [0, 4, 7, 10, 14], opt: [7] }, m9: { iv: [0, 3, 7, 10, 14], opt: [7] }, maj9: { iv: [0, 4, 7, 11, 14], opt: [7] },
  11: { iv: [0, 4, 7, 10, 14, 17], opt: [4, 7] }, m11: { iv: [0, 3, 7, 10, 14, 17], opt: [7, 14] },
};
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
const E_SHAPE = {
  '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], maj7: [0, -1, 1, 1, 0, -1], m7: [0, 2, 0, 0, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0], sus2: [0, 2, 4, 4, 0, 0], dim: [0, 1, 2, 0, -1, -1], aug: [0, 3, 2, 1, 1, 0],
  6: [0, 2, 2, 1, 2, 0], m6: [0, 2, 2, 0, 2, 0], add9: [0, 2, 4, 1, 0, 0], '7sus4': [0, 2, 0, 2, 0, 0],
  9: [0, 2, 0, 1, 3, 2], m9: [0, 2, 0, 0, 0, 2], maj9: [0, 2, 1, 1, 0, 2], 11: [0, 0, 0, 2, 0, 2], m11: [0, 0, 0, 0, 0, 0],
};
const A_SHAPE = {
  '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], 7: [-1, 0, 2, 0, 2, 0], maj7: [-1, 0, 2, 1, 2, 0], m7: [-1, 0, 2, 0, 1, 0],
  sus4: [-1, 0, 2, 2, 3, 0], sus2: [-1, 0, 2, 2, 0, 0], dim: [-1, 0, 1, 2, 1, -1], aug: [-1, 0, 3, 2, 2, 1],
  6: [-1, 0, 2, 2, 2, 2], m6: [-1, 0, 2, 2, 1, 2], add9: [-1, 0, 2, 4, 2, 0], '7sus4': [-1, 0, 2, 0, 3, 0],
  9: [-1, 0, 2, 4, 2, 3], m9: [-1, 0, 2, 4, 1, 3], maj9: [-1, 0, 2, 4, 2, 4], 11: [-1, 0, 0, 4, 3, 3], m11: [-1, 0, 0, 0, 1, 0],
};

export const pitchClasses = notes => [...new Set(notes.map(n => n % 12))].sort((a, b) => a - b);
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pcOf = n => (ROOTS.includes(n) ? ROOTS.indexOf(n) : SHARP.indexOf(n));
// "C", "Am7", "Cadd9/E" -> { root, type, bass } (bass = -1 when it is the root)
export function parseChord(name) {
  const m = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/.exec(name || '');
  if (!m || pcOf(m[1]) < 0 || !(m[2] in TYPES)) return null;
  const bass = m[3] ? pcOf(m[3]) : -1;
  return bass === -2 ? null : { root: pcOf(m[1]), type: m[2], bass };
}
export const chordIntervals = name => { const c = parseChord(name); return c ? TYPES[c.type].iv : []; };
export const chordTones = name => { const c = parseChord(name); return c ? TYPES[c.type].iv.map(i => (c.root + i) % 12) : []; };
function baseShape(c, plain) {
  if (CHORDS[plain]) return CHORDS[plain];
  const shapes = [[4, E_SHAPE[c.type]], [9, A_SHAPE[c.type]]].map(([base, tpl]) => {
    const off = (c.root - base + 12) % 12;
    return tpl.map(f => (f < 0 ? -1 : f + off));
  });
  return shapes.sort((a, b) => Math.max(...a) - Math.max(...b))[0]; // lowest position wins
}
export function chordShape(name) {
  const c = parseChord(name);
  if (!c) return null;
  const shape = baseShape(c, name.split('/')[0]);
  if (c.bass < 0) return shape;
  // slash chord: put the bass on the lowest string that can reach it near the shape, mute the strings below
  const fretted = shape.filter(f => f > 0), lo = Math.min(...fretted, 99), hi = Math.max(...shape, 0);
  for (let s = 0; s < 3; s++) for (let f = 0; f <= Math.max(hi + 1, 4); f++) {
    if ((TUNING[s] + f) % 12 !== c.bass) continue;
    if (f > 0 && Math.max(hi, f) - Math.min(lo, f) > 4) continue; // out of a hand's reach
    const out = shape.slice(); out[s] = f;
    for (let k = 0; k < s; k++) out[k] = -1;
    return out;
  }
  return shape; // shortcut: no reachable bass, show the plain chord; upgrade by searching other positions
}
export const chordNotes = name => (chordShape(name) || []).map((f, i) => (f < 0 ? null : TUNING[i] + f)).filter(n => n !== null);

// Name the chord in a set of MIDI notes. Required tones must all sound; optional ones add a little;
// extra notes cost; a root in the bass helps. A bass outside the chord becomes a slash chord (C/B).
export function nameChord(notes) {
  const pcs = pitchClasses(notes);
  if (pcs.length < 3) return null;
  const bass = Math.min(...notes) % 12;
  let best = null, bestScore = 3; // below this the window is mostly melody, not a chord
  for (const root of pcs) for (const [type, { iv, opt = [], bias = 0 }] of Object.entries(TYPES)) {
    const all = iv.map(i => (root + i) % 12), req = iv.filter(i => !opt.includes(i)).map(i => (root + i) % 12);
    if (!req.every(x => pcs.includes(x))) continue;
    const optHit = opt.map(i => (root + i) % 12).filter(x => pcs.includes(x)).length;
    for (const outside of [false, true]) {
      if (outside && all.includes(bass)) continue;
      const rest = outside ? pcs.filter(x => x !== bass) : pcs;
      const extra = rest.filter(x => !all.includes(x)).length;
      // root in the bass +1; an inversion (C/E) -1; a foreign bass (C/B) -2: the simplest reading wins ties
      const score = req.length * 2 + optHit - extra * 3 + (root === bass ? 1 : outside ? -2 : -1) + bias;
      if (score > bestScore) { bestScore = score; best = ROOTS[root] + type + (root === bass ? '' : '/' + ROOTS[bass]); }
    }
  }
  return best;
}

// Chord of a time window: name it from notes held through most of the window so passing melody
// notes do not turn C into Cadd9; broken-chord accompaniment (nothing held) falls back to every note.
export function windowChord(notes, a, b) {
  const inWin = notes.filter(n => n.time < b && n.end > a);
  const held = inWin.filter(n => Math.min(n.end, b) - Math.max(n.time, a) >= 0.75 * (b - a));
  return nameChord((pitchClasses(held.map(n => n.midi)).length >= 3 ? held : inWin).map(n => n.midi));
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
