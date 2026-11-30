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
];
