import { parseMidi, noteName, midiToFreq } from './midi.js';
import { notesFromMags, dbToMags, analysePcm } from './pitch.js';
import { compare } from './compare.js';
import { parseCommand } from './commands.js';
import { encodeWav } from './wav.js';
import { CHORDS, ROOTS, nameChord, windowChord, chordShape, chordNotes, chordTones, chordIntervals, parseChord, FLUTE, FLUTE_RANGE } from './instruments.js';
import { LANGS, setLang, lang, t } from './i18n.js';
import { parseYouTubeId, fmtTime, staffPos, nearest, scoreLayout } from './util.js';
import { SONGS } from './songs.js';
import { YT_API_KEY } from './config.js';

const $ = id => document.getElementById(id);
const TICK = 140; // ms between analysis/render frames

// ---------- state ----------
const st = { speed: 1, sync: 0, loopA: null, loopB: null, loopOn: false, inst: 'piano', source: null, bpm: 90, beats: 4 };
let ref = [];            // MIDI notes {midi,time,end}
let detected = [];       // onsets heard from audio {midi,time,end}
let lastHeard = [];
let player = null;       // {play,pause,seek,time,duration,playing,setRate}
let selectMode = 0;      // 0 off, 1 waiting A, 2 waiting B

// ---------- toast / speech ----------
let toastTimer;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
function speak(lines) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  for (const line of lines) { const u = new SpeechSynthesisUtterance(line); u.lang = LANGS[lang()]; speechSynthesis.speak(u); }
}

// ---------- audio graph + earshot sfx ----------
const ac = new (window.AudioContext || window.webkitAudioContext)();
const an = ac.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0.3;
const fbuf = new Float32Array(an.frequencyBinCount);
const master = ac.createGain(); master.connect(ac.destination); // menu-bar volume: everything the app plays goes through here
const sfxGain = ac.createGain(); sfxGain.connect(master);
const SFX = {};
for (const n of ['tick', 'accent', 'success', 'error', 'wake', 'rec', 'click'])
  fetch(`sounds/${n}.mp3`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(b => { SFX[n] = b; }).catch(() => {});
function sfx(name, when = 0, gain = 1) {
  if (!SFX[name]) return 0;
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = SFX[name]; g.gain.value = gain; s.connect(g).connect(sfxGain); s.start(when || ac.currentTime);
  return SFX[name].duration;
}
document.addEventListener('pointerdown', () => ac.state === 'suspended' && ac.resume(), { capture: true });

function pluck(midi, when = ac.currentTime, dur = 1.6, gain = 0.25) { // Karplus-Strong string
  const rate = ac.sampleRate, len = Math.floor(rate * dur), p = Math.round(rate / midiToFreq(midi));
  const b = ac.createBuffer(1, len, rate), d = b.getChannelData(0);
  for (let i = 0; i < p; i++) d[i] = Math.random() * 2 - 1;
  for (let i = p; i < len; i++) d[i] = 0.498 * (d[i - p] + d[i - p + 1]);
  const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = gain;
  s.buffer = b; s.connect(g).connect(master); s.start(when);
}
function tone(midi, now = ac.currentTime) {
  const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
  o.frequency.value = midiToFreq(midi); o2.frequency.value = midiToFreq(midi) * 2; o2.type = 'triangle';
  g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.3, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
  o.connect(g); o2.connect(g); g.connect(master); o.start(now); o2.start(now); o.stop(now + 1.3); o2.stop(now + 1.3);
}

// ---------- i18n ----------
function applyLang(l) {
  setLang(l); $('lang').value = lang();
  document.documentElement.lang = lang(); document.title = t('brand');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  if (st.source?.type === 'song') $('empty').textContent = SONGS.find(x => x.id === st.source.id)?.title[lang()] ?? '';
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); el.title = t(el.dataset.i18nAria); });
  refreshLabels(); route();
  if (voiceOn) { rec.stop(); } // restarts in the new language via onend
}
function refreshLabels() {
  $('recBtn').textContent = t(recorder?.state === 'recording' ? 'recStop' : 'recStart');
  $('loopToggle').textContent = t(st.loopOn ? 'loopOff' : 'loopOn');
  $('loopToggle').setAttribute('aria-pressed', st.loopOn);
  $('voiceBtn').textContent = t(voiceOn ? 'voiceOff' : 'voiceOn');
  $('metroBtn').textContent = t(metroTimer ? 'stop' : 'start');
}
$('lang').onchange = e => { applyLang(e.target.value); save(); };

// ---------- players ----------
let ytReady;
function loadYTApi() {
  if (!ytReady) ytReady = new Promise(res => {
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
  });
  return ytReady;
}
let yt = null;
async function openYouTube(id, startAt = 0) {
  await loadYTApi();
  $('video').pause(); $('video').hidden = true; $('empty').hidden = true;
  showPlayer();
  st.source = { type: 'yt', id }; nowTitle = `YouTube · ${id}`;
  const ready = new Promise(res => {
    if (yt) { yt.loadVideoById({ videoId: id, startSeconds: startAt }); res(); return; }
    yt = new YT.Player('yt', {
      videoId: id, playerVars: { playsinline: 1, rel: 0, start: Math.floor(startAt) },
      events: { onReady: () => { applyVolume(); res(); }, onError: () => toast(t('ytFail')), onStateChange: () => { syncPlayIcon(); const v = yt.getVideoData?.(); if (v?.title && st.source?.type === 'yt') nowTitle = v.title; } },
    });
  });
  await ready;
  $('yt').hidden = false;
  player = {
    play: () => yt.playVideo(), pause: () => yt.pauseVideo(), seek: s => yt.seekTo(Math.max(0, s), true),
    time: () => yt.getCurrentTime?.() || 0, duration: () => yt.getDuration?.() || 0,
    playing: () => yt.getPlayerState?.() === 1,
    setRate: r => {
      const rates = yt.getAvailablePlaybackRates?.() || [1];
      const v = nearest(rates, r); yt.setPlaybackRate(v);
      if (Math.abs(v - r) > 1e-6) toast(t('speedYT', { v }));
    },
  };
  player.setRate(st.speed);
  if (!tabNode && !ref.length) toast(t('needTabAudio')); // YouTube audio is cross-origin: nothing to analyse until shared
}
let mediaNode = null;
function openFile(blob, name, startAt = 0) {
  const v = $('video');
  if (yt) { yt.pauseVideo(); $('yt').hidden = true; }
  v.src = URL.createObjectURL(blob); v.hidden = false; $('empty').hidden = true;
  showPlayer();
  if (!mediaNode) { mediaNode = ac.createMediaElementSource(v); mediaNode.connect(master); mediaNode.connect(an); }
  st.source = { type: 'file', name }; nowTitle = name;
  player = {
    play: () => { ac.resume(); return v.play(); }, pause: () => v.pause(), seek: s => { v.currentTime = Math.max(0, s); },
    time: () => v.currentTime, duration: () => v.duration || 0, playing: () => !v.paused,
    setRate: r => { v.playbackRate = r; v.preservesPitch = true; },
  };
  v.onplay = v.onpause = syncPlayIcon;
  v.onloadedmetadata = () => { v.currentTime = startAt; player.setRate(st.speed); };
}
function syncPlayIcon() { $('playIcon').setAttribute('d', player?.playing() ? 'M7 4h4v16H7zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'); }

// ---------- floating player window: its own layer; drag the bar, resize from the corner ----------
const win = $('playerWin'), WIN_KEY = 'musicTeacher.win';
const small = () => matchMedia('(max-width: 767px)').matches;
function placeWin(x, y) { // keep at least 80px of the window on screen
  const w = win.offsetWidth;
  win.style.setProperty('--wx', `${Math.min(Math.max(80 - w, x), innerWidth - 80)}px`);
  const top = document.querySelector('.menubar').offsetHeight + 8; // stay below the menu bar
  win.style.setProperty('--wy', `${Math.min(Math.max(top, y), innerHeight - 48)}px`);
}
function saveWin() {
  const r = win.getBoundingClientRect();
  try { localStorage.setItem(WIN_KEY, JSON.stringify({ x: r.left, y: r.top, w: win.style.width, h: win.style.height })); } catch {}
}
try {
  const saved = JSON.parse(localStorage.getItem(WIN_KEY) || 'null');
  if (saved) { win.style.setProperty('--wx', `${saved.x}px`); win.style.setProperty('--wy', `${saved.y}px`); if (saved.w) win.style.width = saved.w; if (saved.h) win.style.height = saved.h; }
} catch {}
function showPlayer(on = true) {
  win.hidden = !on; $('openPlayer').setAttribute('aria-pressed', on);
  if (on && !small()) { const r = win.getBoundingClientRect(); placeWin(r.left, r.top); }
}
$('openPlayer').onclick = () => showPlayer(win.hidden);
$('winClose').onclick = () => showPlayer(false);
$('winBar').onpointerdown = e => {
  if (small() || e.target.closest('button')) return;
  const bar = $('winBar'), r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  bar.setPointerCapture(e.pointerId); win.classList.add('dragging');
  bar.onpointermove = ev => placeWin(ev.clientX - dx, ev.clientY - dy);
  bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; win.classList.remove('dragging'); saveWin(); };
};
new ResizeObserver(() => { if (!win.hidden && !small()) saveWin(); }).observe(win);

$('urlForm').onsubmit = e => {
  e.preventDefault();
  const id = parseYouTubeId($('url').value);
  sfx('click', 0, 0.6); // loading gets a quiet click; problems are shown as text, never a knock
  if (!id) { toast(t('badUrl')); return; }
  openYouTube(id); save();
};
$('mediaFile').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  openFile(f, f.name); idbPut('media', f); save();
};
$('midiFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { loadMidi(await f.arrayBuffer()); idbPut('midi', f); }
  catch (err) { toast(t('midiFail', { e: err.message })); sfx('error'); }
};
function loadMidi(buf) {
  ref = parseMidi(buf);
  toast(t('midiLoaded', { n: ref.length }));
}

$('play').onclick = () => { if (!player) return; player.playing() ? player.pause() : player.play(); setTimeout(syncPlayIcon, 200); };
$('back').onclick = () => player?.seek(player.time() - 5);
$('fwd').onclick = () => player?.seek(player.time() + 5);

// Tab audio: lets the analyser hear a YouTube tab (shared via the browser picker).
let tabNode = null, tabStream = null, tabSilentTicks = 0;
$('scoreTab').onclick = () => $('tabAudio').click();
$('tabAudio').onclick = async () => {
  try {
    // preferCurrentTab: Chrome offers this tab first, so sharing the YouTube audio is one click
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
    if (!s.getAudioTracks().length) { s.getTracks().forEach(x => x.stop()); throw new Error('no audio'); }
    // keep the video track running: in Chrome, stopping it can end the whole tab capture, audio included
    tabStream?.getTracks().forEach(x => x.stop()); tabNode?.disconnect();
    tabStream = s; tabNode = ac.createMediaStreamSource(s); tabNode.connect(an); tabSilentTicks = 0;
    s.getAudioTracks()[0].onended = () => { if (tabStream === s) { tabNode.disconnect(); tabNode = tabStream = null; toast(t('tabEnded')); } };
    await ac.resume();
    toast(t('tabAudioOn'));
  } catch { toast(t('tabAudioFail')); sfx('error'); }
};

// ---------- speed / loop / sync ----------
function setSpeed(v) {
  st.speed = Math.round(Math.min(2, Math.max(0.1, v)) * 10) / 10;
  $('speed').value = st.speed; $('speedOut').textContent = st.speed.toFixed(1) + '×';
  player?.setRate(st.speed);
}
$('speed').oninput = e => setSpeed(+e.target.value);
$('slower').onclick = () => setSpeed(st.speed - 0.1);
$('faster').onclick = () => setSpeed(st.speed + 0.1);
function setSync(v) { st.sync = Math.round(v * 10) / 10; $('sync').value = st.sync; $('syncOut').textContent = st.sync.toFixed(1) + 's'; }
$('sync').oninput = e => setSync(+e.target.value);

function showLoop() {
  dirtyScore();
  $('loopOut').textContent = st.loopA == null ? '—' : `${fmtTime(st.loopA)} → ${st.loopB == null ? '…' : fmtTime(st.loopB)}`;
  refreshLabels();
}
function setLoop(a, b) {
  st.loopA = a; st.loopB = b;
  if (a != null && b != null && b < a) [st.loopA, st.loopB] = [b, a];
  showLoop();
}
$('setA').onclick = () => player && setLoop(player.time(), st.loopB);
$('setB').onclick = () => player && setLoop(st.loopA, player.time());
$('loopToggle').onclick = () => toggleLoop(!st.loopOn);
function toggleLoop(on) {
  if (on && (st.loopA == null || st.loopB == null)) { toast(t('loopNeedAB')); return; }
  st.loopOn = on; refreshLabels();
}
$('loopClear').onclick = () => { st.loopOn = false; setLoop(null, null); };
$('selectMode').onclick = () => {
  selectMode = selectMode ? 0 : 1;
  $('selectMode').setAttribute('aria-pressed', !!selectMode);
  if (selectMode) toast(t('selectA'));
};

// ---------- keyboard ----------
const keyEls = new Map();
(function buildKeys() {
  const box = $('keys'), whites = [];
  for (let m = 21; m <= 108; m++) if (![1, 3, 6, 8, 10].includes(m % 12)) whites.push(m);
  const w = 100 / whites.length;
  for (let m = 21; m <= 108; m++) {
    const black = [1, 3, 6, 8, 10].includes(m % 12);
    const k = document.createElement('button');
    k.className = 'key' + (black ? ' b' : ''); k.setAttribute('aria-label', noteName(m));
    if (black) k.style.left = `calc(${whites.indexOf(m - 1) * w + w}% - 0.6%)`;
    else if (m % 12 === 0) k.innerHTML = `<span>C${m / 12 - 1}</span>`;
    k.onclick = () => { ac.resume(); tone(m); };
    box.append(k); keyEls.set(m, k);
  }
  setTimeout(() => { const c4 = keyEls.get(48); box.parentElement.scrollLeft = c4.offsetLeft - 20; });
})();
let litRef = [], litHit = [];
function lightKeys(refNow, heard) {
  litRef.forEach(m => keyEls.get(m)?.classList.remove('ref')); litHit.forEach(m => keyEls.get(m)?.classList.remove('hit'));
  litRef = refNow; litHit = heard;
  refNow.forEach(m => keyEls.get(m)?.classList.add('ref')); heard.forEach(m => keyEls.get(m)?.classList.add('hit'));
  const all = [...new Set([...refNow, ...heard])];
  $('nowNotes').textContent = all.length ? all.map(noteName).join(' ') : '—';
}

// ---------- full score: every note laid out in systems; each tick only flips note states ----------
const SVGNS = 'http://www.w3.org/2000/svg';
const SYS_SEC = 6, SYS_H = 170, X0 = 64, XW = 650, SVG_W = 740; // narrow drawing width: the score lives in the left 3.5 column
const el = (tag, attrs, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
let chordLine = []; // [{ name, a }] in score time, filled with the chord buttons
let scoreNotes = null, scoreCount = -1, scoreOff = 0, scoreItems = [], scoreGroups = [], scoreHead = null, scoreSys = -1;
const dirtyScore = () => { scoreCount = -1; };
function addSystems(count) { // grow the page downward; existing systems are never redrawn
  const svg = $('staff');
  for (let k = scoreGroups.length; k < count; k++) {
    // staffPos() puts the grand staff between y 60..180; shift each system down by its row
    const g = el('g', { transform: `translate(0 ${k * SYS_H - 20})` }); // -20 keeps the first line's chord buttons inside the top edge
    for (const y of [60, 70, 80, 90, 100, 140, 150, 160, 170, 180]) g.append(el('line', { x1: 10, x2: X0 + XW, y1: y, y2: y }));
    g.append(el('line', { x1: X0 + XW, x2: X0 + XW, y1: 60, y2: 180, class: 'bar' }), el('line', { x1: 10, x2: 10, y1: 60, y2: 180, class: 'bar' }));
    g.append(el('text', { x: 14, y: 103, class: 'clef' }, '𝄞'), el('text', { x: 14, y: 172, class: 'clef' }, '𝄢'));
    g.append(el('text', { x: 12, y: 50, class: 'sys-label' }, fmtTime(k * SYS_SEC + scoreOff)));
    svg.append(g); scoreGroups.push(g);
  }
  svg.setAttribute('viewBox', `0 0 ${SVG_W} ${scoreGroups.length * SYS_H + 20}`);
}
function drawNote(n) {
  const { sys, frac } = scoreLayout(n.time, SYS_SEC);
  addSystems(sys + 1);
  const g = scoreGroups[sys], x = X0 + frac * XW, { y, sharp, ledgers } = staffPos(n.midi);
  for (const ly of ledgers) g.append(el('line', { x1: x - 9, x2: x + 9, y1: ly, y2: ly }));
  if (sharp) g.append(el('text', { x: x - 18, y: y + 5, class: 'acc' }, '♯'));
  const head = el('ellipse', { cx: x, cy: y, rx: 6, ry: 4.5, class: 'n' }), stem = el('line', { x1: x + 5.5, x2: x + 5.5, y1: y, y2: y - 28, class: 'stem' });
  head.append(el('title', {}, `${noteName(n.midi)} · ${fmtTime(n.time + scoreOff)}`));
  head.onclick = () => noteClick(n, scoreOff);
  g.append(head, stem);
  scoreItems.push({ n, head, stem, state: null });
}
function buildScore() { // full redraw: new song, MIDI, sync or loop change; heard notes are appended instead
  const useRef = ref.length > 0, notes = useRef ? ref : detected;
  scoreNotes = notes; scoreCount = notes.length; scoreOff = useRef ? st.sync : 0;
  $('staff').replaceChildren(); scoreGroups = []; scoreItems = [];
  addSystems(Math.ceil(notes.reduce((m, n) => Math.max(m, n.end), SYS_SEC) / SYS_SEC));
  if (st.loopA != null && st.loopB != null) {
    scoreGroups.forEach((g, k) => {
      const a = Math.max(st.loopA - scoreOff, k * SYS_SEC), b = Math.min(st.loopB - scoreOff, (k + 1) * SYS_SEC);
      if (b > a) g.prepend(el('rect', { x: X0 + (a / SYS_SEC - k) * XW, y: 40, width: (b - a) / SYS_SEC * XW, height: 160, class: 'band' }));
    });
  }
  notes.forEach(drawNote);
  // built-in pieces carry their written chords; MIDI and heard notes are read in 1.5 s slices
  chordLine = [];
  const spans = notes.spans || Array.from({ length: scoreGroups.length * 4 }, (_, w) => ({ a: w * SYS_SEC / 4, b: (w + 1) * SYS_SEC / 4 }));
  let prev = null;
  for (const sp of spans) {
    const name = sp.name ?? windowChord(notes, sp.a, sp.b);
    if (!name || name === '-' || name === prev) continue;
    prev = name; chordLine.push({ name, a: sp.a });
    const chip = el('g', { class: 'chord-chip', role: 'button', tabindex: 0, 'aria-label': t('chordOpen', { c: name }) });
    const { sys, frac } = scoreLayout(sp.a, SYS_SEC), x = X0 + frac * XW + 4, wdt = name.length * 11 + 16;
    chip.append(el('rect', { x, y: 24, width: wdt, height: 26, rx: 6 }), el('text', { x: x + 8, y: 43 }, name));
    chip.onclick = () => openChordSheet(name, chip);
    chip.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChordSheet(name, chip); } };
    scoreGroups[sys].append(chip);
  }
  scoreHead = el('line', { class: 'now', y1: 40, y2: 200 });
}
function updateScore(t0) {
  const notes = ref.length ? ref : detected;
  $('scoreEmpty').hidden = notes.length > 0;
  if (notes !== scoreNotes || scoreCount < 0 || (ref.length && scoreOff !== st.sync)) buildScore();
  else if (notes.length > scoreCount) { notes.slice(scoreCount).forEach(drawNote); scoreCount = notes.length; } // newly heard notes
  const now = t0 - scoreOff;
  for (const it of scoreItems) {
    const state = it.n.time <= now && now < it.n.end ? 'on' : it.n.end <= now ? 'past' : '';
    const sel = it.n.time + scoreOff === st.loopA ? ' sel' : '';
    if (state + sel !== it.state) { it.state = state + sel; it.head.setAttribute('class', `n ${state}${sel}`); it.stem.setAttribute('class', `stem ${state}`); }
  }
  const { sys, frac } = scoreLayout(Math.max(0, now), SYS_SEC), x = X0 + frac * XW;
  if (!scoreGroups[sys]) return;
  if (scoreHead.parentNode !== scoreGroups[sys]) scoreGroups[sys].append(scoreHead);
  scoreHead.setAttribute('x1', x); scoreHead.setAttribute('x2', x);
  if (sys !== scoreSys) { // follow the playhead only when it moves to another system, never on a redraw
    const moved = scoreSys >= 0; scoreSys = sys;
    if (moved && player?.playing()) {
      const box = $('scoreScroll'), scale = $('staff').clientWidth / SVG_W;
      box.scrollTo({ top: Math.max(0, sys * SYS_H * scale - 12), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }
}
// Helper under the keyboard: what comes next, drawn for the chosen instrument (flute shows the next melody note)
let helperKey = '';
function updateHelper(t0) {
  const mt = t0 - scoreOff, notes = ref.length ? ref : detected;
  const flute = st.inst === 'flute', next = chordLine.find(c => c.a > mt + 0.05), cur = chordLine.findLast(c => c.a <= mt + 0.05);
  const nextNote = flute ? notes.find(n => n.time > mt + 0.05 && FLUTE[n.midi]) : null;
  $('nextChord').hidden = flute ? !notes.some(n => FLUTE[n.midi]) : !chordLine.length;
  if ($('nextChord').hidden) return;
  const at = flute ? nextNote?.time : next?.a;
  $('ncWhen').textContent = at == null ? t('ncEnd') : t('ncIn', { s: ((at - mt) / st.speed).toFixed(1) });
  $('ncNow').textContent = flute ? '' : t('ncNow', { c: cur?.name ?? '—' });
  const key = `${st.inst}|${flute ? nextNote?.midi : next?.name}|${lang()}`;
  if (key === helperKey) return; // redraw only when the next chord, instrument or language changes
  helperKey = key;
  const svg = $('ncFig'); svg.replaceChildren();
  $('ncLabel').textContent = t(flute ? 'nextNote' : 'nextChord');
  $('ncName').textContent = flute ? (nextNote ? noteName(nextNote.midi) : '—') : (next?.name ?? '—');
  if (flute) { if (nextNote) { svg.setAttribute('viewBox', '0 0 320 90'); drawFlute(nextNote.midi, svg); } }
  else if (next && st.inst === 'guitar') { svg.setAttribute('viewBox', '0 0 140 150'); drawFret(svg, next.name); }
  else if (next) { svg.setAttribute('viewBox', '0 0 420 88'); drawMiniKeys(svg, next.name); }
  svg.setAttribute('aria-label', `${$('ncLabel').textContent} ${$('ncName').textContent}`);
}
function noteClick(n, off) {
  if (selectMode === 1) { setLoop(n.time + off, null); selectMode = 2; toast(t('selectB')); return; }
  if (selectMode === 2) {
    setLoop(st.loopA, n.end + off); selectMode = 0; $('selectMode').setAttribute('aria-pressed', false);
    toggleLoop(true); toast(t('loopSet')); return;
  }
  player?.seek(n.time + off);
}

// ---------- main loop: analyse, light keys, staff, loop, autosave ----------
let lastSave = 0;
setInterval(() => {
  player?.tick?.();
  if (player?.playing()) logPractice(TICK / 1000);
  const now = player ? player.time() : 0;
  if (player && st.loopOn && st.loopB != null && now >= st.loopB) player.seek(st.loopA);
  $('clock').textContent = `${fmtTime(now)} / ${fmtTime(player?.duration())}`;

  an.getFloatFrequencyData(fbuf);
  if (tabNode && player?.playing()) { // shared, playing, yet silent for ~4 s: say so instead of an empty score
    tabSilentTicks = Math.max(...fbuf) < -95 ? tabSilentTicks + 1 : 0;
    if (tabSilentTicks === 30) toast(t('tabSilent'));
  }
  const heard = (player?.playing() || tabNode) ? notesFromMags(dbToMags(fbuf), ac.sampleRate, an.fftSize) : [];
  if (player?.playing()) { // note onsets for the staff when no MIDI is linked
    for (const m of heard) if (!lastHeard.includes(m)) detected.push({ midi: m, time: now, end: now + 0.3 });
    for (const d of detected) if (heard.includes(d.midi) && d.end >= now - 0.2) d.end = now + 0.15;
    if (detected.length > 3000) detected = detected.slice(-2000);
  }
  lastHeard = heard;
  const mt = now - st.sync;
  const refNow = ref.filter(n => n.time <= mt && mt < n.end).map(n => n.midi);
  lightKeys(refNow, heard);
  updateScore(now);
  updateHelper(now);
  if (st.inst === 'guitar') { const c = nameChord(refNow.length ? refNow : heard); if (c) { $('chordAuto').textContent = t('chordAuto', { c }); drawChord(c); } }
  if (st.inst === 'flute') { const n = (refNow.length ? refNow : heard).find(m => FLUTE[m]); if (n) drawFlute(n); }
  if (recorder?.state === 'recording') captureMic();
  if (Date.now() - lastSave > 1000) { lastSave = Date.now(); save(); }
}, TICK);

// ---------- instruments ----------
document.querySelectorAll('.tab').forEach(b => b.onclick = () => setInst(b.dataset.inst));
function setInst(inst) {
  st.inst = inst;
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', b.dataset.inst === inst));
  for (const p of ['piano', 'guitar', 'flute']) $('pane-' + p).hidden = p !== inst;
}
for (const c of Object.keys(CHORDS)) $('chord').append(new Option(c, c));
$('chord').onchange = e => drawChord(e.target.value);
function drawChord(name) {
  if (CHORDS[name]) $('chord').value = name;
  drawFret($('fret'), name);
}
function drawFret(svg, name) {
  svg.replaceChildren();
  const fr = chordShape(name);
  if (!fr) return;
  const top = Math.max(...fr), low = Math.min(...fr.filter(f => f > 0)), base = top <= 5 ? 1 : low;
  for (let s = 0; s < 6; s++) svg.append(el('line', { x1: 20 + s * 20, x2: 20 + s * 20, y1: 30, y2: 140 }));
  for (let f = 0; f <= 5; f++) svg.append(el('line', { x1: 20, x2: 120, y1: 30 + f * 22, y2: 30 + f * 22, 'stroke-width': f === 0 && base === 1 ? 4 : 1 }));
  if (base > 1) svg.append(el('text', { x: 124, y: 45 }, base + 'fr'));
  fr.forEach((f, s) => {
    const x = 20 + s * 20;
    if (f < 0) svg.append(el('text', { x: x - 4, y: 22 }, '×'));
    else if (f === 0) svg.append(el('circle', { cx: x, cy: 18, r: 5 }));
    else svg.append(el('circle', { cx: x, cy: 30 + (f - base + 0.5) * 22, r: 7, class: 'dot' }));
  });
}
drawChord('C');
const strum = ['↓', '−', '↓', '↑', '−', '↑', '↓', '↑'];
const CYCLE = { '↓': '↑', '↑': '−', '−': '↓' };
strum.forEach((s, i) => {
  const b = document.createElement('button'); b.className = 'btn'; b.textContent = s; b.setAttribute('aria-label', `${i + 1}: ${s}`);
  b.onclick = () => { strum[i] = CYCLE[strum[i]]; b.textContent = strum[i]; b.setAttribute('aria-label', `${i + 1}: ${strum[i]}`); };
  $('strum').append(b);
});
$('strumPlay').onclick = () => {
  ac.resume();
  const step = 60 / st.bpm / 2, notes = chordNotes($('chord').value);
  const cells = $('strum').children;
  strum.forEach((s, i) => {
    const at = ac.currentTime + 0.05 + i * step;
    setTimeout(() => { [...cells].forEach((c, j) => c.classList.toggle('now', j === i)); }, (at - ac.currentTime) * 1000);
    if (s === '−') return;
    (s === '↓' ? notes : [...notes].reverse()).forEach((n, k) => pluck(n, at + k * 0.012, 1.2, s === '↓' ? 0.2 : 0.14));
  });
  setTimeout(() => [...cells].forEach(c => c.classList.remove('now')), strum.length * step * 1000 + 200);
};
for (let m = FLUTE_RANGE[0]; m <= FLUTE_RANGE[1]; m++) $('fluteNote').append(new Option(noteName(m), m));
$('fluteNote').onchange = e => drawFlute(+e.target.value);
function drawFlute(m, svg = $('flute')) {
  if (svg.id === 'flute') $('fluteNote').value = m;
  const f = FLUTE[m]; svg.replaceChildren();
  const on = k => f.keys.includes(k);
  svg.append(el('rect', { x: 4, y: 34, width: 312, height: 22, rx: 11 }));
  const holes = [['L1', 60], ['L2', 90], ['L3', 120], ['R1', 175], ['R2', 205], ['R3', 235]];
  for (const [k, x] of holes) svg.append(el('circle', { cx: x, cy: 45, r: 9, class: on(k) ? 'closed' : '' }), el('text', { x: x - 7, y: 78 }, k));
  svg.append(el('rect', { x: 140, y: 38, width: 12, height: 14, rx: 3, class: on('Gs') ? 'closed' : '' }), el('text', { x: 136, y: 78 }, 'G♯'));
  svg.append(el('rect', { x: 255, y: 38, width: 14, height: 14, rx: 3, class: on('Eb') ? 'closed' : '' }), el('text', { x: 252, y: 78 }, 'E♭'));
  svg.append(el('circle', { cx: 75, cy: 18, r: 7, class: on('T') || on('Tb') ? 'closed' : '' }), el('text', { x: 86, y: 22 }, on('Tb') ? 'B♭ thumb' : 'thumb'));
  svg.append(el('text', { x: 280, y: 22 }, f.foot ? `${f.foot} foot` : ''), el('text', { x: 4, y: 22 }, noteName(m)));
}
drawFlute(67);

// ---------- chord bottom sheet: guitar fingering + piano voicing ----------
const sheet = $('chordSheet');
let sheetChord = null, sheetFrom = null;
function drawMiniKeys(svg, name) { // C3..B5: slash bass in octave 3, chord stacked from its root in octave 4 (9ths, 11ths above)
  svg.replaceChildren();
  const c = parseChord(name);
  if (!c) return;
  const on = new Set(chordIntervals(name).map(i => { const m = 60 + c.root + i; return m > 95 ? m - 12 : m; }));
  if (c.bass >= 0) on.add(48 + c.bass);
  const white = [0, 2, 4, 5, 7, 9, 11], W = 20;
  for (let k = 0; k < 21; k++) {
    const m = 48 + Math.floor(k / 7) * 12 + white[k % 7];
    svg.append(el('rect', { x: k * W, y: 0, width: W, height: 86, rx: 2, class: 'pk-w' + (on.has(m) ? ' pk-on' : '') }));
    if (on.has(m) && (m % 12 === c.root || m === 48 + c.bass)) svg.append(el('text', { x: k * W + 5, y: 80, class: 'pk-label' }, ROOTS[m % 12]));
  }
  for (let k = 0; k < 21; k++) {
    if ([2, 6].includes(k % 7)) continue; // no black key after E and B
    const m = 48 + Math.floor(k / 7) * 12 + white[k % 7] + 1;
    svg.append(el('rect', { x: k * W + 14, y: 0, width: 12, height: 52, rx: 2, class: 'pk-b' + (on.has(m) ? ' pk-on' : '') }));
  }
}
function openChordSheet(name, from) {
  sheetChord = name; sheetFrom = from;
  $('sheetTitle').textContent = name;
  const slash = parseChord(name)?.bass ?? -1;
  $('sheetTones').textContent = chordTones(name).map(p => ROOTS[p]).join(' · ') + (slash >= 0 ? `  /  bass ${ROOTS[slash]}` : '');
  drawFret($('sheetFret'), name); drawMiniKeys($('sheetKeys'), name);
  $('sheetFret').setAttribute('aria-label', `${name} · ${t('guitarFingering')}`);
  $('sheetKeys').setAttribute('aria-label', `${name} · ${t('pianoVoicing')}`);
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('close', () => sheetFrom?.focus?.());
sheet.addEventListener('click', e => { // a click outside the sheet's box lands on the backdrop
  const r = sheet.getBoundingClientRect();
  if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) sheet.close();
});
$('sheetClose').onclick = () => sheet.close();
$('sheetPlay').onclick = () => { ac.resume(); chordNotes(sheetChord).forEach((n, k) => pluck(n, ac.currentTime + 0.03 + k * 0.03, 1.6, 0.2)); };

// ---------- recording + teacher ----------
let recorder = null, micStream = null, micAn = null, micBuf = null, frames = [], recBlob = null, recStartAt = 0, lastResult = null;
$('recBtn').onclick = () => (recorder?.state === 'recording' ? stopRec() : startRec());
async function startRec() {
  if (!window.MediaRecorder) { toast(t('recUnsupported')); return; }
  try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); }
  catch { toast(t('micFail')); sfx('error'); return; }
  ac.resume();
  const d = sfx('rec'); await new Promise(r => setTimeout(r, d * 1000)); // cue sound ends before capture starts
  micAn = ac.createAnalyser(); micAn.fftSize = 8192; micBuf = new Float32Array(micAn.frequencyBinCount);
  ac.createMediaStreamSource(micStream).connect(micAn);
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  recorder = new MediaRecorder(micStream, mime ? { mimeType: mime } : {});
  const chunks = [];
  recorder.ondataavailable = e => chunks.push(e.data);
  recorder.onstop = () => {
    recBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
    $('recAudio').src = URL.createObjectURL(recBlob); $('recAudio').hidden = false;
    ['recSave', 'analyze', 'mixAddRec'].forEach(id => { $(id).disabled = false; });
    micStream.getTracks().forEach(x => x.stop());
    refreshLabels();
  };
  frames = []; recStartAt = performance.now();
  recorder.start(); refreshLabels(); toast(t('recording'));
}
function stopRec() { if (recorder?.state === 'recording') recorder.stop(); }
function captureMic() {
  micAn.getFloatFrequencyData(micBuf);
  // timeline = score time while the player runs, else seconds since record start
  const tt = player?.playing() ? player.time() - st.sync : (performance.now() - recStartAt) / 1000;
  frames.push({ t: tt, notes: notesFromMags(dbToMags(micBuf), ac.sampleRate, micAn.fftSize) });
}
const extOf = type => (type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm');
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
$('recSave').onclick = () => recBlob && download(recBlob, `music-teacher-${stamp()}.${extOf(recBlob.type)}`);
$('analyze').onclick = () => runCompare(frames);
$('upRec').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  if (!ref.length) { toast(t('noMidi')); return; }
  toast(t('analyzing'));
  try { runCompare(analysePcm(await toMono16k(await f.arrayBuffer()), 16000, 0.14, 4096)); }
  catch { toast(t('decodeFail')); sfx('error'); }
  e.target.value = '';
};
async function toMono16k(bytes) {
  const b = await ac.decodeAudioData(bytes);
  const off = new OfflineAudioContext(1, Math.ceil(b.duration * 16000), 16000);
  const s = off.createBufferSource(); s.buffer = b; s.connect(off.destination); s.start();
  return (await off.startRendering()).getChannelData(0);
}
function runCompare(fr) {
  if (!ref.length) { toast(t('noMidi')); sfx('error'); return; }
  if (!fr.length) return;
  const from = Math.min(...fr.map(f => f.t)), to = Math.max(...fr.map(f => f.t));
  lastResult = compare(ref, fr, from, to);
  logScore(lastResult.score);
  $('score').textContent = lastResult.score + '%';
  const list = $('issues'); list.replaceChildren();
  for (const is of lastResult.issues.slice(0, 8)) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.className = 'btn';
    b.innerHTML = `<span class="mono">${fmtTime(is.time + st.sync)}</span> <b>${noteName(is.midi)}</b> <span class="kind">${is.kind}</span>`;
    b.onclick = () => { player?.seek(is.time + st.sync - 2); };
    li.append(b); list.append(li);
  }
  $('readBtn').disabled = false;
  sfx(lastResult.score >= 80 ? 'success' : 'error', 0, 0.7);
  readResult();
}
function resultLines(r) {
  const head = r.issues.length ? t('summary', { score: r.score, n: r.issues.length }) : t('allGood', { score: r.score });
  const key = { missed: 'issueMissed', late: 'issueLate', early: 'issueEarly' };
  return [head, ...r.issues.slice(0, 5).map(i => t(key[i.kind], { t: (i.time + st.sync).toFixed(1), note: noteName(i.midi) }))];
}
function readResult() { if (lastResult) speak(resultLines(lastResult)); }
$('readBtn').onclick = readResult;
$('stopRead').onclick = () => speechSynthesis?.cancel();

// ---------- metronome (lookahead scheduler, earshot clicks) ----------
let metroTimer = null, nextAt = 0, beat = 0;
function renderDots() { $('beatDots').replaceChildren(...Array.from({ length: st.beats }, (_, i) => { const d = document.createElement('i'); if (!i) d.className = 'first'; return d; })); }
function setBpm(v) { st.bpm = Math.min(240, Math.max(30, Math.round(v))); $('bpm').value = st.bpm; $('bpmOut').textContent = st.bpm; }
$('bpm').oninput = e => setBpm(+e.target.value);
$('beats').onchange = e => { st.beats = +e.target.value; beat = 0; renderDots(); };
function metro(on) {
  clearInterval(metroTimer); metroTimer = null;
  if (on) {
    ac.resume(); nextAt = ac.currentTime + 0.05; beat = 0;
    metroTimer = setInterval(() => {
      while (nextAt < ac.currentTime + 0.12) {
        const b = beat, at = nextAt;
        sfx(b === 0 ? 'accent' : 'tick', at, b === 0 ? 1 : 0.8);
        setTimeout(() => [...$('beatDots').children].forEach((d, i) => d.classList.toggle('on', i === b)), Math.max(0, (at - ac.currentTime) * 1000));
        beat = (beat + 1) % st.beats; nextAt += 60 / st.bpm;
      }
    }, 25);
  } else [...$('beatDots').children].forEach(d => d.classList.remove('on'));
  refreshLabels();
}
$('metroBtn').onclick = () => metro(!metroTimer);
renderDots();

// ---------- mix: layer files and takes, play together / in order, export WAV ----------
const tracks = []; let mixSrc = [];
function renderMix() {
  $('mixList').replaceChildren(...tracks.map((tr, i) => {
    const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button');
    s.textContent = `${tr.name} · ${fmtTime(tr.buf.duration)}`; b.className = 'btn sm ghost'; b.textContent = t('remove');
    b.onclick = () => { tracks.splice(i, 1); renderMix(); };
    li.append(s, b); return li;
  }));
}
async function addTrack(bytes, name) {
  try { tracks.push({ name, buf: await ac.decodeAudioData(bytes) }); renderMix(); }
  catch { toast(t('decodeFail')); sfx('error'); }
}
$('mixFiles').onchange = async e => { for (const f of e.target.files) await addTrack(await f.arrayBuffer(), f.name); e.target.value = ''; };
$('mixAddRec').onclick = async () => recBlob && addTrack(await recBlob.arrayBuffer(), `take-${stamp()}`);
function mixStop() { mixSrc.forEach(s => { try { s.stop(); } catch {} }); mixSrc = []; }
function schedule(ctx, seq) {
  let at = ctx.currentTime + 0.05;
  const g = ctx.createGain(); g.gain.value = seq ? 1 : 1 / Math.max(1, tracks.length); g.connect(ctx === ac ? master : ctx.destination); // an exported mix keeps full level
  return tracks.map(tr => {
    const s = ctx.createBufferSource(); s.buffer = tr.buf; s.connect(g); s.start(at);
    if (seq) at += tr.buf.duration;
    return s;
  });
}
function mixPlay(seq) {
  if (!tracks.length) { toast(t('mixEmpty')); return; }
  mixStop(); ac.resume(); mixSrc = schedule(ac, seq);
}
async function mixExport() {
  if (!tracks.length) { toast(t('mixEmpty')); return; }
  const rate = 44100, len = Math.ceil(Math.max(...tracks.map(x => x.buf.duration)) * rate) + rate;
  const off = new OfflineAudioContext(2, len, rate);
  schedule(off, false);
  download(new Blob([encodeWav(await off.startRendering())], { type: 'audio/wav' }), `music-teacher-mix-${stamp()}.wav`);
  toast(t('mixExported')); sfx('success', 0, 0.6);
}
$('mixTogether').onclick = () => mixPlay(false);
$('mixSeq').onclick = () => mixPlay(true);
$('mixStop').onclick = mixStop;
$('mixExport').onclick = mixExport;

// ---------- speaker (output device) ----------
$('speakerBtn').onclick = async () => {
  try {
    if (!navigator.mediaDevices?.selectAudioOutput) throw new Error();
    const dev = await navigator.mediaDevices.selectAudioOutput();
    await Promise.all([$('video'), $('recAudio')].map(m => m.setSinkId?.(dev.deviceId)));
    await ac.setSinkId?.(dev.deviceId);
    $('speakerOut').textContent = t('speakerSet', { name: dev.label || dev.deviceId.slice(0, 8) });
  } catch { toast(t('speakerUnsupported')); }
};

// ---------- voice control ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, voiceOn = false;
$('voiceBtn').onclick = () => {
  if (!SR) { toast(t('voiceUnsupported')); return; }
  voiceOn = !voiceOn; $('voiceBtn').setAttribute('aria-pressed', voiceOn); refreshLabels();
  if (voiceOn) startVoice(); else rec?.stop();
};
function startVoice() {
  rec = new SR(); rec.lang = LANGS[lang()]; rec.continuous = true; rec.interimResults = false;
  rec.onresult = e => {
    const text = e.results[e.results.length - 1][0].transcript;
    $('heard').textContent = text;
    const c = parseCommand(text, lang());
    if (!c) return;
    if (c.cmd === 'unknown') { sfx('error', 0, 0.5); toast(t('unknownCmd')); return; }
    sfx('wake', 0, 0.4); run(c);
  };
  rec.onend = () => { if (voiceOn) setTimeout(startVoice, 250); };
  rec.onerror = e => { // silence and our own stop are normal; anything else (no mic, offline) would restart in a loop
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    voiceOn = false; $('voiceBtn').setAttribute('aria-pressed', false); refreshLabels();
    toast(e.error === 'not-allowed' || e.error === 'audio-capture' ? t('micFail') : t('voiceStopped', { e: e.error }));
  };
  try { rec.start(); } catch {}
}
function run({ cmd, value }) {
  const A = {
    play: () => player?.play(), pause: () => player?.pause(),
    back: () => player?.seek(player.time() - 5), forward: () => player?.seek(player.time() + 5),
    speed: () => value != null && setSpeed(value), slower: () => setSpeed(st.speed - 0.1), faster: () => setSpeed(st.speed + 0.1),
    loopStart: () => player && setLoop(player.time(), st.loopB), loopEnd: () => player && setLoop(st.loopA, player.time()),
    loopOn: () => toggleLoop(true), loopOff: () => toggleLoop(false),
    recStart: () => recorder?.state !== 'recording' && startRec(), recStop: stopRec,
    recSave: () => $('recSave').click(), recPlay: () => $('recAudio').src && $('recAudio').play(),
    analyze: () => runCompare(frames), read: readResult, stopRead: () => speechSynthesis?.cancel(),
    guitar: () => setInst('guitar'), flute: () => setInst('flute'), piano: () => setInst('piano'),
    metroOn: () => metro(true), metroOff: () => metro(false), tempo: () => value != null && setBpm(value),
    mixPlay: () => mixPlay(false), mixExport, resume: () => $('resume').click(),
  };
  A[cmd]?.();
  setTimeout(syncPlayIcon, 300);
}

// ---------- split screen: drag the divider (or arrow keys) to size the score column; double-click resets ----------
const split = document.querySelector('.split'), splitter = $('splitter'), SPLIT_KEY = 'musicTeacher.split';
function setSplit(pct, store = true) {
  if (pct == null) split.style.removeProperty('--left');
  else split.style.setProperty('--left', `${(pct = Math.min(70, Math.max(20, pct)))}%`); // keep both sides usable
  splitter.setAttribute('aria-valuenow', Math.round(pct ?? 38.9));
  if (store) try { pct == null ? localStorage.removeItem(SPLIT_KEY) : localStorage.setItem(SPLIT_KEY, pct); } catch {}
}
try { const v = parseFloat(localStorage.getItem(SPLIT_KEY)); if (v) setSplit(v, false); } catch {}
splitter.onpointerdown = e => {
  e.preventDefault(); splitter.setPointerCapture(e.pointerId); split.classList.add('dragging');
  const r = split.getBoundingClientRect();
  splitter.onpointermove = ev => setSplit((ev.clientX - r.left) / r.width * 100);
  splitter.onpointerup = splitter.onpointercancel = () => { splitter.onpointermove = null; split.classList.remove('dragging'); };
};
splitter.onkeydown = e => {
  const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
  if (d) { e.preventDefault(); setSplit(+splitter.getAttribute('aria-valuenow') + d); }
};
splitter.ondblclick = () => setSplit(null);

// ---------- resizable bento tiles: drag the corner handle, arrow keys, double-click resets ----------
const LAYOUT_KEY = 'musicTeacher.layout';
let layout = {};
try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}'); } catch {}
const spanOf = (el, prop) => +(getComputedStyle(el)[prop].match(/span (\d+)/)?.[1] || 1);
function setSpan(tile, cs, rs) {
  cs = Math.min(12, Math.max(2, cs)); rs = Math.min(4, Math.max(1, rs));
  tile.style.setProperty('--cs', cs); tile.style.setProperty('--rs', rs);
  layout[tile.dataset.fig] = [cs, rs];
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch {}
}
document.querySelectorAll('.bento > .tile[data-fig]').forEach(tile => { // the score column is not a grid tile
  const saved = layout[tile.dataset.fig];
  if (saved) { tile.style.setProperty('--cs', saved[0]); tile.style.setProperty('--rs', saved[1]); }
  const h = document.createElement('button');
  h.className = 'resize'; h.dataset.i18nAria = 'resize';
  h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 8 8 20M20 14l-6 6"/></svg>';
  h.onpointerdown = e => {
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    const cs0 = spanOf(tile, 'gridColumnStart'), rs0 = spanOf(tile, 'gridRowStart');
    const colW = tile.parentElement.clientWidth / 12, rowH = tile.offsetHeight / rs0, x0 = e.clientX, y0 = e.clientY;
    tile.classList.add('resizing');
    h.onpointermove = ev => setSpan(tile, Math.round(cs0 + (ev.clientX - x0) / colW), Math.round(rs0 + (ev.clientY - y0) / rowH));
    h.onpointerup = h.onpointercancel = () => { h.onpointermove = null; tile.classList.remove('resizing'); };
  };
  h.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    setSpan(tile, spanOf(tile, 'gridColumnStart') + d[0], spanOf(tile, 'gridRowStart') + d[1]);
  };
  h.ondblclick = () => {
    tile.style.removeProperty('--cs'); tile.style.removeProperty('--rs'); delete layout[tile.dataset.fig];
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch {}
  };
  tile.append(h);
});

// ---------- built-in songs: a small synth player drives the clock (no audio file) ----------
let nowTitle = '';
function openSong(id, startAt = 0) {
  const song = SONGS.find(x => x.id === id);
  if (!song) return;
  const notes = song.notes(), end = notes.reduce((m, n) => Math.max(m, n.end), 0);
  yt?.pauseVideo?.(); $('video').pause();
  ref = notes; detected = []; dirtyScore();
  st.source = { type: 'song', id }; nowTitle = song.title[lang()] || song.title.en;
  let t0 = startAt, at = 0, on = false, rate = st.speed, queued = t0;
  const clock = () => (on ? t0 + (ac.currentTime - at) * rate : t0);
  const restart = s => { t0 = Math.min(Math.max(0, s), end); at = ac.currentTime; queued = t0; };
  player = {
    play: () => { ac.resume(); if (clock() >= end) restart(0); restart(clock()); on = true; syncPlayIcon(); },
    pause: () => { t0 = clock(); on = false; syncPlayIcon(); },
    seek: s => restart(s), time: () => Math.min(clock(), end), duration: () => end,
    playing: () => on && clock() < end,
    setRate: r => { restart(clock()); rate = r; },
    tick: () => { // schedule ~0.3 s ahead on the audio clock so timing does not depend on the 140 ms loop
      if (!on) return;
      const now = clock(), until = now + 0.3 * rate;
      for (const n of notes) if (n.time >= queued && n.time < until) tone(n.midi, at + (n.time - t0) / rate);
      queued = until;
      if (now >= end) { on = false; t0 = end; syncPlayIcon(); }
    },
  };
  $('yt').hidden = true; $('video').hidden = true; $('empty').hidden = false; $('empty').textContent = nowTitle;
  showPlayer(); syncPlayIcon();
  location.hash = '#practice';
  toast(t('songLoaded', { song: nowTitle }));
}

// ---------- pages: practice / songs / records / alerts (hash routes) ----------
const VIEWS = ['practice', 'songs', 'records', 'alerts'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'practice';
  for (const x of VIEWS) $('view-' + x).hidden = x !== v;
  document.querySelectorAll('[data-view]').forEach(a => a.toggleAttribute('aria-current', a.dataset.view === v));
  if (v === 'songs') renderSongs();
  if (v === 'records') renderRecords();
  if (v === 'alerts') renderAlerts();
}
addEventListener('hashchange', route);
for (const [tab, panel] of [['tab-yt', 'songs-yt'], ['tab-pd', 'songs-pd'], ['tab-pack', 'songs-pack']]) $(tab).onclick = () => {
  for (const [tb, pn] of [['tab-yt', 'songs-yt'], ['tab-pd', 'songs-pd'], ['tab-pack', 'songs-pack']]) { $(tb).setAttribute('aria-selected', tb === tab); $(pn).hidden = pn !== panel; }
};
// YouTube search: with an API key, results list below and play in our player; without one (or when the
// shared 100-searches-a-day quota is used up) YouTube opens in a small window instead.
const YT_CACHE = 'musicTeacher.ytSearch';
const decode = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent; // API titles arrive HTML-escaped
$('ytSearch').onsubmit = async e => {
  e.preventDefault();
  const q = $('ytQuery').value.trim();
  if (!q) return;
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const openLink = () => { // after an await the browser no longer allows a popup, so offer a link instead
    const a = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener', className: 'btn sm', textContent: t('ytOpenOnYoutube') });
    const li = document.createElement('li'); li.append(a); $('ytResults').replaceChildren(li);
  };
  if (!YT_API_KEY) { window.open(url, 'mt-youtube', `popup,width=520,height=${Math.min(820, screen.availHeight)},left=${Math.max(0, screen.availWidth - 560)},top=40`); return; }
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(YT_CACHE) || '{}'); } catch {}
  const key = q.toLowerCase(), hit = cache[key];
  let items = hit && Date.now() - hit.at < 864e5 ? hit.items : null; // each search spends 1 of the app's 100 a day: reuse for 24 h
  if (!items) {
    $('ytResults').replaceChildren(Object.assign(document.createElement('li'), { className: 'hint', textContent: t('analyzing') }));
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=12&q=${encodeURIComponent(q)}&key=${YT_API_KEY}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.errors?.[0]?.reason || String(r.status));
      items = j.items.map(x => ({ id: x.id.videoId, title: decode(x.snippet.title), ch: decode(x.snippet.channelTitle), thumb: x.snippet.thumbnails?.medium?.url || '' }));
      cache[key] = { at: Date.now(), items };
      const recent = Object.entries(cache).sort((a, b) => b[1].at - a[1].at).slice(0, 30); // keep the cache small
      try { localStorage.setItem(YT_CACHE, JSON.stringify(Object.fromEntries(recent))); } catch {}
    } catch (err) { toast(t(/quota/i.test(err.message) ? 'ytQuota' : 'ytSearchFail')); openLink(); return; }
  }
  $('ytResults').replaceChildren(...items.map(v => {
    const row = li(v.title, v.ch, t('practiceThis'), () => { location.hash = '#practice'; openYouTube(v.id); });
    row.prepend(Object.assign(document.createElement('img'), { src: v.thumb, alt: '', loading: 'lazy', width: 120, height: 68 }));
    return row;
  }));
};
const li = (title, sub, label, onClick) => {
  const el = document.createElement('li'), info = document.createElement('div'), b = document.createElement('button');
  info.innerHTML = '<b></b><span class="hint"></span>'; info.firstChild.textContent = title; info.lastChild.textContent = sub;
  b.className = 'btn sm'; b.textContent = label; b.onclick = onClick;
  el.append(info, b); return el;
};
function renderSongs() {
  $('packs').replaceChildren(...['beyer', 'hanon'].flatMap(pack => {
    const h3 = Object.assign(document.createElement('h3'), { textContent: t(pack + 'Pack') });
    const hint = Object.assign(document.createElement('p'), { className: 'hint', textContent: t(pack + 'Hint') });
    const ul = Object.assign(document.createElement('ul'), { className: 'song-list' });
    const lock = li(t(pack + 'Locked'), t('payComing'), t('buy'), () => {});
    lock.querySelector('button').disabled = true;
    ul.append(...SONGS.filter(x => x.pack === pack).map(x => li(x.title[lang()], `${x.by[lang()]} · ${fmtTime(x.notes().at(-1).end)}`, t('practiceThis'), () => openSong(x.id))), lock);
    return [h3, hint, ul];
  }));
  $('pdList').replaceChildren(...SONGS.filter(x => !x.pack).map(x => li(x.title[lang()], `${x.by[lang()]} · ${fmtTime(x.notes().at(-1).end)}`, t('practiceThis'), () => openSong(x.id))));
  const vids = Object.entries(records).filter(([k]) => k.startsWith('yt:')).sort((a, b) => b[1].last - a[1].last).slice(0, 10);
  $('recentYT').replaceChildren(...(vids.length ? vids.map(([k, r]) => li(r.title, `${fmtTime(r.seconds)} · ${new Date(r.last).toLocaleDateString(LANGS[lang()])}`, t('practiceThis'),
    () => { location.hash = '#practice'; openYouTube(k.slice(3)); })) : [Object.assign(document.createElement('li'), { className: 'hint', textContent: t('noRecent') })]));
}

// ---------- my records (this browser) ----------
const REC_KEY = 'musicTeacher.records';
let records = {};
try { records = JSON.parse(localStorage.getItem(REC_KEY) || '{}'); } catch {}
const recKey = () => (st.source ? `${st.source.type}:${st.source.id || st.source.name}` : null);
function logPractice(sec) {
  const k = recKey(); if (!k) return;
  const r = records[k] ||= { title: nowTitle, seconds: 0, best: null, last: 0 };
  r.seconds += sec; r.last = Date.now(); r.title = nowTitle || r.title;
}
function logScore(score) {
  const k = recKey(); if (!k) return;
  const r = records[k] ||= { title: nowTitle, seconds: 0, best: null, last: Date.now() };
  const isBest = r.best == null || score > r.best;
  if (isBest) r.best = score;
  addAlert(t(isBest ? 'alertBest' : 'alertScore', { song: r.title, score }));
}
function saveRecords() { try { localStorage.setItem(REC_KEY, JSON.stringify(records)); } catch {} }
function renderRecords() {
  const rows = Object.entries(records).sort((a, b) => b[1].last - a[1].last);
  if (!rows.length) { $('recordRows').innerHTML = '<tr><td colspan="5" class="hint"></td></tr>'; $('recordRows').querySelector('td').textContent = t('noRecords'); return; }
  $('recordRows').replaceChildren(...rows.map(([k, r]) => {
    const tr = document.createElement('tr'), b = document.createElement('button');
    for (const v of [r.title, fmtTime(r.seconds), new Date(r.last).toLocaleString(LANGS[lang()]), r.best == null ? '—' : r.best + '%']) tr.insertCell().textContent = v;
    b.className = 'btn sm'; b.textContent = t('practiceAgain');
    const [type, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    b.onclick = () => { if (type === 'song') openSong(id); else if (type === 'yt') { location.hash = '#practice'; openYouTube(id); } else toast(t('reselectFile')); };
    tr.insertCell().append(b); return tr;
  }));
}

// ---------- in-app alerts ----------
const ALERT_KEY = 'musicTeacher.alerts';
let alerts = [];
try { alerts = JSON.parse(localStorage.getItem(ALERT_KEY) || '[]'); } catch {}
function saveAlerts() { try { localStorage.setItem(ALERT_KEY, JSON.stringify(alerts.slice(0, 30))); } catch {} $('alertDot').hidden = !alerts.some(a => !a.read); }
function addAlert(text) { alerts = [{ text, at: Date.now(), read: false }, ...alerts].slice(0, 30); saveAlerts(); }
function renderAlerts() {
  $('alertList').replaceChildren(...(alerts.length ? alerts.map(a => {
    const el = document.createElement('li'); el.className = a.read ? '' : 'unread';
    el.innerHTML = '<span></span><time class="hint"></time>'; el.firstChild.textContent = a.text; el.lastChild.textContent = new Date(a.at).toLocaleString(LANGS[lang()]);
    return el;
  }) : [Object.assign(document.createElement('li'), { className: 'hint', textContent: t('noAlerts') })]));
  alerts.forEach(a => { a.read = true; }); saveAlerts();
}
saveAlerts();

// shortcut: Naver login needs a registered Naver app (client id) and a server for the token exchange; until then the button explains that
$('naverLogin').onclick = () => toast(t('loginSoon'));

// ---------- master volume (menu bar) ----------
const VOL_KEY = 'musicTeacher.volume';
let vol = { level: 80, muted: false };
try { vol = { ...vol, ...JSON.parse(localStorage.getItem(VOL_KEY) || '{}') }; } catch {}
function applyVolume() {
  const v = vol.muted ? 0 : vol.level / 100;
  master.gain.setTargetAtTime(v, ac.currentTime, 0.02); // short ramp: no click when dragging
  yt?.setVolume?.(Math.round(v * 100)); // YouTube plays in its own iframe, outside the Web Audio graph
  $('volume').value = vol.level; $('volOut').textContent = vol.muted ? 0 : vol.level;
  $('muteBtn').setAttribute('aria-pressed', vol.muted);
  $('volWaves').toggleAttribute('hidden', vol.muted || vol.level === 0); $('volX').toggleAttribute('hidden', !(vol.muted || vol.level === 0));
  try { localStorage.setItem(VOL_KEY, JSON.stringify(vol)); } catch {}
}
$('volume').oninput = e => { vol.level = Number(e.target.value); vol.muted = false; applyVolume(); };
$('muteBtn').onclick = () => { vol.muted = !vol.muted; applyVolume(); };
applyVolume();

// ---------- email sign-up / log-in (server: server/server.js, same origin /api) ----------
let account = null;
const api = async (path, body) => {
  let res;
  try { res = await fetch('/api' + path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { return { error: 'no_server' }; }
  const data = await res.json().catch(() => ({ error: 'no_server' })); // static hosting answers /api with an HTML 404
  return res.ok ? data : { error: data.error || 'no_server' };
};
const authSay = (key, v) => { $('authMsg').textContent = t(key, v); };
const authFail = e => authSay('authErr_' + (['bad_email', 'agree', 'exists', 'wait', 'bad_code', 'expired', 'weak_password', 'bad_login', 'mail_fail', 'no_server'].includes(e) ? e : 'server'));
const showAccount = () => {
  const b = $('authBtn'); b.textContent = account ? account.email : t('authBtn');
  account ? b.removeAttribute('data-i18n') : b.setAttribute('data-i18n', 'authBtn'); // keep the email when the language changes
};
const authTab = login => {
  $('authTabSignup').setAttribute('aria-selected', !login); $('authTabLogin').setAttribute('aria-selected', login);
  $('signupForm').hidden = login; $('loginForm').hidden = !login; $('authMsg').textContent = '';
};
$('authTabSignup').onclick = () => authTab(false);
$('authTabLogin').onclick = () => authTab(true);
$('authClose').onclick = () => $('authSheet').close();
$('authBtn').onclick = async () => {
  if (!account) { authTab(false); $('authSheet').showModal(); return; }
  if (!confirm(t('logoutAsk'))) return;
  await api('/logout', {}); account = null; showAccount(); toast(t('loggedOut'));
};
$('suSend').onclick = async () => {
  const email = $('suEmail').value.trim();
  if (!$('suEmail').checkValidity() || !email) return authFail('bad_email');
  if (!$('suAgree').checked) return authFail('agree');
  $('suSend').disabled = true;
  const r = await api('/signup/code', { email, agree: true });
  setTimeout(() => { $('suSend').disabled = false; }, r.error ? 0 : 60e3); // the server allows one code a minute
  if (r.error) return authFail(r.error);
  $('suStep2').hidden = false; authSay('codeSent', { email }); $('suCode').focus();
};
$('signupForm').onsubmit = async e => {
  e.preventDefault();
  const r = await api('/signup/verify', { email: $('suEmail').value.trim(), code: $('suCode').value.trim(), password: $('suPw').value });
  if (r.error) return authFail(r.error);
  account = r; showAccount(); $('authSheet').close(); toast(t('signedUp'));
};
$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const r = await api('/login', { email: $('liEmail').value.trim(), password: $('liPw').value });
  if (r.error) return authFail(r.error);
  account = r; showAccount(); $('authSheet').close(); toast(t('loggedIn', { email: r.email }));
};
api('/me').then(r => { if (!r.error) { account = r; showAccount(); } });

// ---------- autosave + resume (localStorage + IndexedDB for files) ----------
const KEY = 'musicTeacher.session';
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...st, time: player?.time() || 0, lang: lang() })); } catch {}
  saveRecords();
}
addEventListener('pagehide', save);
const idb = new Promise(res => {
  try {
    const r = indexedDB.open('music-teacher', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
  } catch { res(null); }
});
async function idbPut(k, v) { const db = await idb; db?.transaction('files', 'readwrite').objectStore('files').put(v, k); }
async function idbGet(k) {
  const db = await idb; if (!db) return null;
  return new Promise(res => { const r = db.transaction('files').objectStore('files').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
}
let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
applyLang(saved?.lang || (navigator.language || 'ko').slice(0, 2));
if (saved?.source) $('resume').hidden = false;
$('resume').onclick = async () => {
  if (!saved) return;
  $('resume').hidden = true;
  setSpeed(saved.speed ?? 1); setSync(saved.sync ?? 0); setBpm(saved.bpm ?? 90);
  st.beats = saved.beats ?? 4; $('beats').value = st.beats; renderDots();
  setInst(saved.inst || 'piano'); setLoop(saved.loopA ?? null, saved.loopB ?? null);
  st.loopOn = !!saved.loopOn && st.loopA != null && st.loopB != null; refreshLabels();
  const midi = await idbGet('midi');
  if (midi) try { loadMidi(await midi.arrayBuffer()); } catch {}
  if (saved.source.type === 'song') openSong(saved.source.id, saved.time || 0);
  else if (saved.source.type === 'yt') { $('url').value = `https://youtu.be/${saved.source.id}`; await openYouTube(saved.source.id, saved.time || 0); }
  else { const f = await idbGet('media'); if (f) openFile(f, saved.source.name, saved.time || 0); else { toast(t('fileLost')); return; } }
  toast(t('resumed'));
};
