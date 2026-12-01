# 뮤직티처 (Music Teacher)

브라우저에서 실행하는 악기 연습 웹앱. 빌드·설치 없이 정적 파일만으로 동작합니다.

## 실행

```bash
cd music-teacher
python3 -m http.server 8000     # 또는 npx serve
# 브라우저에서 http://localhost:8000
node tests/run.mjs              # 로직 자체 검사 (10개)
```

마이크·탭 오디오·음성 인식은 `localhost` 또는 HTTPS에서만 동작합니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| index.html / style.css | 벤토 그리드 UI (중요도 순 크기: 플레이어 > 악보 > 건반 > 티처 > 설정·악기 > 메트로놈·믹스·음성) |
| js/app.js | 플레이어, 건반, 오선지, 구간 반복, 기타·플루트, 녹음·비교, 메트로놈, 믹스, 스피커, 음성, 자동 저장 |
| js/midi.js | MIDI 파서 (형식 0·1, PPQ, 템포 변경) |
| js/pitch.js | 스펙트럼 배음 합산으로 다성 음 추정, 업로드 녹음 분석용 FFT |
| js/compare.js | 기준 MIDI와 감지 음 비교 (±0.7초, 0.26초 초과 시 빠름/늦음) |
| js/commands.js | 4개 언어 호출어 + 음성 명령 해석 |
| js/i18n.js | 한국어·영어·중국어·일본어 전체 문구 |
| js/instruments.js | 기타 12코드, 플루트 C4–C6 반음 운지 |
| js/wav.js | 합친 결과 WAV 인코딩 |
| sounds/*.mp3 | earshot으로 생성한 효과음 (메트로놈 강박·약박, 녹음 시작, 성공, 오류, 음성 명령 확인, 불러오기 클릭) |

## 이전 문서(Piano Lens) 대비 보완

- 업로드한 녹음 파일도 기준 MIDI와 비교 분석
- 녹음 합친 결과 WAV 파일로 저장
- 오류·상태 메시지까지 4개 언어 전부 번역 (테스트로 키 누락 검사)
- 메트로놈 켜기/끄기·템포, 믹스 재생/저장, 이어하기를 음성 명령에 연결
- 플루트 운지 C4–C6 반음 전체, 기타 코드 6 → 12개
- MIDI 트랙 길이 계산 버그 수정을 포함한 자체 테스트

## 여전히 남은 한계

- 유튜브 URL만으로 음·악보를 자동 추출하지 않음 → “탭 소리 연결”로 소리를 공유하거나 같은 곡 MIDI 연결
- 유튜브 속도는 플레이어가 허용하는 가장 가까운 값
- 음 인식은 배음 기반 추정 (반주·화음이 많으면 오인식)
- 비교는 음 높이·시점 비교이며 생성형 AI 수업이 아님
- 블루투스 페어링은 기기 설정에서, 출력 선택은 `selectAudioOutput` 지원 브라우저(Chrome 계열)만
- 업로드 녹음은 녹음 시작 = MIDI 0초로 가정

## MP3 → 악보 (tools/transcribe.py)

피아노 녹음을 MIDI + MusicXML + 악보 HTML로 바꿉니다. Basic Pitch(ONNX)로 음을 뽑고, 비트 추적으로 루바토를 박자 격자에 맞춘 뒤 music21·Verovio로 그립니다.

```bash
pip install basic-pitch --no-deps
pip install onnxruntime pretty_midi resampy mir_eval librosa music21 verovio
python music-teacher/tools/transcribe.py song.mp3 out --time 12/8 --title "Nocturne Op.9 No.2"
# out/transcribed.mid  → 뮤직티처 "MIDI 연결"에 넣으면 건반·악보·비교 기능에 바로 사용
# out/score.musicxml   → MuseScore에서 편집·인쇄
# out/score.html       → 바로 보는 악보
```

결과는 초안입니다. 오른손/왼손은 가온 C에서 나누고, 조성은 자동 추정입니다.

## 출시 전 할 일

- [x] 이용약관에 "개인 연습용이며, 곡과 영상의 저작권은 원저작자에게 있습니다"를 명시 → `terms.html` + 하단 문구 (사용자 요청, 2026-11-30). 앱 하단 링크와 4개 언어 문구 포함.
- [ ] 회원 탈퇴 버튼(계정·세션 삭제) — 개인정보보호법상 필요. 서버 API에 아직 없음.
- [ ] 개인정보 처리방침 별도 페이지 (지금은 `terms.html` 5항 초안).

## 서버 (이메일 회원가입) — `server/`

Node 22 + 내장 SQLite + nodemailer. `/api/*`만 처리하고, 정적 파일과 HTTPS는 Caddy가 맡습니다.

| API | 하는 일 |
|---|---|
| `POST /api/signup/code` `{email, agree}` | 6자리 인증번호 메일 발송 (10분 유효, 1분에 1번, IP당 시간당 10번) |
| `POST /api/signup/verify` `{email, code, password}` | 번호 확인 → 가입 → 로그인 쿠키 (5번 틀리면 번호 폐기) |
| `POST /api/login` · `POST /api/logout` · `GET /api/me` | 로그인 · 로그아웃 · 현재 계정 |

```bash
cd server && npm install && npm test   # 가짜 메일로 가입 흐름 7가지 검사
npm start                              # SMTP 설정이 없으면 인증번호를 로그에 출력 (개발용)
```

오라클 VM 배포 (Ubuntu):
1. `sudo apt install -y caddy nodejs` (Node 22 이상), 이 폴더를 `/srv/music-teacher`에 복사.
2. `server/.env` 작성 (채팅에 붙여넣지 말고 서버에서 직접):
   `NODE_ENV=production`, `SMTP_HOST`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS`(앱 비밀번호), `MAIL_FROM`.
   예: 네이버 메일 SMTP는 `smtp.naver.com`, 메일 설정에서 SMTP 사용을 켜야 합니다.
3. `node --env-file=.env --disable-warning=ExperimentalWarning server.js`를 systemd 서비스로 등록.
4. `server/Caddyfile`의 `example.com`을 내 도메인으로 바꿔 `/etc/caddy/Caddyfile`에 넣고 `sudo systemctl reload caddy`.
