// Built-in public-domain songs. Melodies and the simple left hand are written out here
// (no third-party transcription), so there is no arrangement copyright to clear.
const LH = { C: [48, 52, 55], F: [41, 45, 48], G: [43, 47, 50] }; // left-hand triads below middle C

// melody: [midi, beats] (midi 0 = rest); chords: one per 2 beats
function build(bpm, melody, chords) {
  const b = 60 / bpm, notes = [];
  let t = 0;
  for (const [m, d] of melody) { if (m) notes.push({ midi: m, time: t, end: t + d * b * 0.95 }); t += d * b; }
  chords.forEach((c, i) => LH[c].forEach(m => notes.push({ midi: m, time: i * 2 * b, end: (i + 1) * 2 * b - 0.05 })));
  return notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
}
const line = (...pairs) => pairs;
const TW1 = line([60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2]);
const TW2 = line([65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]);
const TW3 = line([67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2]);
const OD1 = line([64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1]);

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
];
