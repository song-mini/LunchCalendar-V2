# 팀 GTL 캘린더 — 작업 가이드

## 워크플로

- **수정사항이 생기면 채팅에서 한 번 확인받고 곧바로 `main` 브랜치에 직접 푸시한다.**
  - PR을 만들지 않는다 (사용자가 GitHub 들어가서 머지하는 두 번 일을 막기 위함).
  - 어떤 변경인지/어디를 만지는지 채팅에서 1줄로 확인한 뒤 push.
  - 절대 destructive 작업(`push --force`, `reset --hard`, 브랜치 삭제 등)은 명시적 허락 없이 하지 않는다.
  - 새 기능 추가가 아닌 명확한 버그/오타/픽스는 굳이 확인 없이 push 해도 된다 (의심스러우면 묻기).

## 리포 구조

- `index.html` — 단일 파일 SPA. UI/로직/CSS 인라인. 아이콘은 Tabler SVG 를 CSS 마스크(`.ti-이름`)로 내장 — 웹폰트 CDN 없음. 폰(720px 이하) 달력 칸은 아이콘만(식기+후보 수, 내가 투표한 날은 강조색, 회식 🍻, 휴무 팻말) — 이름·표·공휴일 이름은 칸을 눌러 여는 창에서. 월 선택은 한 줄로 접혀 있고 누르면 펼침(`toggleMonthPicker`).
  - 디자인 규칙: 오늘=강조색(`--accent`), 투표=`ti-thumb-up`, 1위=`ti-crown`, 랜덤=`ti-dice-5`, 회식=🍻. 아이콘만 있는 버튼은 원형, 창 안 버튼 12px·줄/타일 16px. 창 안 칸도 유리. 움직임 곡선은 `--ease-out/in/io/pop`(JS 는 `GTL_EASE`)과 스프링만 — 새 cubic-bezier 를 쓰지 않는다. 삭제는 확인창 대신 5초 되돌리기(`_deleteWithUndo`), 회식 취소만 확인창.
- `polish.js` — 연출 모음(셀 미리보기 · 컨페티 · 모달 모핑 · 팁 · 창이 닫힌 자리에 빛이 스치는 `gleam`). `index.html` 이 메인 스크립트와 부팅 스크립트 사이에서 읽는다. 없어도 앱은 동작.
- `fx.js` — 효과 레이어(polish.js 바로 뒤에서 읽음). 서울 시간대(아침·낮은 하나로, 저녁·밤 — 5분마다)와 실시간 날씨(서버 `/api/weather` 경유, 맑음·흐림·비·눈, 15분마다·실패 시 1분 뒤 재시도, 키 없음)로 칠하는 수채 하늘 배경 + 유리 판 · 무드등 · 비(빗발 + 물방울이 계속 새로 맺혔다 흘러내리거나 마름)/눈(화면에 붙은 결정이 녹아 물방울로 흐름, 날짜 칸 위에 쌓임) · HTML-in-Canvas 픽셀 분해 삭제 · 회식 취소 연출 · 제자리 메뉴 뽑기(후보가 카드처럼 모여 섞이고 한 장이 뽑혀 나옴, rollDice·rollDinnerDice 덮어씀) · 유리 자동완성 · 눈 오는 날 창 가장자리 성에(열 때 껴 있다가 2.3초에 녹음). 설정 > 효과에서 끄기(localStorage `gtl-fx`, `gtl-fx-wx`). 미리보기 버튼은 `/?fxpreview` 로 열 때만 보임. 마우스를 따라다니는 빛·렌즈는 넣지 않는다(사용자 규칙). 없어도 앱은 동작.
- `motion.js` — 달력 연출(fx.js 바로 뒤에서 읽음, render·sw·renderDinnerBanner 를 감쌈): 공동 휴무 칸 셔터+흔들리는 팻말, 달 넘길 때 새 달 글자 솟음, 공휴일 칸 색연필 칠, 저녁·밤 칸 불(fx.js 가 html 에 `lg-eve`), 새 후보 톡+링, 회식 태그 착지, 새해 첫 주 첫 접속 때 연도 굴림(localStorage `gtl-ny`), 회식 배너 펼침, D-day 오른쪽부터 맞춤, 다크 네온 점등(`_neonOn`), 해가 바뀌는 달 이동에서만 한 장 넘김(`turnPage`, 유리 칸 일곱 열을 왼쪽 축으로 휘어 넘김. 불투명한 종이가 화면 위로 날아가는 연출은 사용자가 어색하다고 해 뺌), 투표 물결(`_voteWave`, 효과 켜짐일 때), 하늘 수채 번짐(`_skyBleed`, fx.js 하늘 바뀔 때 부름). 팔레트·다크 스퀴지는 index.html `_squeegee`. 없어도 앱은 동작.
- `server.js` — 의존성 0개 Node HTTP 서버. `index.html` · `/polish.js` · `/fx.js` · `/motion.js` 정적 서빙(gzip+ETag, 쿼리스트링 무시) + `/api/weather` (서울 현재 날씨: Open-Meteo → 실패 시 met.no, 10분 캐시. fx.js 가 먼저 부르고 안 되면 브라우저에서 Open-Meteo 직접) + `/config.js` (Supabase env 주입) + `/api/holidays/:year` (KASI 공휴일 프록시) + `/healthz` (정적 ok, Render 헬스체크) + `/healthz/db` (entries 1건 read — Supabase 활동 핑용).
- `supabase/schema.sql` — Supabase Postgres 스키마 (entries / votes + 회식용 dinners / dinner_places / dinner_votes + 식당 정보 places(가격대·랜덤 제외) 테이블 + RLS. places 가 없으면 앱은 해당 기능만 끄고 동작. 투표 마감·도보 시간은 사용자 요청으로 뺌). 테이블이 추가되면 사용자가 Supabase SQL Editor에서 재실행해야 반영됨 (전체 idempotent).
- `.env.example` — 로컬 개발용 환경변수 템플릿.
- `supabase/fix-names.sql` — 식당 이름 정리(안 보이는 글자 제거·표기 통일·같은 날 중복 합침). SQL Editor 에서 한 번 실행, 재실행 안전, 마지막 표에 바뀐 내용.
- `supabase/fix-typos.sql` — 식당 이름 오타 고치기(맨 위 틀린→맞는 목록 적용, 같은 날 중복 합침) + 한 글자만 다른 이름 쌍을 결과 표에 '의심'으로 보여줌(자동으로 안 바꿈). fuzzystrmatch 확장 사용. 재실행 안전.
- `supabase/dinner-unique.sql` — 같은 날 회식 중복 막기: 이미 있는 중복은 가장 먼저 만든 회식으로 장소·투표를 옮겨 합치고 `dinners (year,month,day)` 유니크 인덱스 생성. 앱은 23505 거절 시 안내 후 다시 받음. SQL Editor 에서 한 번 실행, 재실행 안전. schema.sql 도 같은 인덱스를 만들되 중복이 남아 있으면 건너뜀.
- `supabase/ratings.sql` — 먹고 난 평가 테이블(식당마다 한 사람이 '또 갈래'/'글쎄' 하나). SQL Editor 에서 한 번 실행, 재실행 안전, schema.sql 에도 포함. 없으면 앱은 평가 버튼만 숨김. 버튼은 그날 1위에만, 오늘은 12시 이후·지난 날은 항상 보임. 랜덤 추가 비중은 index.html `pickWeight`(평가 + 오늘 칸이면 서울 날씨, 메뉴 종류는 이름으로 짐작 `menuMood`).
- `supabase/keepalive.sql` — **Render 웨이크업 핑 (유일한 스케줄러).** Supabase pg_cron + pg_net 으로 공휴일 뺀 평일 08:07~12:55(KST) 12분 간격 `/healthz` GET → 하루 25번 (Render 15분 sleep 기준에 3분 여유). **13시 이후엔 어떤 핑도 보내지 않는다 (봇 탐지 우려, 사용자 요청).** 밤·주말·공휴일은 일부러 잠들게 둠 (사용자 합의). 마지막 금요일·한국 공휴일은 함수에서 건너뜀 — 공휴일은 `http` 확장으로 Nager.Date 를 받아 `gtl_holidays` 테이블에 캐시(30일마다 갱신, 실패 시 기존 캐시 → 없으면 그냥 핑), 임시공휴일은 수동 insert. 사용자가 SQL Editor 에서 한 번 실행해야 적용 (재실행 안전). 배포 URL 이 바뀌면 파일 안 URL 수정 후 재실행. (예전 GitHub Actions keepalive 루프는 schedule 이 best-effort 라 하루 2~3번만 돌고 핑만 중복돼서 제거함)
- `.github/workflows/supabase-keepalive.yml` — Supabase Free 는 7일 무활동 시 프로젝트를 자동 일시중지한다. 웨이크업 핑은 주말·공휴일을 건너뛰므로 연휴가 길면 7일을 넘길 수 있어, 이 워크플로가 **매일** 오전(08:17·09:47·11:17 KST 세 번 예약 — GitHub schedule 이 이 리포에서 몇 시간씩 밀려서. 13시 넘어 밀려 실행되면 건너뜀) `/healthz/db` 를 쳐서 활동을 남긴다. 대상 URL 은 `KEEPALIVE_URL` 변수에서 유도. GitHub 의 60일 무커밋 자동 비활성화를 막으려고 실행할 때마다 자기 자신을 enable API 로 다시 켠다 (커밋 없음).

## 환경변수 (Render)

- `SUPABASE_URL`, `SUPABASE_ANON_KEY` — 필수
- `HOLIDAY_API_KEY` — 공휴일 표시용 (공공데이터포털 "특일 정보" 서비스키)
- `PORT` — Render가 자동 주입

## 로컬 미리보기

`SUPABASE_URL`/`SUPABASE_ANON_KEY`가 없으면 `index.html`이 인메모리 mock으로 동작 (시드 데이터 + mock fetch). `node server.js` 만으로도 페이지가 렌더링됨.
