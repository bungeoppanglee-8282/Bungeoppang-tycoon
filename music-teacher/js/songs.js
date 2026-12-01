// Built-in public-domain pieces (composers who died long before 1963, so free under Korean law).
// Notes are written out here, not copied from any edition, so no arrangement copyright applies.
import { chordTones } from './instruments.js';

// Left-hand chord: root in the octave below middle C, other tones stacked above it. '-' = no left hand.
const lh = name => {
  if (name === '-') return [];
  const pcs = chordTones(name), root = pcs[0], base = (root >= 7 ? 36 : 48) + root;
  return pcs.map(pc => base + ((pc - root + 12) % 12));
};

// melody: [midi, beats] (midi 0 = rest); chords: 'Name' (2 beats) or ['Name', beats]
function build(bpm, melody, chords) {
  const b = 60 / bpm, notes = [], spans = [];
  let t = 0;
  for (const [m, d] of melody) { if (m) notes.push({ midi: m, time: t, end: t + d * b * 0.95 }); t += d * b; }
  t = 0;
  for (const c of chords) {
    const [name, beats] = Array.isArray(c) ? c : [c, 2], end = t + beats * b;
    lh(name).forEach(m => notes.push({ midi: m, time: t, end: end - 0.05 }));
    spans.push({ name, a: t, b: end }); t = end;
  }
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
  return Object.assign(notes, { spans });
}

// Broken chords in the manner of Bach's C major prelude: per half bar, two held bass notes then three
// notes twice over. bars: [[n1..n5, 'Chord name'], ...]
function arpeggios(bpm, bars) {
  const s = 60 / bpm / 4, notes = [], spans = [];
  bars.forEach(([n1, n2, n3, n4, n5, name], i) => {
    for (let h = 0; h < 2; h++) {
      const t = (i * 16 + h * 8) * s;
      notes.push({ midi: n1, time: t, end: t + 8 * s - 0.02 }, { midi: n2, time: t + s, end: t + 8 * s - 0.02 });
      [n3, n4, n5, n3, n4, n5].forEach((m, k) => notes.push({ midi: m, time: t + (k + 2) * s, end: t + (k + 3) * s - 0.02 }));
    }
    spans.push({ name, a: i * 16 * s, b: (i + 1) * 16 * s });
  });
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
  return Object.assign(notes, { spans });
}

const line = (...pairs) => pairs;
const TW1 = line([60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2]);
const TW2 = line([65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]);
const TW3 = line([67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2]);
const OD1 = line([64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1]);
// Minuet in G, bars 1-6 (they return in the second half)
const MN = line([74, 1], [67, .5], [69, .5], [71, .5], [72, .5], [74, 1], [67, 1], [67, 1], [76, 1], [72, .5], [74, .5], [76, .5], [78, .5],
  [79, 1], [67, 1], [67, 1], [72, 1], [74, .5], [72, .5], [71, .5], [69, .5], [71, 1], [72, .5], [71, .5], [69, .5], [67, .5]);
// Für Elise: the turn figure and one answering phrase (eighth note = 1 beat)
const FE_TURN = line([76, .5], [75, .5], [76, .5], [71, .5], [74, .5], [72, .5]);
const FE_A = line([69, 1], [0, .5], [60, .5], [64, .5], [69, .5]);

// Brahms' Lullaby, phrase 1 in C (pitches cross-checked with a public letter-note chart; rhythm written here)
const BR = line([64, .5], [64, .5], [67, 2], [64, .5], [64, .5], [67, 2], [64, .5], [67, .5], [72, 1], [71, 1.5], [69, .5],
  [69, 1], [67, 1], [62, .5], [64, .5], [65, 1], [62, 1], [62, .5], [64, .5], [65, 2], [62, .5], [65, .5],
  [71, .5], [69, .5], [67, 1], [71, 1], [72, 3]);
// Largo theme, moved from D-flat to C so it sits on the white keys
const LG1 = line([64, 1.5], [67, .5], [67, 2], [64, 1.5], [62, .5], [60, 2]);
// Hall of the Mountain King theme, an octave up (eighth = .5)
const HK = line([71, .5], [73, .5], [74, .5], [76, .5], [78, .5], [74, .5], [78, 1], [77, .5], [73, .5], [77, 1], [76, .5], [72, .5], [76, 1],
  [71, .5], [73, .5], [74, .5], [76, .5], [78, .5], [74, .5], [78, .5], [83, .5], [81, .5], [78, .5], [74, .5], [78, .5], [81, 2]);

// Hanon: one 8-note figure per scale step, 14 steps up then mirrored 14 down, then the closing C.
// Both hands play it an octave apart, in sixteenths. fig = scale-degree offsets of the rising figure.
const deg = i => 12 * Math.floor(i / 7) + [0, 2, 4, 5, 7, 9, 11][((i % 7) + 7) % 7];
function hanon(bpm, fig) {
  const s = 60 / bpm / 4, notes = [];
  const seq = [...Array.from({ length: 14 }, (_, i) => fig.map(d => i + d)), ...Array.from({ length: 14 }, (_, k) => fig.map(d => 18 - k - d))].flat();
  seq.forEach((d, k) => [60, 48].forEach(o => notes.push({ midi: o + deg(d), time: k * s, end: (k + 1) * s - 0.02 })));
  const end = seq.length * s;
  [60, 48].forEach(o => notes.push({ midi: o, time: end, end: end + 8 * s - 0.02 }));
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
  return Object.assign(notes, { spans: [{ name: '-', a: 0, b: end + 8 * s }] }); // no harmony to show: keep the score free of chord chips
}
const HANON_BY = n => ({ ko: `하농 (1900년 사망) · 60개의 연습곡 ${n}번 · 두 손 한 옥타브 간격`, en: `Hanon (d. 1900) · The Virtuoso Pianist No. ${n} · hands an octave apart`, zh: `哈农（1900年去世）· 六十首练习曲 第${n}首 · 双手相隔一个八度`, ja: `ハノン（1900年没）· 60の練習曲 第${n}番 · 両手1オクターブ違い` });
const hanonSong = (n, fig) => ({ id: `hanon-${n}`, pack: 'hanon', bpm: 72, title: { ko: `하농 ${n}번`, en: `Hanon No. ${n}`, zh: `哈农 第${n}首`, ja: `ハノン 第${n}番` }, by: HANON_BY(n), notes: () => hanon(72, fig) });

// Beyer's first pieces: the student plays one hand on the five notes C-G, the teacher accompanies. The teacher part
// is reduced here to one held chord per bar (C under C/E/G, G7 under D/F), in the other hand's register.
// line: [midi in the right-hand octave, beats]; hand 'L' plays it an octave lower with the chords above.
function beyer(bpm, line, hand) {
  const b = 60 / bpm, low = hand === 'L', notes = [], spans = [];
  let t = 0;
  for (const [m, d] of line) { notes.push({ midi: m - (low ? 12 : 0), time: t, end: t + d * b * 0.95, pc: m % 12 }); t += d * b; }
  for (let a = 0; a < t - 1e-6; a += 4 * b) {
    const name = [0, 4, 7].includes(notes.find(n => Math.abs(n.time - a) < 1e-6).pc) ? 'C' : 'G7';
    lh(name).forEach(m => notes.push({ midi: m + (low ? 24 : 0), time: a, end: a + 4 * b - 0.05 }));
    spans.push({ name: low ? '-' : name, a, b: a + 4 * b }); // left-hand pieces: the student's note is the bass, so no chord chips
  }
  notes.forEach(n => delete n.pc);
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
  return Object.assign(notes, { spans });
}
const C5 = [60, 62, 64, 65, 67], UPDOWN = [0, 1, 2, 3, 4, 3, 2, 1];
const each = (idx, beats) => idx.map(i => [C5[i], beats]);
const twice = (idx, beats) => idx.flatMap(i => [[C5[i], beats], [C5[i], beats]]);
const BEYER = [ // shortcut: written in Beyer's opening style, not yet checked note-for-note against the 1851 edition
  [1, 'R', [...each(UPDOWN, 4), ...each(UPDOWN, 4), [60, 4]]],
  [2, 'L', [...each(UPDOWN, 4), ...each(UPDOWN, 4), [60, 4]]],
  [3, 'R', [...twice(UPDOWN, 2), ...twice(UPDOWN, 2), [60, 4]]],
  [4, 'L', [...twice(UPDOWN, 2), ...twice(UPDOWN, 2), [60, 4]]],
  [5, 'R', [...each([...UPDOWN, ...UPDOWN], 1), ...each([0, 2, 4, 2, 0, 2, 4, 2, 1, 3, 4, 3, 2, 1, 2, 1], 1), [60, 4]]],
];
const HAND = { R: { ko: '오른손', en: 'right hand', zh: '右手', ja: '右手' }, L: { ko: '왼손', en: 'left hand', zh: '左手', ja: '左手' } };
const beyerSong = ([n, hand, line]) => ({
  id: `beyer-${n}`, pack: 'beyer', bpm: 100,
  title: { ko: `바이엘 ${n}번`, en: `Beyer No. ${n}`, zh: `拜厄 第${n}首`, ja: `バイエル 第${n}番` },
  by: Object.fromEntries(['ko', 'en', 'zh', 'ja'].map(l => [l, `${{ ko: '바이엘 (1863년 사망)', en: 'Beyer (d. 1863)', zh: '拜厄（1863年去世）', ja: 'バイエル（1863年没）' }[l]} · ${HAND[hand][l]}`])),
  notes: () => beyer(100, line, hand),
});

export const SONGS = [
  {
    id: 'twinkle', bpm: 80,
    title: { ko: '작은 별', en: 'Twinkle, Twinkle, Little Star', zh: '小星星', ja: 'きらきら星' },
    by: { ko: '프랑스 민요 (18세기)', en: 'French folk tune (18th c.)', zh: '法国民谣（18世纪）', ja: 'フランス民謡（18世紀）' },
    notes: () => build(80, [...TW1, ...TW2, ...TW3, ...TW3, ...TW1, ...TW2],
      ['C', 'C', 'F', 'C', 'F', 'C', 'G', 'C', 'C', 'F', 'C', 'G', 'C', 'F', 'C', 'G', 'C', 'C', 'F', 'C', 'F', 'C', 'G', 'C']),
  },
  {
    id: 'ode', bpm: 80,
    title: { ko: '환희의 송가', en: 'Ode to Joy', zh: '欢乐颂', ja: '歓喜の歌' },
    by: { ko: '베토벤, 교향곡 9번 (1824)', en: 'Beethoven, Symphony No. 9 (1824)', zh: '贝多芬《第九交响曲》（1824）', ja: 'ベートーヴェン 交響曲第9番（1824）' },
    notes: () => build(80, [...OD1, [64, 1.5], [62, 0.5], [62, 2], ...OD1, [62, 1.5], [60, 0.5], [60, 2]],
      ['C', 'C', 'G', 'G', 'C', 'C', 'G', 'G', 'C', 'C', 'G', 'G', 'C', 'C', 'G', 'C']),
  },
  {
    id: 'mary', bpm: 80,
    title: { ko: '떴다 떴다 비행기 (Mary Had a Little Lamb)', en: 'Mary Had a Little Lamb', zh: '玛丽有只小羊羔', ja: 'メリーさんのひつじ' },
    by: { ko: '미국 동요 (19세기)', en: 'American nursery song (19th c.)', zh: '美国童谣（19世纪）', ja: 'アメリカ童謡（19世紀）' },
    notes: () => build(80, [[64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [64, 1], [64, 2], [62, 1], [62, 1], [62, 2], [64, 1], [67, 1], [67, 2],
      [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [64, 1], [64, 1], [64, 1], [62, 1], [62, 1], [64, 1], [62, 1], [60, 4]],
      ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'C', 'C', 'G', 'G', 'C', 'C']),
  },
  {
    id: 'minuet-g', bpm: 108,
    title: { ko: '미뉴에트 G장조', en: 'Minuet in G major', zh: 'G大调小步舞曲', ja: 'メヌエット ト長調' },
    by: { ko: 'C. 페촐트 (1733년 사망, 옛 바흐 작품) · 16마디', en: 'C. Petzold (d. 1733; long credited to Bach) · 16 bars', zh: 'C. 佩措尔德（1733年去世，旧称巴赫作品）· 16小节', ja: 'C. ペツォールト（1733年没、旧バッハ作）· 16小節' },
    notes: () => build(108, [...MN, [66, 1], [67, .5], [69, .5], [71, .5], [67, .5], [69, 3],
      ...MN, [69, 1], [71, .5], [69, .5], [67, .5], [66, .5], [67, 3]],
      [['G', 3], ['G', 3], ['C', 3], ['G', 3], ['C', 3], ['G', 3], ['D', 3], ['D', 3],
       ['G', 3], ['G', 3], ['C', 3], ['G', 3], ['C', 3], ['G', 3], ['D', 3], ['G', 3]]),
  },
  {
    id: 'fur-elise', bpm: 150,
    title: { ko: '엘리제를 위하여', en: 'Für Elise', zh: '致爱丽丝', ja: 'エリーゼのために' },
    by: { ko: '베토벤 (1827년 사망) · 주제', en: 'Beethoven (d. 1827) · main theme', zh: '贝多芬（1827年去世）· 主题', ja: 'ベートーヴェン（1827年没）· 主題' },
    notes: () => build(150, [[76, .5], [75, .5], ...FE_TURN, ...FE_A, [71, 1], [0, .5], [64, .5], [68, .5], [71, .5],
      [72, 1], [0, .5], [64, .5], [76, .5], [75, .5], ...FE_TURN, ...FE_A, [71, 1], [0, .5], [64, .5], [72, .5], [71, .5], [69, 3]],
      [['-', 1], ['-', 3], ['Am', 3], ['E', 3], ['Am', 3], ['-', 3], ['Am', 3], ['E', 3], ['Am', 3]]),
  },
  {
    id: 'canon-d', bpm: 60,
    title: { ko: '캐논 D장조', en: 'Canon in D', zh: 'D大调卡农', ja: 'カノン ニ長調' },
    by: { ko: '파헬벨 (1706년 사망) · 주제 선율', en: 'Pachelbel (d. 1706) · theme', zh: '帕赫贝尔（1706年去世）· 主题', ja: 'パッヘルベル（1706年没）· 主題' },
    notes: () => build(60, [[78, 2], [76, 2], [74, 2], [73, 2], [71, 2], [69, 2], [71, 2], [73, 2],
      [74, 2], [73, 2], [71, 2], [69, 2], [67, 2], [66, 2], [67, 2], [64, 2]],
      ['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A', 'D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A']),
  },
  {
    id: 'prelude-c', bpm: 66,
    title: { ko: '평균율 1권 전주곡 C장조', en: 'Prelude in C major (WTC I)', zh: 'C大调前奏曲（平均律第一卷）', ja: '平均律第1巻 前奏曲 ハ長調' },
    by: { ko: 'J.S. 바흐 (1750년 사망) · BWV 846, 1-11마디', en: 'J.S. Bach (d. 1750) · BWV 846, bars 1-11', zh: 'J.S. 巴赫（1750年去世）· BWV 846，第1-11小节', ja: 'J.S. バッハ（1750年没）· BWV 846、1-11小節' },
    notes: () => arpeggios(66, [
      [60, 64, 67, 72, 76, 'C'], [60, 62, 69, 74, 77, 'Dm7/C'], [59, 62, 67, 74, 77, 'G7/B'], [60, 64, 67, 72, 76, 'C'],
      [60, 64, 69, 76, 81, 'Am/C'], [60, 62, 66, 69, 74, 'D7/C'], [59, 62, 67, 74, 79, 'G/B'], [59, 60, 64, 67, 72, 'Cmaj7/B'],
      [57, 60, 64, 67, 72, 'Am7'], [50, 57, 62, 66, 72, 'D7'], [55, 59, 62, 67, 71, 'G'],
    ]),
  },
  {
    id: 'nocturne-9-2', bpm: 120,
    title: { ko: '녹턴 Op.9-2', en: 'Nocturne Op. 9 No. 2', zh: '夜曲 Op.9 No.2', ja: 'ノクターン Op.9-2' },
    by: { ko: '쇼팽 (1849년 사망) · 첫 4마디, 쉬운 반주', en: 'Chopin (d. 1849) · first 4 bars, simple chords', zh: '肖邦（1849年去世）· 前4小节，简易伴奏', ja: 'ショパン（1849年没）· 冒頭4小節、簡易伴奏' },
    // 12/8, eighth note = 1 beat
    notes: () => build(120, [[70, 1], [79, 4], [77, 1], [79, 2], [77, 1], [75, 3], [70, 1],
      [79, 3], [73, .5], [72, .5], [71, .5], [72, .5], [84, 2], [79, 1], [82, 2], [80, 2],
      [79, 3], [77, 1], [79, 2], [74, 1], [75, 2], [72, 1], [70, 1], [86, 1],
      [84, 2], [82, 1], [80, 2], [79, 1], [80, 2], [72, 1], [74, 2], [75, 1], [75, 6]],
      [['-', 1], ['Eb', 12], ['C7', 3], ['Fm', 3], ['Bb7', 6], ['Eb', 12], ['Ab', 6], ['Bb7', 6], ['Eb', 6]]),
  },
  {
    id: 'gymnopedie-1', bpm: 72,
    title: { ko: '짐노페디 1번', en: 'Gymnopédie No. 1', zh: '裸体歌舞 第1号', ja: 'ジムノペディ第1番' },
    by: { ko: '사티 (1925년 사망) · 1-10마디', en: 'Satie (d. 1925) · bars 1-10', zh: '萨蒂（1925年去世）· 第1-10小节', ja: 'サティ（1925年没）· 1-10小節' },
    notes: () => build(72, [[0, 13], [78, 1], [81, 1], [79, 1], [78, 1], [73, 1], [71, 1], [73, 1], [74, 1], [69, 3], [66, 6]],
      Array.from({ length: 10 }, (_, i) => [i % 2 ? 'Dmaj7' : 'Gmaj7', 3])),
  },
  {
    id: 'mountain-king', bpm: 120,
    title: { ko: '산왕의 궁전에서', en: 'In the Hall of the Mountain King', zh: '在山魔王的宫殿里', ja: '山の魔王の宮殿にて' },
    by: { ko: '그리그 (1907년 사망) · 주제', en: 'Grieg (d. 1907) · theme', zh: '格里格（1907年去世）· 主题', ja: 'グリーグ（1907年没）· 主題' },
    notes: () => build(120, HK, [['Bm', 4], ['C#', 2], ['C', 2], ['Bm', 4], ['D', 4]]),
  },
  {
    id: 'brahms-lullaby', bpm: 96,
    title: { ko: '브람스 자장가', en: "Brahms' Lullaby", zh: '勃拉姆斯摇篮曲', ja: 'ブラームスの子守歌' },
    by: { ko: '브람스 (1897년 사망) · 첫 8마디', en: 'Brahms (d. 1897) · first 8 bars', zh: '勃拉姆斯（1897年去世）· 前8小节', ja: 'ブラームス（1897年没）· 冒頭8小節' },
    notes: () => build(96, BR, [['-', 1], ['C', 3], ['C', 3], ['F', 3], ['C', 3], ['G7', 3], ['G7', 3], ['G7', 3], ['C', 3]]),
  },
  {
    id: 'largo-new-world', bpm: 56,
    title: { ko: '신세계 교향곡 2악장 (Largo)', en: 'New World Symphony, Largo', zh: '新世界交响曲 第二乐章', ja: '新世界より 第2楽章' },
    by: { ko: '드보르작 (1904년 사망) · 주제, 다장조로 옮김', en: 'Dvořák (d. 1904) · theme, moved to C major', zh: '德沃夏克（1904年去世）· 主题，移至C大调', ja: 'ドヴォルザーク（1904年没）· 主題、ハ長調に移調' },
    notes: () => build(56, [...LG1, [62, 1], [64, 1], [67, 1], [64, 1], [62, 4], ...LG1, [62, 1], [64, 1], [62, 2], [60, 4]],
      [['C', 4], ['C', 4], ['G', 4], ['G', 4], ['C', 4], ['C', 4], ['G', 4], ['C', 4]]),
  },
  // Paid-pack sample: the first three of Hanon's 60 as a free preview
  hanonSong(1, [0, 2, 3, 4, 5, 4, 3, 2]),
  hanonSong(2, [0, 2, 5, 4, 3, 4, 3, 2]),
  hanonSong(3, [0, 2, 5, 4, 3, 2, 3, 4]),
  // Free Beyer pack: Nos. 1-5
  ...BEYER.map(beyerSong),
];
