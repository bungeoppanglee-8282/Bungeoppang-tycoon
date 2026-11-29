"""MP3/WAV piano recording -> MIDI + MusicXML + score.html (draft score).

Run:
  pip install basic-pitch --no-deps && pip install onnxruntime pretty_midi resampy mir_eval librosa music21 verovio
  python transcribe.py song.mp3 out_dir [--time 12/8] [--title "..."]

shortcut: piano-only, two staves split at middle C, tempo from beat tracking; edit the
MusicXML in MuseScore for a publishable score.
"""
import argparse, html, pathlib, sys

import librosa
import numpy as np
import music21 as m21
import verovio
from basic_pitch import ICASSP_2022_MODEL_PATH
from basic_pitch.inference import predict

SPLIT = 60  # notes >= C4 go to the treble staff
HARMONICS = {12, 19, 24, 28, 31, 36}  # octave/fifth/... overtones that the model sometimes reports as notes


def drop_ghosts(events):
    """Drop a weak note that sits on an overtone of a stronger note starting at the same time."""
    keep = []
    for e in events:
        s, _, p, a = e[:4]
        ghost = any(abs(o[0] - s) < 0.06 and (p - o[2]) in HARMONICS and o[3] > a * 1.4 for o in events)
        if not ghost:
            keep.append(e)
    return keep


def beat_mapper(y, sr):
    """Seconds -> beat index via tracked beats, so rubato and tempo drift stay on the grid."""
    tempo, frames = librosa.beat.beat_track(y=y, sr=sr)
    bt = librosa.frames_to_time(frames, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    if len(bt) < 2:
        return (lambda t: t * bpm / 60.0), bpm
    step0, step1 = bt[1] - bt[0], bt[-1] - bt[-2]
    def to_beat(t):
        if t < bt[0]:
            return (t - bt[0]) / step0
        if t > bt[-1]:
            return len(bt) - 1 + (t - bt[-1]) / step1
        return float(np.interp(t, bt, np.arange(len(bt))))
    return to_beat, bpm


def transcribe(audio, out, time_sig, title):
    out.mkdir(parents=True, exist_ok=True)
    onnx = pathlib.Path(ICASSP_2022_MODEL_PATH).with_suffix('.onnx')
    _, midi, events = predict(str(audio), onnx, minimum_note_length=80, onset_threshold=0.55)
    if not events:
        sys.exit('no notes detected')
    events = drop_ghosts(events)
    kept = {(round(e[0], 3), int(e[2])) for e in events}
    inst = midi.instruments[0]
    inst.notes = [n for n in inst.notes if (round(n.start, 3), n.pitch) in kept]
    midi.write(str(out / 'transcribed.mid'))
    y, sr = librosa.load(str(audio), sr=22050, mono=True)
    to_beat, bpm = beat_mapper(y, sr)
    beat_ql = m21.meter.TimeSignature(time_sig).beatDuration.quarterLength
    first = min(to_beat(e[0]) for e in events)
    ql = lambda t: (to_beat(t) - np.floor(first)) * beat_ql  # seconds -> quarter-length offset

    score = m21.stream.Score()
    score.metadata = m21.metadata.Metadata(title=title, composer='auto transcription (draft)')
    for clef, keep in ((m21.clef.TrebleClef(), lambda p: p >= SPLIT), (m21.clef.BassClef(), lambda p: p < SPLIT)):
        part = m21.stream.Part()
        for start, end, pitch, *_ in events:
            if keep(pitch):
                n = m21.note.Note(int(pitch), quarterLength=max(0.25, ql(end) - ql(start)))
                part.insert(max(0.0, ql(start)), n)
        part.quantize((4, 3), processOffsets=True, processDurations=True, inPlace=True)
        part = part.chordify()
        part.insert(0, clef)
        part.insert(0, m21.meter.TimeSignature(time_sig))
        score.insert(0, part)
    key = score.analyze('key')
    for p in score.parts:
        p.insert(0, m21.key.KeySignature(key.sharps))
        for pt in p.recurse().pitches:  # chordify leaves stale naturals; recompute against the key
            pt.accidental = None if pt.accidental and pt.accidental.alter == 0 else pt.accidental
        p.makeNotation(inPlace=True)
        p.makeAccidentals(inPlace=True, overrideStatus=True, cautionaryNotImmediateRepeat=False)
    score.insert(0, m21.tempo.MetronomeMark(number=round(bpm)))
    xml = out / 'score.musicxml'
    score.write('musicxml', fp=str(xml))

    tk = verovio.toolkit()
    tk.setOptions({'pageWidth': 2100, 'pageHeight': 2970, 'scale': 40, 'adjustPageHeight': True})
    tk.loadFile(str(xml))
    pages = ''.join(f'<div class="page">{tk.renderToSVG(i)}</div>' for i in range(1, tk.getPageCount() + 1))
    (out / 'score.html').write_text(f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{html.escape(title)}</title>
<style>body{{margin:0;background:#f4f1ec;font-family:system-ui,sans-serif}}header{{padding:16px}}
.page{{background:#fff;margin:16px auto;max-width:900px;box-shadow:0 4px 18px #0002}}.page svg{{width:100%;height:auto}}</style>
</head><body><header><b>{html.escape(title)}</b> · {html.escape(str(key))} · {time_sig} · ♩≈{round(bpm)} ·
음 {len(events)}개 (자동 채보 초안)</header>{pages}</body></html>""", encoding='utf-8')
    return len(events), key, bpm


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('audio', type=pathlib.Path)
    ap.add_argument('out', type=pathlib.Path)
    ap.add_argument('--time', default='4/4')
    ap.add_argument('--title', default=None)
    a = ap.parse_args()
    n, key, bpm = transcribe(a.audio, a.out, a.time, a.title or a.audio.stem)
    print(f'{n} notes, key {key}, ~{bpm:.0f} bpm -> {a.out}')
