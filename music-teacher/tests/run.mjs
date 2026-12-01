// Run: node music-teacher/tests/run.mjs
import assert from 'node:assert/strict';
import { parseMidi, noteName } from '../js/midi.js';
import { analysePcm } from '../js/pitch.js';
import { compare } from '../js/compare.js';
import { parseCommand } from '../js/commands.js';
import { encodeWav } from '../js/wav.js';
import { STRINGS } from '../js/i18n.js';
import { FLUTE, FLUTE_RANGE, windowChord, nameChord, chordNotes, chordShape, chordTones, ROOTS, TYPES, pitchClasses } from '../js/instruments.js';
import { parseYouTubeId, staffPos, scoreLayout } from '../js/util.js';
import { SONGS } from '../js/songs.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('midi: format 1, PPQ 480, tempo 120 -> 60 bpm change, running status', () => {
  const vlq = v => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
  const trk = ev => { const d = ev.flat(); return [0x4d, 0x54, 0x72, 0x6b, 0, 0, d.length >> 8, d.length & 255, ...d]; };
  const t0 = trk([[0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20], [...vlq(960), 0xff, 0x51, 3, 0x0f, 0x42, 0x40], [0, 0xff, 0x2f, 0]]);
  // C4 at 0 for 480 ticks; E4 at 960 (running status note-off via vel 0)
  const t1 = trk([[0, 0x90, 60, 100], [...vlq(480), 60, 0], [...vlq(480), 0x90, 64, 90], [...vlq(480), 0x80, 64, 0], [0, 0xff, 0x2f, 0]]);
  const bytes = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0, ...t0, ...t1]);
  const notes = parseMidi(bytes.buffer);
  assert.equal(notes.length, 2);
  assert.deepEqual(notes.map(x => [x.midi, +x.time.toFixed(3), +x.end.toFixed(3)]), [[60, 0, 0.5], [64, 1, 2]]);
  assert.throws(() => parseMidi(new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 2, 0, 1, 0x01, 0xe0]).buffer), /format 2/);
});

ok('pitch: C major triad (C4 E4 G4) from synthetic piano-like tones', () => {
  const rate = 16000, pcm = new Float32Array(rate);
  for (const m of [60, 64, 67]) { const f = 440 * 2 ** ((m - 69) / 12); for (let i = 0; i < pcm.length; i++) for (let h = 1; h <= 3; h++) pcm[i] += Math.sin(2 * Math.PI * f * h * i / rate) / (h * 3); }
  const frames = analysePcm(pcm, rate, 0.14, 4096);
  assert.ok(frames.length > 3);
  assert.deepEqual(frames[2].notes, [60, 64, 67]);
});

ok('pitch: silence yields no notes', () => {
  assert.deepEqual(analysePcm(new Float32Array(16000), 16000, 0.14, 4096)[0].notes, []);
});

ok('compare: ok / missed / late / early', () => {
  const ref = [{ midi: 60, time: 1 }, { midi: 62, time: 2 }, { midi: 64, time: 3 }, { midi: 65, time: 4 }];
  const fr = [{ t: 1.05, notes: [60] }, { t: 3.5, notes: [64] }, { t: 3.6, notes: [65] }];
  const r = compare(ref, fr);
  assert.equal(r.ok, 1); assert.equal(r.score, 25);
  assert.deepEqual(r.issues.map(i => i.kind), ['missed', 'late', 'early']);
  assert.equal(compare([], fr).score, 0);
});

ok('commands: 4 languages, wake word required, specific before generic', () => {
  assert.equal(parseCommand('재생', 'ko'), null);
  assert.deepEqual(parseCommand('선생님 재생', 'ko'), { cmd: 'play', value: undefined });
  assert.deepEqual(parseCommand('선생님 속도 0.5배', 'ko'), { cmd: 'speed', value: 0.5 });
  assert.equal(parseCommand('선생님 녹음 시작', 'ko').cmd, 'recStart');
  assert.equal(parseCommand('선생님 구간 시작', 'ko').cmd, 'loopStart');
  assert.equal(parseCommand('선생님 녹음 재생', 'ko').cmd, 'recPlay');
  assert.equal(parseCommand('선생님 메트로놈 켜', 'ko').cmd, 'metroOn');
  assert.deepEqual(parseCommand('선생님 템포 120', 'ko'), { cmd: 'tempo', value: 120 });
  assert.equal(parseCommand('선생님 합쳐 듣기', 'ko').cmd, 'mixPlay');
  assert.equal(parseCommand('Teacher start recording', 'en').cmd, 'recStart');
  assert.equal(parseCommand('teacher metronome off', 'en').cmd, 'metroOff');
  assert.equal(parseCommand('老师 播放', 'zh').cmd, 'play');
  assert.equal(parseCommand('老師 開始錄音', 'zh').cmd, 'recStart');
  assert.equal(parseCommand('先生 録音開始', 'ja').cmd, 'recStart');
  assert.equal(parseCommand('先生 フルート', 'ja').cmd, 'flute');
  assert.equal(parseCommand('선생님 아무말', 'ko').cmd, 'unknown');
});

ok('youtube ids: watch, youtu.be, shorts, embed, live, junk', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [`https://www.youtube.com/watch?v=${id}&t=3`, `youtu.be/${id}`, `https://youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`, `https://m.youtube.com/live/${id}?si=x`, id])
    assert.equal(parseYouTubeId(u), id, u);
  assert.equal(parseYouTubeId('https://evil.com/watch?v=' + id), null);
  assert.equal(parseYouTubeId('hello'), null);
});

ok('wav: header + clamped samples', () => {
  const ch = [Float32Array.from([0, 1, -1, 2])];
  const v = new DataView(encodeWav({ numberOfChannels: 1, sampleRate: 8000, length: 4, getChannelData: c => ch[c] }));
  assert.equal(v.byteLength, 52); assert.equal(v.getUint32(24, true), 8000);
  assert.deepEqual([0, 1, 2, 3].map(i => v.getInt16(44 + i * 2, true)), [0, 32767, -32768, 32767]);
});

ok('i18n: every language has every Korean key', () => {
  for (const l of ['en', 'zh', 'ja']) assert.deepEqual(Object.keys(STRINGS[l]).filter(k => !(k in STRINGS.ko)), [], l), assert.deepEqual(Object.keys(STRINGS.ko).filter(k => !(k in STRINGS[l])), [], l);
});

ok('flute: chromatic C4..C6 covered', () => {
  for (let m = FLUTE_RANGE[0]; m <= FLUTE_RANGE[1]; m++) assert.ok(FLUTE[m], noteName(m));
});

ok('guitar: chord match + staff geometry', () => {
  assert.equal(nameChord(chordNotes('G')), 'G');
  assert.equal(nameChord([57, 60, 64]), 'Am');
  assert.equal(nameChord([60, 64, 67, 71]), 'Cmaj7');
  assert.equal(nameChord([48, 65, 67, 72]), 'Csus4');
  assert.equal(nameChord([62, 66, 69]), 'D');
  assert.equal(nameChord([60, 64]), null);
  assert.equal(staffPos(64).y, 100); assert.equal(staffPos(77).y, 60); assert.deepEqual(staffPos(60).ledgers, [110]);
  assert.equal(staffPos(43).y, 180); assert.equal(staffPos(61).sharp, true);
});

ok('every root x chord type has a guitar shape that plays exactly its chord tones', () => {
  for (const r of ROOTS) for (const type of Object.keys(TYPES)) {
    const name = r + type, shape = chordShape(name);
    assert.ok(shape && shape.length === 6, name);
    const played = pitchClasses(chordNotes(name)), tones = chordTones(name), root = tones[0];
    assert.ok(played.every(p => tones.includes(p)), name + ' plays a wrong note');
    // optional tones (the 5th, and the 3rd/9th of 11 chords) may be left out, as real voicings do
    const opt = (TYPES[type].opt || []).map(i => (root + i) % 12);
    assert.ok(tones.filter(p => !opt.includes(p)).every(p => played.includes(p)), name + ' misses a chord tone');
    assert.ok(Math.max(...shape) <= 15, name + ' too high');
  }
});

ok('slash chords: bass note is the lowest string, rest stays in the chord', () => {
  for (const r of ROOTS) for (const type of ['', 'm', '7']) {
    const tones = chordTones(r + type);
    for (const bass of [tones[1], tones[2]]) {
      const name = `${r}${type}/${ROOTS[bass]}`, notes = chordNotes(name);
      assert.equal(Math.min(...notes) % 12, bass, name + ' bass');
      assert.ok(pitchClasses(notes).every(p => tones.includes(p)), name + ' wrong note');
    }
  }
  assert.deepEqual(chordShape('C/E'), [0, 3, 2, 0, 1, 0]);
  assert.deepEqual(chordShape('G/B'), [-1, 2, 0, 0, 0, 3]);
  assert.deepEqual(chordShape('D/F#'), [2, -1, 0, 2, 3, 2]);
});

ok('naming: tensions, inversions and slash basses', () => {
  assert.equal(nameChord([52, 60, 67, 72]), 'C/E');
  assert.equal(nameChord([47, 55, 62, 67]), 'G/B');
  assert.equal(nameChord([48, 62, 64, 67]), 'Cadd9');
  assert.equal(nameChord([48, 64, 70, 74]), 'C9');
  assert.equal(nameChord([45, 60, 64, 67, 71]), 'Am9');
  assert.equal(nameChord([48, 64, 67, 69]), 'C6');
  assert.equal(nameChord([48, 64, 69]), 'Am/C');
  assert.equal(nameChord([45, 60, 64, 67]), 'Am7');
  assert.equal(nameChord([43, 60, 62, 65]), 'G7sus4');
  assert.equal(nameChord([43, 60, 62, 65, 69]), 'G11');
  assert.equal(nameChord([47, 60, 64, 67]), 'Cmaj7/B');
});

ok('built-in songs: sorted notes, melody and left hand line up, chords read back', () => {
  for (const s of SONGS) {
    const notes = s.notes(), beat = 60 / s.bpm;
    assert.ok(notes.length > 20, s.id);
    assert.ok(notes.every((n, i) => n.end > n.time && (i === 0 || notes[i - 1].time <= n.time)), s.id + ' order');
    const melodyEnd = Math.max(...notes.filter(n => n.midi >= 60).map(n => n.end)), lhEnd = Math.max(...notes.filter(n => n.midi < 60).map(n => n.end));
    assert.ok(Math.abs(melodyEnd - lhEnd) < beat, s.id + ' melody and chords end together');
    for (const k of ['ko', 'en', 'zh', 'ja']) assert.ok(s.title[k] && s.by[k], s.id + ' ' + k);
  }
  // every written chord span reads back as that chord, not a melody-coloured tension
  for (const s of SONGS) {
    const notes = s.notes(), wrong = notes.spans.filter(sp => sp.name !== '-' && windowChord(notes, sp.a, sp.b) !== sp.name);
    assert.deepEqual(wrong.map(sp => `${sp.name}@${sp.a.toFixed(1)}s read ${windowChord(notes, sp.a, sp.b)}`), [], s.id);
  }
  // broken-chord (arpeggio) accompaniment: nothing is held, so every note counts
  const arp = [48, 55, 52, 55].map((m, k) => ({ midi: m, time: k * 0.25, end: k * 0.25 + 0.24 }));
  assert.equal(windowChord(arp, 0, 1), 'C');
});

ok('Hanon pack: rising figure, mirrored fall, hands an octave apart', () => {
  const rh = id => SONGS.find(s => s.id === id).notes().filter(n => n.midi >= 60 && n.time < 99).map(n => n.midi);
  const h1 = SONGS.find(s => s.id === 'hanon-1').notes(), r1 = h1.filter((n, i) => i % 2 === 1).map(n => n.midi), l1 = h1.filter((n, i) => i % 2 === 0).map(n => n.midi);
  assert.deepEqual(r1.slice(0, 8), [60, 64, 65, 67, 69, 67, 65, 64]); // C E F G A G F E
  assert.deepEqual(r1.slice(112, 120), [91, 88, 86, 84, 83, 84, 86, 88]); // G E D C B C D E, two octaves up
  assert.equal(r1.at(-1), 60);
  assert.ok(l1.every((m, i) => r1[i] - m === 12));
  assert.deepEqual(rh('hanon-2').slice(0, 8), [60, 64, 69, 67, 65, 67, 65, 64]); // C E A G F G F E
  assert.deepEqual(rh('hanon-3').slice(0, 8), [60, 64, 69, 67, 65, 64, 65, 67]); // C E A G F E F G
});

ok('score layout: systems of 6 s', () => {
  assert.deepEqual(scoreLayout(0, 6), { sys: 0, frac: 0 });
  assert.deepEqual(scoreLayout(9, 6), { sys: 1, frac: 0.5 });
  assert.deepEqual(scoreLayout(-1, 6), { sys: 0, frac: 0 });
});

console.log(`${n} checks passed`);
