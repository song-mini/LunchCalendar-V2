/* fx.js — 앱 위에 얹는 효과 레이어. 없어도 앱은 그대로 동작한다 (설정 > 효과에서 끄고 켬, localStorage gtl-fx / gtl-fx-wx).
   - 배경: 서울 시간대(아침·낮·저녁·밤)와 날씨(맑음·흐림·비·눈, Open-Meteo)를 따로 반영한 수채 하늘. 크기·날씨·테마가 바뀔 때만 한 번 칠한다.
   - 유리: 상단 바·오늘 위젯·회식 배너·월 선택은 유리판, 달력 칸은 반투명. 가까이 가면 판 전체가 고르게 밝아진다 (포인터를 따라다니는 빛·렌즈는 없음).
   - 날씨: 비 = 빗발 + 유리에 계속 새로 맺혔다 흘러내리거나 마르는 물방울, 눈 = 화면에 붙어 녹아 흐르는 결정 + 달력 칸 윗면에 쌓이고 천천히 녹음 (포인터로 쓸면 털림, 달을 넘기면 함께 미끄러져 사라짐).
   - html-in-canvas(Chrome 157+): 후보·회식 삭제 때 실제 화면 픽셀을 읽어 알갱이로 흩뜨린다. 지원하지 않으면 가루 효과로 대체.
   - 오늘 위젯 무드등, 유리 자동완성(자모·초성 검색), 메뉴 정해줘(후보가 카드처럼 모여 섞이고 한 장이 뽑혀 나옴), 달 넘김 물결, 말랑한 누름.
   - 움직임 줄이기·투명도 줄이기를 따르고, 탭이 숨으면 그리기를 멈춘다. ?fxpreview 를 붙이면 시간·날씨 미리보기 버튼이 나온다. */
(() => {
  const root = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const RT = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
  const COARSE = matchMedia('(pointer: coarse)').matches;
  const LIT = () => { try { return root.getAttribute('data-theme') !== 'dark' && (W.phase === 'day' || W.phase === 'dawn'); } catch (_) { return false; } }; // 밝은 하늘: 비·눈이 묻히지 않게 그림자·대비를 올린다
  const isChromium = !!(window.chrome || /Chrome\/|Edg\//.test(navigator.userAgent)) && !/Firefox/.test(navigator.userAgent);
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } } };
  let ON = ls.get('gtl-fx') !== '0';       // 설정 > 효과 (기기에 저장)
  let WXON = ls.get('gtl-fx-wx') !== '0';  // 화면에 비·눈 맺힘
  if (ON) root.classList.add('lgfx');

  /* ---------- 스프링 곡선 ---------- */
  function springCurve(zeta, omega) {
    const raw = []; let x = 0, v = 0, t = 0, settle = 0; const dt = 1 / 240;
    while (t < 3) { const a = -2 * zeta * omega * v - omega * omega * (x - 1); v += a * dt; x += v * dt; t += dt; raw.push(x); if (Math.abs(x - 1) < .001 && Math.abs(v) < .01) { if (++settle > 20) break; } else settle = 0; }
    const n = 40, pts = []; for (let i = 0; i <= n; i++) pts.push(raw[Math.min(raw.length - 1, Math.round(i / n * (raw.length - 1)))].toFixed(3));
    pts[n] = '1'; return { e: 'linear(' + pts.join(',') + ')', ms: Math.round(raw.length * dt * 1000) };
  }
  const hasLinear = CSS.supports('animation-timing-function', 'linear(0, 1)');
  const S_POP = hasLinear ? springCurve(.72, 17) : { e: GTL_EASE.pop, ms: 420 };
  const S_INK = hasLinear ? springCurve(.8, 24) : { e: GTL_EASE.pop, ms: 300 };
  const S_PRESS = hasLinear ? springCurve(.42, 22) : { e: GTL_EASE.pop, ms: 420 };
  const anim = (el, kf, o) => {
    if (!el || !el.animate) return null;
    if (RM.matches) { const last = kf[kf.length - 1]; return el.animate([{ opacity: kf[0].opacity ?? 1 }, { opacity: last.opacity ?? 1 }], { duration: Math.min(160, o.ms || 160), fill: o.fill || 'none' }); }
    return el.animate(kf, { duration: o.ms, easing: o.e, delay: o.delay || 0, fill: o.fill || 'none' });
  };

  /* ---------- CSS ---------- */
  const css = `
  @property --lgp{syntax:'<percentage>';inherits:false;initial-value:-20%}
  @property --wxA{syntax:'<color>';inherits:true;initial-value:#c8d6ea}
  @property --wxB{syntax:'<color>';inherits:true;initial-value:#e6dcf0}
  @property --wxC{syntax:'<color>';inherits:true;initial-value:#d7e8ee}
  @property --wxD{syntax:'<color>';inherits:true;initial-value:#ead7e6}
  @property --wxE{syntax:'<color>';inherits:true;initial-value:#dcd7f0}
  :root.lgfx{transition:--wxA 4s ease,--wxB 4s ease,--wxC 4s ease,--wxD 4s ease,--wxE 4s ease}
  .lgfx .bg-aurora{display:none}
  #lgsky{position:fixed;inset:0;width:100vw;height:100vh;z-index:1;pointer-events:none;display:block}

  /* 창은 사라지고(투명), 판들이 하늘 위에 직접 뜬 유리가 된다. 달력 칸은 한 장의 서리 유리(.cal) 위 밝은 타일 */
  .lgfx[data-glass="on"] .window{background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:none!important;border-color:transparent!important}
  .lgfx[data-glass="on"] .title-bar{background:color-mix(in oklch,var(--surface) 34%,transparent)!important;-webkit-backdrop-filter:blur(26px) saturate(190%)!important;backdrop-filter:blur(26px) saturate(190%)!important;border-radius:22px!important;margin:0 var(--lg-side,24px) 6px;top:10px!important;box-shadow:0 14px 34px -18px rgba(20,30,60,.45)!important}
  .lgfx[data-glass="on"] .title-bar::after{display:none}
  .lgfx[data-glass="on"] .today-card,.lgfx[data-glass="on"] .tabs-wrap,.lgfx[data-glass="on"] .dinner-banner{
    background:color-mix(in oklch,var(--surface) 30%,transparent)!important;-webkit-backdrop-filter:blur(24px) saturate(200%) brightness(1.06);backdrop-filter:blur(24px) saturate(200%) brightness(1.06);
    border-color:transparent!important;box-shadow:0 18px 40px -20px rgba(20,30,60,.5),0 2px 6px -3px rgba(20,30,60,.18)!important}
  @media (max-width:960px){:root{--lg-side:16px}}@media (max-width:720px){:root{--lg-side:12px}}
  .lgfx[data-glass="on"] .big-date{border-bottom-color:rgba(255,255,255,.45)!important}
  /* 칸은 지금 앱 테두리·오늘·회식·공휴일 표시를 그대로 두고 배경만 살짝 비친다 (칸 뒤 블러 없음 = 가볍다) */
  .lgfx[data-glass="on"] .cell:not(.empty):not(.today):not(.wknd):not(.hol):not(.off){background:color-mix(in oklch,var(--surface-solid) 86%,transparent)}
  .lgfx[data-glass="on"] .cell.wknd:not(.today){background:linear-gradient(var(--wk-bg),var(--wk-bg)),color-mix(in oklch,var(--surface-solid) 82%,transparent)}
  [data-theme="dark"].lgfx[data-glass="on"] .cell.wknd:not(.today){background:linear-gradient(var(--wk-bg),var(--wk-bg)),color-mix(in oklch,var(--surface-2) 90%,transparent)}
  .lgfx[data-glass="on"] .cell.hol:not(.today){background:linear-gradient(var(--hol-bg),var(--hol-bg)),color-mix(in oklch,var(--surface-solid) 82%,transparent)}
  [data-theme="dark"].lgfx[data-glass="on"] .cell.hol:not(.today){background:linear-gradient(var(--hol-bg),var(--hol-bg)),color-mix(in oklch,var(--surface-2) 90%,transparent)}
  .lgfx[data-glass="on"] .cell.off:not(.today){background:linear-gradient(var(--off-bg),var(--off-bg)),color-mix(in oklch,var(--surface-solid) 82%,transparent)}
  [data-theme="dark"].lgfx[data-glass="on"] .cell.off:not(.today){background:linear-gradient(var(--off-bg),var(--off-bg)),color-mix(in oklch,var(--surface-2) 90%,transparent)}
  .lgfx[data-glass="on"] .cell.today{background:linear-gradient(var(--today-bg),var(--today-bg)),color-mix(in oklch,var(--surface-solid) 82%,transparent)}
  [data-theme="dark"].lgfx[data-glass="on"] .cell.today{background:linear-gradient(var(--today-bg),var(--today-bg)),color-mix(in oklch,var(--surface-2) 90%,transparent)}
  [data-theme="dark"].lgfx[data-glass="on"] .today-card,[data-theme="dark"].lgfx[data-glass="on"] .tabs-wrap,[data-theme="dark"].lgfx[data-glass="on"] .dinner-banner,[data-theme="dark"].lgfx[data-glass="on"] .title-bar{background:color-mix(in oklch,var(--surface) 42%,transparent)!important;-webkit-backdrop-filter:blur(24px) saturate(160%) brightness(.9)!important;backdrop-filter:blur(24px) saturate(160%) brightness(.9)!important}
  [data-theme="dark"].lgfx[data-glass="on"] .cell:not(.empty):not(.today):not(.wknd):not(.hol):not(.off){background:color-mix(in oklch,var(--surface-2) 78%,transparent)}
  /* 밝은 화면: 유리 티가 나게 — 더 맑은 판 + 진한 채도 굴절 + 위쪽 흰 반사 + 아래 어두운 두께선 + 가는 바깥 윤곽 */
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] :is(.today-card,.tabs-wrap,.dinner-banner,.title-bar){
    background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,.14) 46%,rgba(255,255,255,.22))!important;
    -webkit-backdrop-filter:blur(18px) saturate(240%) contrast(1.06) brightness(1.04);backdrop-filter:blur(18px) saturate(240%) contrast(1.06) brightness(1.04);
    box-shadow:inset 0 1.5px 0 rgba(255,255,255,.95),inset 0 -1.5px 0 rgba(30,45,80,.10),inset 0 0 0 1px rgba(255,255,255,.45),0 0 0 .5px rgba(30,45,80,.16),0 22px 44px -22px rgba(25,40,80,.45),0 3px 8px -4px rgba(25,40,80,.18)!important}
  :root:not([data-theme="dark"]).lgfx .lg-shine{box-shadow:inset 0 16px 22px -16px rgba(255,255,255,1),inset 0 -12px 20px -14px rgba(30,45,80,.16)}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell:not(.empty):not(.today):not(.wknd):not(.hol):not(.off){background:linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,.26))}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell:not(.empty):not(.today){border-color:rgba(255,255,255,.7)}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell.wknd:not(.today){background:linear-gradient(180deg,color-mix(in oklch,var(--wk-bg) 55%,transparent),color-mix(in oklch,var(--wk-bg) 30%,transparent))}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell:not(.empty):hover{background:linear-gradient(180deg,rgba(255,255,255,.7),rgba(255,255,255,.45))}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell:not(.empty){box-shadow:inset 0 1.5px 0 rgba(255,255,255,.95),inset 0 -1px 0 rgba(30,45,80,.08),0 0 0 .5px rgba(30,45,80,.12),0 8px 18px -12px rgba(25,40,80,.32)}
  /* 오늘 칸 — 흰 판으로 채우지 않는다. 다른 칸과 같은 반투명 유리에 강조색 테두리와 은은한 글로우만 (사용자 요청) */
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell.today:not(.empty){background:linear-gradient(180deg,rgba(255,255,255,.44),rgba(255,255,255,.24));border-color:color-mix(in srgb,var(--accent) 80%,transparent);
    box-shadow:inset 0 0 0 2.5px rgba(255,255,255,.6),inset 0 0 26px -4px color-mix(in srgb,var(--accent) 38%,rgba(255,255,255,.7)),0 0 24px 1px color-mix(in srgb,var(--accent) 26%,rgba(255,255,255,.62))}
  [data-theme="dark"].lgfx[data-glass="on"] .cell.today:not(.empty){background:color-mix(in oklch,var(--surface-2) 62%,transparent);border-color:color-mix(in srgb,var(--accent) 62%,transparent);
    box-shadow:inset 0 0 22px -8px color-mix(in srgb,var(--accent) 45%,transparent),0 0 24px -2px color-mix(in srgb,var(--accent) 38%,transparent)}
  /* 오늘 위젯의 1위 카드도 불투명 대신 얇은 유리 */
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .today-card .today-leader{background:rgba(255,255,255,.34);border-color:rgba(255,255,255,.6);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),0 0 20px -6px rgba(255,255,255,.7)}
  [data-theme="dark"].lgfx[data-glass="on"] .today-card .today-leader{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.1);box-shadow:0 0 20px -8px color-mix(in srgb,var(--accent) 40%,transparent)}
  /* 날짜 팝업(모달)도 판들과 같은 유리 — 글이 많으니 판보다 조금 더 흰 유리. 뒤 어둡기는 줄여 하늘이 비치게 */
  .lgfx .backdrop{background:radial-gradient(900px circle at var(--bx,50%) var(--by,50%),rgba(20,28,48,.10),rgba(20,28,48,.30))}
  [data-theme="dark"].lgfx .backdrop{background:radial-gradient(900px circle at var(--bx,50%) var(--by,50%),rgba(0,0,0,.30),rgba(0,0,0,.55))}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .modal{
    background:linear-gradient(180deg,rgba(255,255,255,.72),rgba(255,255,255,.48) 42%,rgba(255,255,255,.56))!important;
    -webkit-backdrop-filter:blur(26px) saturate(220%) brightness(1.04);backdrop-filter:blur(26px) saturate(220%) brightness(1.04);
    border-color:transparent!important;
    box-shadow:inset 0 1.5px 0 rgba(255,255,255,.95),inset 0 -1.5px 0 rgba(30,45,80,.10),inset 0 0 0 1px rgba(255,255,255,.5),0 0 0 .5px rgba(30,45,80,.16),0 30px 70px -28px rgba(20,32,70,.55),0 4px 12px -6px rgba(20,32,70,.2)!important}
  [data-theme="dark"].lgfx[data-glass="on"] .modal{background:color-mix(in oklch,var(--surface) 58%,transparent)!important;
    -webkit-backdrop-filter:blur(26px) saturate(160%) brightness(.86);backdrop-filter:blur(26px) saturate(160%) brightness(.86);border-color:rgba(255,255,255,.08)!important}
  /* 팝업 안 후보 줄·입력칸도 불투명 대신 얇은 유리 */
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .modal :is(.erow,.inp,textarea,.st-tile,.pm-row){background:rgba(255,255,255,.55)!important;border-color:rgba(255,255,255,.75)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 0 0 .5px rgba(30,45,80,.1)}
  :root:not([data-theme="dark"]).lgfx[data-glass="on"] .modal .erow:hover{background:rgba(255,255,255,.72)!important}
  [data-theme="dark"].lgfx[data-glass="on"] .modal :is(.erow,.inp,textarea,.st-tile,.pm-row){background:rgba(255,255,255,.06)!important;border-color:rgba(255,255,255,.1)!important}
  .lgfx .modal :is(.st-segs,.pm-price){background:rgba(30,45,80,.07);border-color:transparent}
  [data-theme="dark"].lgfx .modal :is(.st-segs,.pm-price){background:rgba(255,255,255,.07)}
  .lgfx .modal .st-bar{background:rgba(30,45,80,.09)}
  [data-theme="dark"].lgfx .modal .st-bar{background:rgba(255,255,255,.09)}
  .lgfx .modal>.lg-shine::after,.lgfx .modal>.lg-shine .lg-rg{display:none}
  .lgfx .dow:not(.sun):not(.sat){color:color-mix(in oklch,var(--text) 72%,transparent)}
  #lgsnow{position:fixed;inset:0;width:100vw;height:100vh;z-index:61;pointer-events:none}
  #lgdrops{position:fixed;inset:0;width:100vw;height:100vh;z-index:60;pointer-events:none}
  /* 맑은 낮: 유리판 위로 물결 같은 햇빛 무늬(코스틱)가 천천히 흐른다 */
  .lg-caus{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:0}
  .lg-caus::before{content:"";position:absolute;left:-50%;top:-50%;width:200%;height:200%;opacity:.16;will-change:transform;animation:lgCaus 38s linear infinite;
    background:radial-gradient(closest-side,rgba(255,255,255,.55),transparent) 0 0/140px 90px,radial-gradient(closest-side,rgba(255,250,225,.5),transparent) 70px 45px/150px 110px,radial-gradient(closest-side,rgba(255,255,255,.35),transparent) 30px 80px/110px 130px}
  [data-theme="dark"] .lg-caus::before{opacity:.08}
  [data-theme="dark"].lg-sun .lg-pile,[data-theme="dark"].lg-dusk .lg-pile{box-shadow:0 18px 40px -20px rgba(0,0,0,.6)!important}
  @keyframes lgCaus{from{transform:translate(0,0) rotate(0)}to{transform:translate(-140px,-90px) rotate(8deg)}}
  @media (prefers-reduced-motion: reduce){.lg-caus::before{animation:none}}
  /* 오늘 위젯 무드등 — 시간·날씨에 맞춘 세 색 빛이 은은하게 매번 다른 곳·다른 박자로 떠돈다 (정해진 반복 없음, transform·opacity 만 = 합성 단계에서 끝나 가볍다) */
  .lgfx .big-date{background:linear-gradient(180deg,color-mix(in srgb,var(--wxC) 14%,transparent),transparent 90%)!important}
  .lgfx .big-date::before,.lgfx .big-date::after{display:none!important}
  .lg-moodbox{position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden;border-radius:inherit}
  .lg-mood{position:absolute;left:0;top:0;border-radius:50%;will-change:transform,opacity;opacity:0}
  [data-theme="dark"] .lg-moodbox{filter:brightness(.78) saturate(1.1)}
    background:color-mix(in oklch,var(--surface) 55%,transparent);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.06),inset 0 1px 0 rgba(255,255,255,.8);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);white-space:nowrap}

  /* 유리 테두리 — 왼쪽 위에서 빛을 받는 고정 림. 가까이 가면(--near) 밝아진다 */
  .lg-rel:not(.cal-ghost){position:relative}
  .lgfx .lg-shine{position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
    box-shadow:inset 0 12px 18px -14px rgba(255,255,255,.9),inset 0 -10px 18px -14px rgba(60,40,20,.12)}
  [data-theme="dark"].lgfx .lg-shine{box-shadow:inset 0 12px 18px -14px rgba(255,255,255,.14),inset 0 -10px 18px -14px rgba(0,0,0,.4)}
  .lgfx .lg-shine::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.6px;
    background:conic-gradient(from 215deg at 50% 50%,#fff,rgba(255,255,255,.35) 16%,rgba(255,255,255,0) 30%,rgba(255,255,255,0) 40%,rgba(255,255,255,.8) 50%,rgba(255,255,255,0) 62%,rgba(255,255,255,0) 72%,rgba(255,255,255,.4) 86%,#fff);
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);
    opacity:calc(.75 + var(--near,0) * .25)}
  .lgfx .lg-shine::after{content:"";position:absolute;inset:0;border-radius:inherit;opacity:var(--near,0);
    background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04) 60%);box-shadow:0 0 14px -4px color-mix(in srgb,var(--wxA) 50%,transparent)}
  .lgfx .lg-rg{position:absolute;inset:0;border-radius:inherit;padding:1.5px;opacity:var(--near,0);background:linear-gradient(160deg,#fff,color-mix(in srgb,var(--wxA) 45%,white) 50%,rgba(255,255,255,.7));
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
  [data-theme="dark"].lgfx .lg-shine::after{background:linear-gradient(180deg,rgba(255,255,255,.06),transparent 60%)}
  /* 호버: 칸이 살짝 떠오르며 날씨 색으로 빛난다 */
  .lgfx[data-glass="on"] .cell:not(.empty){transition:transform .35s var(--ease-pop),box-shadow .3s,background-color .2s}
  .lgfx[data-glass="on"] .cell:not(.empty):hover{transform:translateY(-2px);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 16px 30px -14px rgba(30,50,100,.38),0 0 30px -4px color-mix(in srgb,var(--wxA) 70%,transparent)}
  .lgfx .tabs-wrap .tab:not(.active):hover,.lgfx .title-bar .icon-btn:hover{background:rgba(255,255,255,.45)!important;box-shadow:0 0 16px -4px color-mix(in srgb,var(--wxA) 70%,transparent)}
  [data-theme="dark"].lgfx .tabs-wrap .tab:not(.active):hover{background:rgba(255,255,255,.1)!important}
  /* 모서리 통일 — 바깥 판 24 · 안쪽 카드 16 · 칸 14 · 작은 줄 12 · 알약 999 (안쪽 = 바깥 − 여백) */
  .lgfx .title-bar,.lgfx .today-card,.lgfx .dinner-banner{border-radius:24px!important}
  .lgfx .today-card .today-leader,.lgfx .erow,.lgfx .pm-row,.lgfx .st-tile,.lgfx .dice-btn{border-radius:16px!important}
  .lgfx .cell{border-radius:14px!important}
  .lgfx .today-card .today-row,.lgfx .modal .inp,.lgfx .modal .btn,.lgfx .modal button.lm-add,.lgfx .lgac-it,.lgfx .lgac-ink{border-radius:12px!important}
  .lgfx .lgac{border-radius:18px}
  .lgfx .modal{border-radius:28px!important}
  @media (max-width:720px){.lgfx .title-bar,.lgfx .today-card,.lgfx .dinner-banner{border-radius:20px!important}.lgfx .cell{border-radius:11px!important}
    /* 폰: 스크롤되는 글자가 상단 바에 겹쳐 보이지 않게 판을 더 채우고, 칸도 조금 더 하얗게 해 아이콘·날짜가 또렷하게 */
    :root:not([data-theme="dark"]).lgfx[data-glass="on"] .title-bar{background:color-mix(in oklch,var(--surface-solid) 90%,transparent)!important}
    [data-theme="dark"].lgfx[data-glass="on"] .title-bar{background:color-mix(in oklch,var(--surface) 92%,transparent)!important}
    :root:not([data-theme="dark"]).lgfx[data-glass="on"] .cell:not(.empty):not(.today):not(.wknd):not(.hol):not(.off){background:linear-gradient(180deg,rgba(255,255,255,.72),rgba(255,255,255,.52))}
    :root{--lg-side:0px}.window-body{padding-left:0!important;padding-right:0!important}}
  /* 월 목록 — 글자는 진하게, 지금 달은 흰 알약, 후보 있는 달은 점 */
  .lgfx[data-glass="on"] .tabs-wrap{background:color-mix(in oklch,var(--surface) 56%,transparent)!important}
  .lgfx .tabs-wrap .tab{color:var(--text)!important;font-weight:600;transition:background-color .2s,box-shadow .2s}
  .lgfx[data-glass="on"] .tab.active,.lgfx[data-glass="on"] .tab-ink{background:#fff!important;color:var(--accent)!important;font-weight:700;box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 4px 14px -4px rgba(20,30,60,.28),inset 0 1px 0 #fff!important}
  [data-theme="dark"].lgfx[data-glass="on"] .tab.active,[data-theme="dark"].lgfx[data-glass="on"] .tab-ink{background:rgba(255,255,255,.2)!important;color:#fff!important}
  .lgfx[data-glass="on"] .tabs-wrap .tab.active.ink-pending{background:transparent!important;box-shadow:none!important;color:var(--text)!important;font-weight:600}
  .lgfx .tabs-wrap .tab.has-data::after{opacity:1!important;width:5px!important;height:5px!important}
  [data-theme="dark"].lgfx .lg-shine::before{opacity:calc(.3 + var(--near,0) * .3)}
`;
  const st = document.createElement('style'); st.id = 'glassfx-css'; document.head.appendChild(st);

  /* ---------- 서울 날씨 · 시간 ---------- */
  const SEOUL = { lat: 37.5665, lon: 126.978 };
  const seoulHour = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()); const h = +p.find(x => x.type === 'hour').value % 24, m = +p.find(x => x.type === 'minute').value; return h + m / 60; };
  const phaseOf = h => h >= 5.5 && h < 17 ? 'day' : h >= 17 && h < 19.5 ? 'dusk' : 'night';
  const kindOf = c => c <= 1 ? 'clear' : c <= 48 ? 'cloudy' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : 'rain';
  const WXNAME = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈' };
  let LIVE = null;      // {kind, temp, isDay}
  let PREVIEW = null;   // 미리보기로 고른 날씨/시간
  // 서버(/api/weather, Open-Meteo→met.no, 10분 캐시)를 먼저, 안 되면 브라우저에서 Open-Meteo 직접.
  // 둘 다 실패하면 1분 뒤 다시 시도 (성공하면 15분 주기).
  let liveRetry = 0, liveAt = 0;
  // 탭을 오래 숨겼다 돌아오면 바로 새로 받기
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ON && Date.now() - liveAt > 15 * 60 * 1000) fetchLive(); });
  async function getJson(url) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 6000);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    finally { clearTimeout(tm); }
  }
  async function fetchLive() {
    clearTimeout(liveRetry);
    try {
      const j = await getJson('/api/weather');
      if (!j || !j.kind) throw new Error('bad');
      LIVE = { kind: j.kind, temp: j.temp, isDay: !!j.isDay, source: j.source };
    } catch (_) {
      try {
        const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${SEOUL.lat}&longitude=${SEOUL.lon}&current=weather_code,is_day,temperature_2m&timezone=Asia%2FSeoul`);
        const c = j.current;
        LIVE = { kind: kindOf(c.weather_code), temp: Math.round(c.temperature_2m), isDay: !!c.is_day, source: 'open-meteo(browser)' };
      } catch (_) { liveRetry = setTimeout(() => { if (ON && !document.hidden) fetchLive(); }, 60 * 1000); }
    }
    window.__gtlWeather = LIVE;   // 콘솔에서 확인용
    liveAt = Date.now();
    applyWx();
  }
  function wxNow() {
    const h = seoulHour();
    let phase = PREVIEW && PREVIEW.phase || phaseOf(h); if (phase === 'dawn') phase = 'day';
    const kind = PREVIEW && PREVIEW.kind || (LIVE ? LIVE.kind : 'clear');
    return { h, fixedPhase: !!(PREVIEW && PREVIEW.phase), phase, kind, temp: !(PREVIEW && PREVIEW.kind) && LIVE ? LIVE.temp : null, live: !PREVIEW && !!LIVE };
  }
  /* 하늘 색: [위, 아래, 글로우 세 색]. 글로우는 시간대마다 서로 어울리는 2~3색만 쓴다 (사용자: 색이 너무 많다).
     시간대 사이에서는 서울 시각에 따라 조금씩 섞여, 하루 동안 색이 천천히 옮겨 간다 */
  const PALK = { // [날씨][시간대] — 같은 시간대라도 날씨마다, 같은 날씨라도 시간대마다 다른 하늘
    clear: {
      day:   ['#94c6e8', '#b6d8df', '#7ebce2', '#86c9ad', '#e6c27a'], // 날짜 칸(흰 반투명)과 구분되게 한 톤 진하게 — 하늘색·민트, 쨍한 파랑은 피함
      dusk:  ['#5b5a9e', '#ffc596', '#ff9c7a', '#f3a0c2', '#a99af0'],
      night: ['#3c4586', '#6d66a6', '#7383df', '#5dbccc', '#a07ed6'] },
    cloudy: {
      day:   ['#8597ae', '#bfc9d6', '#99abc4', '#aebdb4', '#b5adca'],
      dusk:  ['#5d5f72', '#a99c9c', '#b48e86', '#9c8ca2', '#7f7e9c'],
      night: ['#272b36', '#3d424e', '#4a505e', '#46525e', '#555668'] },
    rain: {
      day:   ['#5f7891', '#aebccb', '#7893b4', '#86aeb8', '#9a96c0'],
      dusk:  ['#4b4a74', '#a28496', '#b27c88', '#8e80aa', '#7a74b2'],
      night: ['#1d2538', '#2e3c50', '#34506c', '#2f5e68', '#4a4c7a'] },
    snow: {
      day:   ['#9fb8d8', '#d9e3ef', '#adc6e6', '#c9cbea', '#b5d9e6'],
      dusk:  ['#8f88ba', '#f0d4dc', '#e8afc0', '#cab4de', '#aaa7e2'],
      night: ['#283150', '#4c5678', '#5c6e9c', '#6c88aa', '#7c74aa'] },
  };
  // 서울 시각 → 시간대 섞기 [시각, 시간대]
  const ANCH = [[0, 'night'], [4.8, 'night'], [7.4, 'day'], [15.8, 'day'], [17.8, 'dusk'], [18.9, 'dusk'], [20.6, 'night'], [24, 'night']];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const mixArr = (a, b, t) => a.map((c, i) => mix(c, b[i], t));
  function basePal(w) {
    const PAL = PALK[w.kind] || PALK.clear; if (w.fixedPhase) return (PAL[w.phase] || PAL.day).slice();
    const h = w.h;
    for (let i = 0; i < ANCH.length - 1; i++) {
      const [h0, k0] = ANCH[i], [h1, k1] = ANCH[i + 1];
      if (h >= h0 && h <= h1) { const t = h1 > h0 ? (h - h0) / (h1 - h0) : 0; const e = t * t * (3 - 2 * t); return mixArr(PAL[k0], PAL[k1], e); }
    }
    return PAL[w.phase].slice();
  }
  // 반환: [위, 아래, A, B, C, D, E] — D·E 는 같은 색 계열 안의 중간색 (예전 코드와 호환)
  function palette(w) {
    let b = basePal(w);
    return [...b, mix(b[2], b[4], .5), mix(b[3], b[4], .5)];
  }
  const ICON = {
    clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="#ffb627" stroke="#ffb627"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="#ffb627"/></svg>',
    night: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#8f9cf5"/></svg>',
    cloudy: '<svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 11 3.5 3.5 0 0 0 7 18z" fill="#9aa6ba"/></svg>',
    rain: '<svg viewBox="0 0 24 24"><path d="M7 14h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 7 3.5 3.5 0 0 0 7 14z" fill="#8a9bb5"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" stroke="#4f8fd6" stroke-width="2" stroke-linecap="round"/></svg>',
    snow: '<svg viewBox="0 0 24 24"><path d="M7 13h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 6 3.5 3.5 0 0 0 7 13z" fill="#a3b3c9"/><g fill="#7fb0e8"><circle cx="8" cy="17" r="1.3"/><circle cx="12" cy="19.5" r="1.3"/><circle cx="16" cy="17" r="1.3"/></g></svg>',
  };
  let W = wxNow(), P = palette(W);
  function applyWx() {
    W = wxNow(); P = palette(W);
    root.style.setProperty('--wxA', P[2]); root.style.setProperty('--wxB', P[3]); root.style.setProperty('--wxC', P[4]); root.style.setProperty('--wxD', P[5]); root.style.setProperty('--wxE', P[6]);
    root.classList.toggle('lg-sun', ON && W.kind === 'clear' && (W.phase === 'day' || W.phase === 'dawn')); root.classList.toggle('lg-dusk', ON && W.phase === 'dusk' && W.kind !== 'rain'); root.classList.toggle('lg-eve', ON && (W.phase === 'dusk' || W.phase === 'night')); // lg-eve: motion.js 저녁 불
    sky.reset(); chip(); fxw.set(WXON ? W.kind : 'clear'); document.querySelectorAll('.lg-pile').forEach(caus);
  }

  /* 무드등: 빛 세 덩어리. 한 구간이 끝날 때마다 다음 위치·크기·밝기·시간을 새로 뽑아 이어 가서 같은 움직임이 되풀이되지 않는다.
     Web Animations 로 넘겨 매 프레임 JS 가 돌지 않는다 */
  const MOODC = ['--wxA', '--wxB', '--wxC'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function mood(bd) {
    let box = bd.querySelector(':scope>.lg-moodbox');
    if (!ON) { if (box) { box.querySelectorAll('.lg-mood').forEach(m => m.getAnimations().forEach(a => a.cancel())); box.remove(); } return; }
    if (box) return;
    box = document.createElement('span'); box.className = 'lg-moodbox'; box.setAttribute('aria-hidden', 'true'); bd.prepend(box);
    MOODC.forEach((v, i) => {
      const m = document.createElement('span'); m.className = 'lg-mood';
      m.style.background = `radial-gradient(circle,color-mix(in srgb,var(${v}) 62%,transparent),transparent 66%)`;
      box.appendChild(m);
      const pick = () => { const W0 = box.clientWidth || 320, H0 = box.clientHeight || 220, d = Math.max(W0, H0) * rnd(.7, 1.05);
        return { d, x: rnd(-.35, .85) * W0 - d * .15, y: rnd(-.45, .75) * H0 - d * .15, s: rnd(.8, 1.3), o: rnd(.3, .72) }; };
      let cur = pick(); const size = cur.d; m.style.width = m.style.height = size + 'px';
      const tf = q => `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${q.s.toFixed(3)})`;
      if (RM.matches) { m.style.transform = tf(cur); m.style.opacity = (cur.o * .8).toFixed(2); return; }
      const leg = first => {
        if (!m.isConnected) return; const nx = pick();
        const a = m.animate([{ transform: tf(cur), opacity: first ? 0 : cur.o }, { transform: tf(nx), opacity: nx.o }],
          { duration: first ? rnd(1800, 2600) : rnd(9000, 18000), easing: GTL_EASE.io, fill: 'forwards' });
        a.onfinish = () => { cur = nx; m.style.transform = tf(cur); m.style.opacity = cur.o; a.cancel(); leg(false); };
      };
      setTimeout(() => leg(true), i * 260);
    });
  }
  function chip() {
    const bd = document.querySelector('.big-date'); if (!bd) return;
    mood(bd);
    bd.querySelector(':scope>.lg-wx')?.remove();
  }

  /* ---------- 하늘: 크기·날씨가 바뀔 때만 한 번 칠해 두는 종이 위 수채 그림 (html-in-canvas 'Snowfall' 배경 방식) ----------
     매 프레임 다시 그리지 않으니 배경 때문에 생기는 부하가 없다. 셰이더가 안 되면 2D 그라데이션으로 칠한다 */
  const sky = (() => {
    const cv = document.createElement('canvas'); cv.id = 'lgsky'; cv.setAttribute('aria-hidden', 'true');
    let gl = null, prog = null, U = {}, rzT = 0, dpr = 1, sprog = null, SU = {}, stex = null, twRaf = 0, twLast = 0;
    const dark = () => root.getAttribute('data-theme') === 'dark';
    const H21 = 'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21) + seed); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n';
    // 밤: 듬성듬성한 별 (맑을 때만, 흐리면 구름 틈으로 몇 개). t < 0 이면 가만히, 아니면 별마다 7~18초 주기로
    // 천천히 숨 쉬듯 밝아졌다 잦아든다 — 한 번에 4분의 1쯤만 또렷 (lemo-opuscar 'firefly' 스타일의 숨쉬기)
    const STARS = `float stars(vec2 px, vec2 q, float clr, float t){
        vec2 g = floor(px / 16.), o = vec2(h21(g + 1.7), h21(g + 5.3)) * 12. + 2.; float on = step(clr > .5 ? .955 : .992, h21(g)), r = .35 + .9 * h21(g + 3.) * h21(g + 6.); float d = length(fract(px / 16.) * 16. - o);
        float st = on * (smoothstep(r + .9, r - .4, d) + exp(-d * d / (r * 9.)) * .35) * smoothstep(.25, .7, q.y), b = .45 + .55 * h21(g + 8.);
        if (t >= 0.) { float w = .5 + .5 * sin(t * 6.2832 / (7. + 11. * h21(g + 11.)) + 6.2832 * h21(g + 13.)); b *= .42 + .78 * smoothstep(.35, 1., w); }
        return clamp(st, 0., 1.) * clamp(b, 0., 1.); }
`;
    // 별만 그리는 가벼운 셰이더: 별 없이 한 번 칠해 둔 하늘(tex) 위에 별을 얹는다 — 무거운 하늘은 다시 칠하지 않음
    const STAR_FS = `precision highp float;
      uniform vec2 res; uniform float dpr, seed, clr, dk, t; uniform sampler2D tex;
      ${H21}${STARS}
      void main(){ vec2 px = gl_FragCoord.xy / dpr, q = gl_FragCoord.xy / res; vec3 col = texture2D(tex, q).rgb;
        vec3 sc = vec3(1.,.99,.95); if (dk > .5) sc = mix(sc, vec3(.043,.05,.078), .74);
        gl_FragColor = vec4(mix(col, sc, stars(px, q, clr, t)), 1.); }`;
    const FS = `precision highp float;
      uniform vec2 res, sunC; uniform float dpr, phase, kind, dk, seed, twk, sunR;
      uniform vec3 cTop, cBot, gA, gB, gC, gD, gE;
      ${H21}${STARS}
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.3; a *= .5; } return s; }
      vec3 wash(vec3 base, vec3 ink, float a){ return mix(base, ink, clamp(a, 0., 1.)); }
      float bloom(vec2 P, vec2 c, float r){ float d = length((P - c) * vec2(1., 1.25)); return smoothstep(r, 0., d + (fbm(P * 3.1 + c * 9.) - .5) * r * .5); }
      void main(){
        vec2 px = gl_FragCoord.xy / dpr; vec2 q = gl_FragCoord.xy / res; float asp = res.x / res.y; vec2 P = vec2(q.x * asp, q.y);
        float grain = h21(floor(px * .9)); float fib = fbm(px * vec2(.8, .06)) * .6 + fbm(px * .22) * .4;
        float lift = smoothstep(.0, 1., q.y) + (fbm(P * 1.4 + 2.) - .5) * .18;
        vec3 col = mix(cBot, cTop, clamp(lift, 0., 1.));
        float dawn = step(phase, .5), day = step(.5, phase) * step(phase, 1.5), dusk = step(1.5, phase) * step(phase, 2.5), night = step(2.5, phase);
        float clr = step(kind, .5), cld = step(.5, kind) * step(kind, 1.5), rn = step(1.5, kind) * step(kind, 2.5), sn = step(2.5, kind);
        // 지평선 빛: 아침=분홍·금빛, 저녁=노을(날씨가 궂을수록 약하고 낮게), 밤 흐림·비·눈=도시 불빛이 구름에 비친 호박색
        vec3 hzc = dawn * vec3(1.,.72,.62) + dusk * vec3(1.,.6,.4) + night * vec3(.95,.62,.36) + day * vec3(1.,.95,.85);
        float hza = dawn * (clr * .55 + cld * .38 + rn * .22 + sn * .4) + dusk * (clr * .75 + cld * .28 + rn * .24 + sn * .4) + night * (cld * .16 + rn * .22 + sn * .12) + day * (clr * .12 + sn * .18);
        float hzh = .32 + dusk * clr * .12 - rn * .08;
        col = mix(col, hzc, smoothstep(hzh, .0, q.y + (fbm(P * 2.3 + 4.) - .5) * .08) * hza);
        if (dusk > .5) col = mix(col, cld > .5 ? vec3(.9,.55,.62) : vec3(.86,.48,.6), smoothstep(.75, .35, q.y) * smoothstep(.0, .35, q.y) * (clr * .55 + cld * .18 + rn * .14 + sn * .26));
        // 물이 고였던 자리처럼 번진 세 색 (정해진 자리, 움직이지 않음, 은은하게)
        col = wash(col, gA, bloom(P, vec2(asp * .14, .86), .58) * .34);
        col = wash(col, gB, bloom(P, vec2(asp * .86, .74), .52) * .28);
        col = wash(col, gC, bloom(P, vec2(asp * .5, .08), .62) * .3);
        // 해: 아침=왼쪽 낮게 떠오름, 낮=오른쪽 위, 저녁=오른쪽 낮게 짐. 맑으면 납작한 원, 흐리면 구름 뒤 번진 빛만
        if (night < .5 && rn < .5) {
          vec2 sc = sunR > 0. ? sunC : dusk > .5 ? vec2(asp * .76, .16) : vec2(asp * .82, .84); float sr = sunR > 0. ? sunR : dusk > .5 ? .085 : .06; // 달력 첫 줄 빈칸 자리 (없으면 기본 자리)
          vec3 sun = dawn > .5 ? vec3(1.,.74,.56) : dusk > .5 ? vec3(.95,.5,.34) : vec3(1.,.86,.58);
          float sd = length(P - sc) - sr;
          if (clr > .5) { float disc = smoothstep(.003, -.003, sd + (noise(px * .35) - .5) * .004) * (.8 + .2 * grain); col = mix(col, sun, disc * (day > .5 ? .55 : .78)); col = mix(col, sun, exp(-max(sd, 0.) * (dawn > .5 ? 5. : 9.)) * (dawn > .5 ? .3 : .18)); }
          else col = mix(col, sun, exp(-max(sd, 0.) * 3.5) * (cld * .26 + sn * .2));
        }
        // 달: 맑은 밤엔 초승달, 흐리거나 눈 오는 밤엔 구름 뒤 달무리
        if (night > .5 && rn < .5) {
          vec2 mc = sunR > 0. ? sunC : vec2(asp * .8, .8); float mr = sunR > 0. ? sunR * .8 : .045; float md = length(P - mc) - mr;
          if (clr > .5) { float disc = smoothstep(.003, -.003, md) * smoothstep(-.004, .004, length(P - mc - vec2(mr * .49, mr * .31)) - mr * .93); col = mix(col, vec3(1.,.97,.86), disc * .85); col = mix(col, vec3(.85,.88,1.), exp(-max(md, 0.) * 7.) * .16); }
          else col = mix(col, vec3(.82,.86,.98), exp(-max(md, 0.) * 4.) * (cld * .24 + sn * .3));
        }
        // 구름: 붓으로 눌러 칠한 띠. 시간대마다 윗면·아랫면 색이 다르고(아침 분홍, 저녁 주황, 밤 은빛), 비는 무겁고 낮게, 눈은 얇고 높게
        if (clr < .5) {
          vec3 cTopc = dawn * vec3(.99,.93,.92) + day * vec3(.98,.99,1.) + dusk * vec3(.86,.74,.86) + night * vec3(.42,.47,.6);
          vec3 cLit  = dawn * vec3(.98,.72,.7)  + day * vec3(.78,.82,.88) + dusk * vec3(1.,.62,.42) + night * vec3(.2,.23,.33);
          if (rn > .5) { cTopc = mix(cTopc, vec3(.42,.47,.56), .55 + night * .3); cLit = mix(cLit, vec3(.3,.34,.42), .6 + night * .2); }
          if (sn > .5) { cTopc = mix(cTopc, vec3(.96,.97,1.), .5 - night * .3); cLit = mix(cLit, vec3(.86,.88,.96), .4 - night * .3); }
          float nb = rn > .5 ? 4. : sn > .5 ? 2. : 4., k = rn > .5 ? .62 : sn > .5 ? .38 : .66; // 흐림은 구름이 하늘을 넓게 덮어 맑음과 확실히 다르게
          for (int i = 0; i < 4; i++) { float fi = float(i); if (fi >= nb) break; float y0 = (rn > .5 ? .94 : .88) - fi * (rn > .5 ? .16 : .2);
            float f = fbm(vec2(P.x * (1.3 + fi * .4) + fi * 5., q.y * 5. + fi)), band = smoothstep(.0, .5, f - abs(q.y - y0) * (sn > .5 ? 4. : 3.2));
            float under = smoothstep(y0 + .02, y0 - .09, q.y); col = wash(col, mix(cTopc, cLit, under), band * k); }
        }
        // 비: 위쪽을 살짝 어둡게, 눈: 아래쪽이 하얗게 밝은 눈빛 + 고운 점
        if (rn > .5) col *= 1. - .06 * smoothstep(.5, 1., q.y); // 하늘에 그어 둔 흰 빗줄기 결은 뺌 (사용자: 하얀 줄 없었으면)
        if (sn > .5) { col = mix(col, vec3(.97,.98,1.), smoothstep(.3, .0, q.y) * (night > .5 ? .14 : .3)); }
        // 밤: 듬성듬성한 별 (맑을 때만, 흐리면 구름 틈으로 몇 개)
        // 별이 숨 쉴 때(twk)는 여기선 빼고, 아래 STAR_FS 가 이 그림 위에 별만 따로 얹는다
        if (twk < .5 && night > .5 && (clr > .5 || cld > .5)) col = mix(col, vec3(1.,.99,.95), stars(px, q, clr, -1.)); // 둥글고 부드러운 별, 빛번짐 살짝
        col *= .965 + .07 * grain; col -= (fib - .5) * .03;
        vec2 e = abs(q - .5) * 2.; col *= 1. - .07 * pow(max(e.x, e.y), 6.);
        if (dk > .5) col = mix(col, vec3(.043,.05,.078), .74) + (grain - .5) * .012;
        gl_FragColor = vec4(col, 1.);
      }`;
    const v3 = h => hex(h).map(v => v / 255);
    function init() {
      if (gl !== null) return !!gl;
      try {
        gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }) || false; if (!gl) return false;
        const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        ['res', 'dpr', 'phase', 'kind', 'dk', 'seed', 'twk', 'sunC', 'sunR', 'cTop', 'cBot', 'gA', 'gB', 'gC', 'gD', 'gE'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
        try { // 별 숨쉬기용 (안 되면 별은 예전처럼 가만히)
          sprog = gl.createProgram(); gl.bindAttribLocation(sprog, loc, 'p'); gl.attachShader(sprog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }')); gl.attachShader(sprog, sh(gl.FRAGMENT_SHADER, STAR_FS)); gl.linkProgram(sprog);
          if (!gl.getProgramParameter(sprog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(sprog));
          ['res', 'dpr', 'seed', 'clr', 'dk', 't', 'tex'].forEach(n => SU[n] = gl.getUniformLocation(sprog, n));
          stex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, stex);
          [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
          gl.useProgram(prog);
        } catch (err) { console.warn('별 숨쉬기 끔:', err); sprog = null; gl.useProgram(prog); }
        return true;
      } catch (err) { console.warn('하늘 셰이더 끔:', err); gl = false; return false; }
    }
    function paint2d() { // 셰이더가 없을 때
      const x = cv.getContext('2d'); if (!x) return; const w = cv.width, h = cv.height, D = dark();
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, D ? mix(P[0], '#0b0d14', .74) : P[0]); g.addColorStop(1, D ? mix(P[1], '#0b0d14', .78) : P[1]); x.fillStyle = g; x.fillRect(0, 0, w, h);
      [[.14, .14, 2], [.86, .26, 3], [.5, .92, 4]].forEach(([u, v, i]) => { const r = Math.max(w, h) * .45, cx = u * w, cy = v * h, gg = x.createRadialGradient(cx, cy, 0, cx, cy, r); gg.addColorStop(0, P[i] + (D ? '28' : '5c')); gg.addColorStop(1, P[i] + '00'); x.fillStyle = gg; x.fillRect(0, 0, w, h); });
    }
    function paint() {
      if (!cv.isConnected) return;
      dpr = Math.min(COARSE ? 1 : 1.5, devicePixelRatio || 1);
      const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      if (!init()) return paint2d();
      const ph = { dawn: 0, day: 1, dusk: 2, night: 3 }[W.phase], kd = { clear: 0, cloudy: 1, rain: 2, snow: 3 }[W.kind];
      const tw = twinkles();
      gl.useProgram(prog);
      gl.viewport(0, 0, w, h); gl.uniform2f(U.res, w, h); gl.uniform1f(U.dpr, dpr); gl.uniform1f(U.phase, ph); gl.uniform1f(U.kind, kd); gl.uniform1f(U.dk, dark() ? 1 : 0); gl.uniform1f(U.seed, .37); { const sp = sunSpot(); gl.uniform2f(U.sunC, sp ? sp[0] : 0, sp ? sp[1] : 0); gl.uniform1f(U.sunR, sp ? sp[2] : 0); } gl.uniform1f(U.twk, tw ? 1 : 0);
      gl.uniform3fv(U.cTop, v3(P[0])); gl.uniform3fv(U.cBot, v3(P[1])); ['gA', 'gB', 'gC', 'gD', 'gE'].forEach((n, i) => gl.uniform3fv(U[n], v3(P[2 + i])));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!tw) return twStop();
      // 별 없는 하늘을 텍스처로 떠 두고, 별만 1초에 12번 얹는다 (밤·맑음/흐림·보이는 탭·움직임 허용일 때만)
      gl.bindTexture(gl.TEXTURE_2D, stex); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0);
      gl.useProgram(sprog); gl.uniform2f(SU.res, w, h); gl.uniform1f(SU.dpr, dpr); gl.uniform1f(SU.seed, .37); gl.uniform1f(SU.clr, W.kind === 'clear' ? 1 : 0); gl.uniform1f(SU.dk, dark() ? 1 : 0); gl.uniform1i(SU.tex, 0);
      starFrame(performance.now()); if (!twRaf) twRaf = requestAnimationFrame(twTick);
    }
    function twinkles() { return !!(sprog && stex && W.phase === 'night' && (W.kind === 'clear' || W.kind === 'cloudy') && !RM.matches && !document.hidden); }
    function starFrame(now) { gl.useProgram(sprog); gl.uniform1f(SU.t, now / 1000 % 3600); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    function twTick(now) {
      twRaf = 0; if (!cv.isConnected || !twinkles()) return;
      if (now - twLast > 83) { twLast = now; starFrame(now); }
      twRaf = requestAnimationFrame(twTick);
    }
    function twStop() { if (twRaf) cancelAnimationFrame(twRaf); twRaf = 0; }
    RM.addEventListener?.('change', () => ON && cv.isConnected && paint());
    document.addEventListener('visibilitychange', () => { if (ON && cv.isConnected && !document.hidden && W.phase === 'night') paint(); });
    // 시간대·날씨가 바뀌면 예전 하늘 사진을 위에 잠깐 덮어 두고 2초 동안 서서히 걷어 낸다 (갑자기 바뀌지 않게)
    let lastKey = '';
    function reset() {
      const k = W.phase + '|' + W.kind, changed = lastKey && k !== lastKey; lastKey = k;
      if (!changed || RM.matches || !cv.isConnected || cv.width < 2) return paint();
      const snap = document.createElement('canvas'); snap.width = cv.width; snap.height = cv.height; snap.setAttribute('aria-hidden', 'true');
      snap.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:1;pointer-events:none';
      try { snap.getContext('2d').drawImage(cv, 0, 0); } catch (_) { return paint(); }
      cv.after(snap); paint();
      // motion.js 가 있으면 수채 물결 앞면으로 번지며 걷히고, 없으면 2초 페이드
      if (window._skyBleed && window._skyBleed(snap, () => snap.remove())) { setTimeout(() => snap.remove(), 3200); return; }
      const a = snap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 2000, easing: 'ease-in-out', fill: 'forwards' });
      a.onfinish = a.oncancel = () => snap.remove(); setTimeout(() => snap.remove(), 2600);
    }
    // 해·달 자리: 달력 첫 줄(없으면 마지막 줄)의 빈칸 묶음 한가운데 (사용자: 날짜 옆 위 빈 공간으로). 마땅한 빈칸이 없으면 기본 자리
    function sunSpot() {
      const cal = document.querySelector('.cal:not(.cal-ghost)'); if (!cal) return null; const cs = [...cal.querySelectorAll('.cell')]; if (!cs.length) return null;
      const run = list => { const rs = []; for (const c of list) { if (!c.classList.contains('empty')) break; const r = c.getBoundingClientRect(); if (r.width) rs.push(r); } return rs; };
      let rs = run(cs); if (rs.length < 1) rs = run(cs.slice().reverse()); if (!rs.length) return null;
      const L = Math.min(...rs.map(r => r.left)), Rr = Math.max(...rs.map(r => r.right)), T = Math.min(...rs.map(r => r.top)), B = Math.max(...rs.map(r => r.bottom)), w = Rr - L, h = B - T;
      if (w < 56 || h < 40 || B < 0 || T > innerHeight) return null; const rad = Math.min(h * .3, w * .28, 46);
      return [((L + Rr) / 2) / innerHeight, 1 - ((T + B) / 2) / innerHeight, rad / innerHeight];
    }
    let spotKey = '';
    function move() { // 달이 바뀌어 빈칸 자리가 달라지면 해를 0.7초 동안 새 자리로 옮겨 그린다
      const sp = sunSpot(), k = sp ? sp.map(v => v.toFixed(3)).join() : '-'; if (k === spotKey) return; const first = !spotKey; spotKey = k;
      if (first || RM.matches || !cv.isConnected || cv.width < 2 || W.phase === 'night' && W.kind === 'rain') return paint();
      const snap = document.createElement('canvas'); snap.width = cv.width; snap.height = cv.height; snap.setAttribute('aria-hidden', 'true');
      snap.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:1;pointer-events:none';
      try { snap.getContext('2d').drawImage(cv, 0, 0); } catch (_) { return paint(); }
      cv.after(snap); paint(); const a = snap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out', fill: 'forwards' });
      a.onfinish = a.oncancel = () => snap.remove(); setTimeout(() => snap.remove(), 1200);
    }
    let scT = 0; addEventListener('scroll', () => { if (!ON || !cv.isConnected) return; clearTimeout(scT); scT = setTimeout(move, 180); }, { passive: true, capture: true });
    function start() { if (!cv.isConnected) document.body.prepend(cv); lastKey = W.phase + '|' + W.kind; paint(); }
    function stop() { twStop(); cv.remove(); }
    addEventListener('resize', () => { if (!ON) return; clearTimeout(rzT); rzT = setTimeout(paint, 160); });
    new MutationObserver(() => ON && paint()).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return { start, stop, reset, move };
  })();
  setInterval(() => { if (ON && !PREVIEW) applyWx(); }, 5 * 60 * 1000);
  // 탭이 숨어 있으면 받지 않는다 (밤새 열어 둔 탭이 Render 를 깨우지 않게) — 돌아오면 visibilitychange 가 바로 받는다
  setInterval(() => { if (ON && !document.hidden) fetchLive(); }, 15 * 60 * 1000);

  /* ---------- html-in-canvas: 실제 화면 조각을 픽셀로 읽기 ----------
     요소를 복제해 <canvas content="drawable"> 안에 두고 drawElementImage 로 그린 뒤 getImageData 로 읽는다 (Chrome 157+ 기본 지원).
     읽기만 하고 곧바로 지워서 화면에는 아무것도 남지 않는다. 지원하지 않으면 null → 각자 대체 방법을 쓴다 */
  const HIC = !!(window.CanvasRenderingContext2D && 'drawElementImage' in CanvasRenderingContext2D.prototype);
  function styledClone(el) {
    const c = el.cloneNode(true);
    const walk = (a, b) => { if (!a || !b || a.nodeType !== 1) return; const cs = getComputedStyle(a); let t = ''; for (let i = 0; i < cs.length; i++) { const k = cs[i]; t += k + ':' + cs.getPropertyValue(k) + ';'; } b.style.cssText = t + 'animation:none;transition:none;'; b.removeAttribute('id'); b.removeAttribute('onclick'); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); };
    walk(el, c); return c;
  }
  function snapMany(els) {
    return new Promise(done => {
      if (!HIC || !els.length) return done(null);
      let fin = false; const finish = v => { if (fin) return; fin = true; cv.remove(); done(v); };
      const dd = Math.min(2, devicePixelRatio || 1), rs = els.map(e => e.getBoundingClientRect());
      const MW = Math.ceil(Math.max(...rs.map(r => r.width))) + 4, MH = Math.ceil(Math.max(...rs.map(r => r.height))) + 4;
      const cv = document.createElement('canvas'); cv.setAttribute('layoutsubtree', ''); cv.setAttribute('content', 'drawable'); cv.setAttribute('aria-hidden', 'true');
      cv.width = Math.round(MW * dd); cv.height = Math.round(MH * dd); cv.style.cssText = `position:fixed;left:0;top:0;width:${MW}px;height:${MH}px;pointer-events:none;z-index:-5`;
      const x = cv.getContext('2d', { willReadFrequently: true });
      const kids = els.map((e, i) => { const c = styledClone(e); c.setAttribute('drawable', ''); c.style.position = 'static'; c.style.margin = '0'; c.style.transform = 'none'; c.style.opacity = '1'; c.style.visibility = 'visible'; c.style.width = rs[i].width + 'px'; c.style.height = rs[i].height + 'px'; c.style.boxSizing = 'border-box'; cv.appendChild(c); return c; });
      document.body.appendChild(cv);
      cv.addEventListener('paint', () => {
        try {
          const out = kids.map((k, i) => { x.clearRect(0, 0, cv.width, cv.height); const w = Math.max(1, Math.round(rs[i].width * dd)), h = Math.max(1, Math.round(rs[i].height * dd)); x.drawElementImage(k, 0, 0, w, h); return { w, h, d: dd, data: x.getImageData(0, 0, w, h).data }; });
          x.clearRect(0, 0, cv.width, cv.height); finish(out);
        } catch (err) { console.warn('html-in-canvas 읽기 실패, 대체 방법 사용:', err); finish(null); }
      }, { once: true });
      if (cv.requestPaint) cv.requestPaint(); setTimeout(() => finish(null), 500);
    });
  }

  /* ---------- 눈: 날짜 숫자·제목 글자와 유리판 윗면에 실제로 쌓인다 (html-in-canvas 'Snowfall' 데모 방식) ----------
     글자 모양은 화면 픽셀을 읽어서(지원 브라우저) 또는 같은 글꼴로 다시 써서(대체) 3px 칸 지도로 만든다.
     눈은 모래처럼 흘러내려 자리를 잡고, 천천히 녹는다. 포인터로 쓸면 털려 떨어진다 */
  const snowfall = (() => {
    const CELL = 3, UPT = 5, UPP = 4;
    const TXT = []; const BOX = '.cal:not(.cal-ghost) .cell:not(.empty)'; // 사용자 요청: 글자 말고 달력 날짜 칸 윗면에 쌓인다
    const cv = document.createElement('canvas'); cv.id = 'lgsnow'; cv.setAttribute('aria-hidden', 'true');
    let on = false, raf = 0, tm = 0, last = 0, Wd = 0, Hd = 0, dd = 1, flakes = [], puffs = [], zones = [], byKey = new Map(), zoneT = 0, building = false, moved = true, src = HIC ? 'pixels' : 'font';
    function textMask(el, r, cw, ch) { // 대체: 같은 글꼴로 글자를 다시 써서 모양을 얻는다
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(r.width)); c.height = Math.max(1, Math.ceil(r.height)); const x = c.getContext('2d', { willReadFrequently: true });
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent.trim()) continue; const cs = getComputedStyle(el); x.font = cs.font; try { x.letterSpacing = cs.letterSpacing; } catch (_) { }
        const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect(); const m = x.measureText('가Hg');
        const asc = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * .8, des = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * .2;
        x.fillStyle = '#000'; x.fillText(n.textContent.trim(), b.left - r.left, b.top - r.top + (b.height - asc - des) / 2 + asc);
      }
      return { w: c.width, h: c.height, d: 1, data: x.getImageData(0, 0, c.width, c.height).data };
    }
    function maskFrom(img, cw, chT, up) {
      const solid = new Uint8Array(cw * (chT + up)); if (!img) return solid;
      const st = CELL * img.d;
      for (let gy = 0; gy < chT; gy++) for (let gx = 0; gx < cw; gx++) {
        let hit = 0; for (const [ox, oy] of [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]]) { const px = Math.min(img.w - 1, (gx + ox) * st | 0), py = Math.min(img.h - 1, (gy + oy) * st | 0); if (img.data[(py * img.w + px) * 4 + 3] > 120) hit++; }
        if (hit >= 2) solid[(gy + up) * cw + gx] = 1;
      }
      return solid;
    }
    async function rebuild() {
      if (building) return; building = true;
      const want = [];
      document.querySelectorAll(BOX).forEach((el, i) => { const b = el.getBoundingClientRect(), ow = el.offsetWidth, oh = el.offsetHeight, r = { left: b.left, top: b.top, right: b.left + ow, bottom: b.top + oh, width: ow, height: oh }; // 크기는 변형(등장 애니메이션 scale) 영향 없는 레이아웃 값 — 안 그러면 애니메이션 중 다시 만들어져 쌓인 눈이 사라짐
        if (ow > 4 && b.bottom > 0 && b.top < Hd) want.push({ el, r, panel: true, i, key: 'c' + i + '|' + (el.dataset.day || el.textContent.slice(0, 4)) + '|' + ow + 'x' + oh }); });
      TXT.forEach((sel, si) => document.querySelectorAll(sel).forEach((el, i) => { const r = el.getBoundingClientRect(); if (r.width > 4 && r.bottom > 0 && r.top < Hd && getComputedStyle(el).visibility !== 'hidden') want.push({ el, r, panel: false, key: si + '|' + i + '|' + el.textContent.trim() + '|' + Math.round(r.width) + 'x' + Math.round(r.height) }); }));
      const fresh = want.filter(w => !(byKey.get(w.key)));
      const txt = fresh.filter(w => !w.panel);
      let imgs = null; if (txt.length) { imgs = await snapMany(txt.map(w => w.el)); if (!imgs && HIC) src = 'font'; }
      const nz = [], nk = new Map();
      { const fp = want.filter(w => w.panel && !byKey.get(w.key)); if (fp.length >= 7) { // 한 달 칸을 새로 깔 때: 첫 줄 중 하루는 요일 줄까지, 나머지 중 무작위 4일은 위 칸까지 덮게
        const t0 = Math.min(...fp.map(w => w.r.top)), first = fp.filter(w => Math.abs(w.r.top - t0) < 6), rest = fp.filter(w => !first.includes(w));
        if (first.length) first[Math.random() * first.length | 0].tall = 2; for (let k = 0; k < 4 && rest.length; k++) rest.splice(Math.random() * rest.length | 0, 1)[0].tall = 1; } }
      for (const w of want) {
        const old = byKey.get(w.key);
        if (old) { old.el = w.el; nz.push(old); nk.set(w.key, old); continue; }
        const cw = Math.ceil(w.r.width / CELL); let z;
        if (w.panel) { z = mkPile(w); nz.push(z); nk.set(w.key, z); continue; }
        else {
          const chT = Math.ceil(w.r.height / CELL), j = txt.indexOf(w); const img = imgs && imgs[j] ? imgs[j] : textMask(w.el, w.r, cw, chT);
          z = { el: w.el, panel: false, up: UPT, cw, ch: chT + UPT, solid: maskFrom(img, cw, chT, UPT) };
        }
        z.S = new Uint8Array(z.cw * z.ch); nz.push(z); nk.set(w.key, z);
      }
      zones = nz; byKey = nk; place(); building = false; dust(); if (arrive && performance.now() - arrive.t > 2400) arrive = null;
    }
    function place() { for (const z of zones) { const r = z.el.getBoundingClientRect(); z.x0 = r.left; z.y0 = z.panel ? r.top + 1.2 : r.top - z.up * CELL; z.vis = r.width > 0; } moved = false; }
    /* ---- 칸 위 눈 더미: 2px 기둥 높이로 매끈하게. 경사가 급해지면 옆으로 흘러내리고, 칸 끝에선 처마처럼 넘쳐 늘어지다 덩이째 떨어진다 ---- */
    const PST = 2, REP = 1.35, HMAX = 38;
    let arrive = null, ghosts = []; // 달 넘김 직후: 새 칸 눈이 칸 등장 순서대로 소복이 내려앉는다
    function shape(h, n, st, rad, tall) {
      // 칸마다 생김새를 크게 다르게: 얇게 덮인 칸 · 소복한 칸 · 바람에 한쪽으로 몰린 칸 · 봉우리 한두 개 솟은 칸
      const R = Math.random, base = 2 + R() * 12 * (R() < .5 ? 1 : R()), tilt = (R() - .5) * (R() < .35 ? 9 : 3), p1 = R() * 7, p2 = R() * 7, f1 = 1 + R() * 3.5, f2 = 4 + R() * 7, a1 = R() * 3.2, a2 = R() * 1.6;
      const humps = []; for (let k = R() < .55 ? 1 + (R() * 2.4 | 0) : 0; k > 0; k--) humps.push([.15 + R() * .7, .05 + R() * .16, 4 + R() * 12]);
      for (let i = 0; i < n; i++) { const t = i / (n - 1), ed = Math.min(1, Math.min(i, n - 1 - i) * st / Math.max(4, rad)); let v = base + tilt * (t - .5) + Math.sin(t * f1 + p1) * a1 + Math.sin(t * f2 + p2) * a2;
        for (const [c, w, hh] of humps) v += hh * Math.exp(-((t - c) * (t - c)) / (2 * w * w)); h[i] = (.3 + .7 * ed * ed * (3 - 2 * ed)) * Math.max(0, v); }
      // 높이 정하기: 보통 칸은 제 칸 위에만(위 칸을 넘지 않게), 고른 몇 칸만 위 칸(첫 줄은 요일 줄)까지 덮을 만큼 소복이
      if (tall) { const c = .25 + R() * .5, w = .1 + R() * .12; for (let i = 0; i < n; i++) { const t = i / (n - 1); h[i] += 14 * Math.exp(-((t - c) * (t - c)) / (2 * w * w)); } }
      let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, h[i]); const top = tall === 2 ? 30 + R() * 6 : tall === 1 ? 18 + R() * 6 : 2.5 + R() * 5.5;
      if (m > 0) for (let i = 0; i < n; i++) h[i] *= top / m;
      return top;
    }
    function mkPile(w) {
      const rad = Math.min(parseFloat(getComputedStyle(w.el).borderTopLeftRadius) || 0, w.r.height / 2, w.r.width / 2), n = Math.max(3, Math.ceil(w.r.width / PST) + 1), st = w.r.width / (n - 1);
      const h = new Float32Array(n), dr = new Float32Array(n);
      for (let i = 0; i < n; i++) { const d = Math.min(i * st, w.r.width - i * st); dr[i] = d < rad ? rad - Math.sqrt(Math.max(0, rad * rad - (rad - d) * (rad - d))) : 0; }
      const cap = shape(h, n, st, rad, w.tall || 0) + (w.tall ? 2 : 1);
      for (let k = 0; k < 6; k++) relax({ h, dr, n }, 1);
      const z = { el: w.el, panel: true, n, st, h, dr, rad, cap, tall: w.tall || 0, w: w.r.width, ovL: 0, ovR: 0, bL: 5 + Math.random() * 8, bR: 5 + Math.random() * 8, cat: .6 + Math.random() * .9, tgt: null, rf: 0, g: 1, gd: 0 };
      if (arrive) { const now = performance.now(), cx = (arrive.dir > 0 ? w.r.left : innerWidth - w.r.right) / Math.max(40, w.r.width), ry = w.r.top / Math.max(40, w.r.height); z.g = 0; z.gd = Math.max(now + 380, arrive.t + 600 + Math.random() * 60); /* 모든 칸에 한꺼번에 */ // 지난달 복제본이 다 빠지고 새 달 칸이 자리 잡은 뒤에 내려앉는다 // 새 달 칸: 칸 등장 물결을 따라 눈 한 줌이 떨어져 내려앉고 더미가 부풀어 오른다
        const n0 = 6 + (w.r.width / 14 | 0); for (let k = 0; k < n0; k++) { const fr = .12 + .76 * Math.random(), fx = w.r.left + w.r.width * fr; puffs.push({ fall: 1, z, fr, dx: 0, x: fx, y: w.r.top - 40 - Math.random() * 60, vx: (Math.random() - .5) * 14, vy: 40 + Math.random() * 40, r: .9 + Math.random() * 1.4, t: -Math.max(0, (z.gd - 380 + Math.random() * 160 - now) / 1000), ty: w.r.top - 1, life: 1 }); } }
      return z;
    }
    function relax(z, k) { // 표면(칸 모서리 곡선 + 눈 높이) 기준으로 안식각보다 급하면 낮은 쪽으로 흘려보낸다
      const { h, dr, n } = z;
      for (let i = 0; i < n - 1; i++) { const d = (h[i] - dr[i]) - (h[i + 1] - dr[i + 1]); if (d > REP && h[i] > 0) { const m = Math.min(h[i], (d - REP) * .3 * k); h[i] -= m; h[i + 1] += m; } else if (d < -REP && h[i + 1] > 0) { const m = Math.min(h[i + 1], (-d - REP) * .3 * k); h[i + 1] -= m; h[i] += m; } }
      for (let i = n - 1; i > 0; i--) { const d = (h[i] - dr[i]) - (h[i - 1] - dr[i - 1]); if (d > REP && h[i] > 0) { const m = Math.min(h[i], (d - REP) * .3 * k); h[i] -= m; h[i - 1] += m; } }
    }
    function chunk(z, side) { // 처마가 무거워지면 덩이째 떨어진다
      const ov = side < 0 ? z.ovL : z.ovR, x = side < 0 ? z.x0 - 1 : z.x0 + z.w + 1, y = z.y0 + z.rad * .6;
      const k = 1 + (Math.random() < .4 ? 1 : 0); for (let j = 0; j < k; j++) puffs.push({ x: x + side * Math.random() * 2, y: y + (Math.random() - .5) * 3, vx: side * (10 + Math.random() * 20), vy: 5 + Math.random() * 25, life: 1, lump: .9 + Math.random() * 1.2 });
      if (side < 0) { z.ovL = 0; z.bL = 5 + Math.random() * 8; } else { z.ovR = 0; z.bR = 5 + Math.random() * 8; }
    }
    function pileStep(z, dt, now) {
      if (z.g < 1) { if (now >= z.gd) z.g = Math.min(1, z.g + dt * 2.4); return; }
      const { h, n } = z;
      if (z.tgt) { if (now - z.rf > 9000) z.tgt = null; else if (now - z.rf > 700) for (let i = 0; i < n; i++) if (z.bm[i] && h[i] < z.tgt[i]) h[i] = Math.min(z.tgt[i], h[i] + dt * (1.2 + z.tgt[i] * .35)); } // 털어낸 자리는 몇 초 만에 새 모양으로 다시 소복해진다
      relax(z, 1); for (let i = 1; i < n - 1; i++) h[i] += (h[i - 1] + h[i + 1] - 2 * h[i]) * .06; // 봉우리 끝을 둥글게
      for (let i = 0; i < n; i++) { if (h[i] > z.cap) { const e = h[i] - z.cap; h[i] = z.cap; if (i > 0) h[i - 1] += e / 2; if (i < n - 1) h[i + 1] += e / 2; } h[i] = Math.max(0, h[i] - dt * (.003 + h[i] * .0007)); }
      const sp = (i, side) => { const e = h[i] - 1.1; if (e > 0) { const m = e * Math.min(1, dt * .7); h[i] -= m; if (side < 0) z.ovL += m; else z.ovR += m; } };
      sp(0, -1); sp(n - 1, 1);
      z.ovL = Math.max(0, z.ovL - dt * (.04 + z.ovL * .01)); z.ovR = Math.max(0, z.ovR - dt * (.04 + z.ovR * .01));
      if (z.ovL > z.bL) chunk(z, -1); if (z.ovR > z.bR) chunk(z, 1);
    }
    function pileAdd(z, x, y, amt) { // 떨어진 눈이 표면에 닿으면 그 자리에 소복이 얹힌다
      if (z.g < 1 || x < z.x0 || x >= z.x0 + z.w) return false; amt *= z.cat || 1; const c = Math.round((x - z.x0) / z.st), top = z.y0 + z.dr[c] - z.h[c];
      if (y < top - 1.5 || y > z.y0 + z.dr[c] + 6) return false;
      const K = [.12, .22, .32, .22, .12]; for (let j = -2; j <= 2; j++) { const k = c + j; if (k >= 0 && k < z.n) z.h[k] += amt * K[j + 2]; } return true;
    }
    function pilePath(z, oy) {
      const { h, dr, n, st, x0, y0, rad } = z, g = z.g < 1 ? 1 - Math.pow(1 - z.g, 3) : 1, P = new Path2D(), tx = z.tx || (z.tx = Float32Array.from({ length: n }, () => (Math.random() - .5) * .9)), tp = z.tp || (z.tp = Float32Array.from({ length: n }, (_, i) => { const d = (Math.min(i, n - 1 - i) * st - rad * .5) / Math.max(3, rad * .8); const e = Math.max(0, Math.min(1, d)); return e * e * (3 - 2 * e); })), Y = i => y0 + oy + dr[i] - Math.max(0, h[i] + (h[i] > 1 ? tx[i] : 0)) * g * tp[i]; // 모서리 곡선을 따라 눈이 0으로 잦아든다
      let a = 0, b = n - 1; while (a < b && tp[a + 1] <= 0) a++; while (b > a && tp[b - 1] <= 0) b--; // 모서리 곡선 위엔 그리지 않는다 (꼬리처럼 늘어지지 않게)
      const bg = Math.min(1, g * 1.5), B = i => y0 + oy + dr[i] + 2.2 * tp[i] * bg;
      const T = new Path2D(); P.moveTo(x0 + a * st, B(a)); T.moveTo(x0 + a * st, B(a));
      for (let i = a + 1; i < b; i++) { const xm = x0 + (i + .5) * st, ym = (Y(i) + Y(i + 1)) / 2; P.quadraticCurveTo(x0 + i * st, Y(i), xm, ym); T.quadraticCurveTo(x0 + i * st, Y(i), xm, ym); }
      P.lineTo(x0 + b * st, B(b)); T.lineTo(x0 + b * st, B(b)); P.top = T;
      for (let i = b - 1; i > a; i--) P.lineTo(x0 + i * st, B(i));
      P.closePath();
      return P;
    }
    function pileDraw(x, z, D) {
      if (z.g <= 0) return; const ga = Math.min(1, z.g * 2.5); x.globalAlpha = ga; // 새로 내려앉는 눈: 그림자와 눈이 함께 나타난다 (그림자만 먼저 보이지 않게)
      const L = LIT(); x.fillStyle = D ? 'rgba(0,0,0,.42)' : L ? 'rgba(40,60,92,.36)' : 'rgba(40,64,92,.2)'; x.fill(pilePath(z, (L ? 2.2 : 1.8) * Math.min(1, z.g * 1.5)));
      const gr = x.createLinearGradient(0, z.y0 - HMAX, 0, z.y0 + z.rad + 4); gr.addColorStop(0, '#fff'); gr.addColorStop(.55, '#fbfdff'); gr.addColorStop(1, D ? '#d5dde8' : L ? '#d3ddea' : '#e4ebf4');
      const pp = pilePath(z, 0); x.fillStyle = gr; x.fill(pp); if (L) { x.strokeStyle = 'rgba(70,92,128,.32)'; x.lineWidth = .8; x.stroke(pp.top); } x.globalAlpha = 1; // 밝은 하늘: 눈 더미 윤곽을 살짝
    }
    function dust() { // 처음 켜질 때 칸 윗면이 이어진 한 겹으로 덮여 있고, 위로 군데군데 소복하게
      for (const z of zones) { if (z.dusted || z.panel) continue; z.dusted = true; const base = (z.up - 1) * z.cw, top = (z.up - 2) * z.cw;
        let bump = 0; for (let gx = 0; gx < z.cw; gx++) { if (!z.solid[base + z.cw + gx]) continue; z.S[base + gx] = 1; if (Math.random() < .08) bump = 2 + Math.random() * 5 | 0; if (bump > 0) { z.S[top + gx] = 1; bump--; } } }
    }
    function spawn(f, top) {
      f.layer = Math.random() < .3 ? 0 : Math.random() < .86 ? 1 : 2;
      f.x = Math.random() * (Wd + 80) - 40; f.y = top ? -10 - Math.random() * 60 : Math.random() * Hd;
      f.r = [1.1, 1.9, 4][f.layer] * (.6 + Math.random() * .8); f.vy = [16, 38, 58][f.layer] * (.8 + Math.random() * .4); f.ph = Math.random() * 6.28; f.sw = 6 + Math.random() * 14; return f;
    }
    function settle(z) {
      const { cw, ch, S, solid } = z; const free = i => !S[i] && !solid[i];
      for (let y = ch - 1; y >= 0; y--) for (let k = 0; k < cw; k++) {
        const x = (y & 1) ? k : cw - 1 - k, i = y * cw + x; if (!S[i]) continue;
        if (y === ch - 1) { S[i] = 0; if (Math.random() < .4) puffs.push({ x: z.x0 + x * CELL, y: z.y0 + y * CELL, vx: (Math.random() - .5) * 20, vy: 0, life: 1 }); continue; }
        const b = i + cw; if (free(b)) { S[i] = 0; S[b] = 1; continue; }
        const dir = Math.random() < .5 ? -1 : 1;
        if (x + dir >= 0 && x + dir < cw && free(b + dir) && free(i + dir) && Math.random() < .5) { S[i] = 0; S[b + dir] = 1; }
        else if (x - dir >= 0 && x - dir < cw && free(b - dir) && free(i - dir) && Math.random() < .5) { S[i] = 0; S[b - dir] = 1; }
        else if ((x + dir < 0 || x + dir >= cw) && Math.random() < .3) { S[i] = 0; puffs.push({ x: z.x0 + x * CELL, y: z.y0 + y * CELL, vx: dir * 20, vy: 0, life: 1 }); }
      }
    }
    function deposit(f) {
      for (const z of zones) {
        if (z.panel) { if (z.vis && pileAdd(z, f.x, f.y, 1.5 * (f.r / 1.9) * (f.r / 1.9))) return true; continue; }
        if (!z.vis || f.x < z.x0 || f.y < z.y0 || f.x >= z.x0 + z.cw * CELL || f.y >= z.y0 + z.ch * CELL) continue;
        const gx = (f.x - z.x0) / CELL | 0, gy = (f.y - z.y0) / CELL | 0, cw = z.cw; let i = gy * cw + gx;
        const P = .85;
        if (z.solid[i] || z.S[i]) { if (gy > z.up + 1) return false; while (i >= cw && (z.solid[i] || z.S[i])) i -= cw; if (!z.solid[i] && !z.S[i] && Math.random() < P) z.S[i] = 1; return true; }
        if (gy + 1 < z.ch && (z.solid[i + cw] || z.S[i + cw])) { if (Math.random() < P) { z.S[i] = 1; return true; } }
      }
      return false;
    }
    function melt(z, dt) { // 쌓인 만큼 천천히 녹아 줄어든다 (끝없이 쌓이지 않게)
      let n = 0; for (let i = 0; i < z.S.length; i++) n += z.S[i]; let k = n * dt * .003; while (k > 0) { if (Math.random() < k) { const i = Math.random() * z.S.length | 0; if (z.S[i] && (i < z.cw || !z.S[i - z.cw])) z.S[i] = 0; } k -= 1; }
    }
    function frame(now) {
      raf = 0; if (!on || document.hidden) return;
      const dt = Math.min(.05, (now - last) / 1000); last = now; const mv = !RM.matches;
      if (moved || (arrive && now - arrive.t < 1800)) place(); if (now - zoneT > 900) { zoneT = now; rebuild(); }
      const wind = Math.sin(now / 3400) * 12 + Math.sin(now / 1100) * 4;
      const want = COARSE ? 90 : 170; while (flakes.length < want) flakes.push(spawn({}, false));
      for (const f of flakes) {
        if (mv) { f.ph += dt * 1.3; f.x += (Math.sin(f.ph) * f.sw * 2.4 + wind * (.4 + .35 * f.layer)) * dt; f.y += f.vy * dt; }
        if (f.layer === 1 && deposit(f)) spawn(f, true); else if (f.y > Hd + 10 || f.x > Wd + 50 || f.x < -60) spawn(f, true);
      }
      for (const z of zones) { if (!z.vis) continue; if (z.panel) pileStep(z, dt, now); else { settle(z); melt(z, dt); } }
      for (const p of puffs) { if (p.fall) { if (p.t < 0) { p.t += dt; continue; } p.vy += 520 * dt; p.dx += p.vx * dt; p.x = p.z.x0 != null ? p.z.x0 + p.fr * p.z.w + p.dx : p.x; if (p.z.y0 != null) p.ty = p.z.y0 - 2; p.y += p.vy * dt; if (p.y >= p.ty) p.life = 0; continue; } /* 새 달 칸을 따라 떨어진다 */ if (p.lump) { p.vy += 380 * dt; p.life -= dt * 1.6; p.vx *= .97; if (p.vy > 0) for (const z of zones) if (z.panel && z.vis && pileAdd(z, p.x, p.y, p.lump * .9)) { p.life = 0; break; } } else if (p.swoosh) { p.t += dt; p.vx *= 1 - dt * 1.4; p.vy += (Math.sin(p.t * 9 + p.ph) * 60 - p.vy * 1.5) * dt; if (p.t > p.dl) p.life -= dt * 2.6; } else if (p.slide) { p.vx *= .9; p.life -= dt * 3.2; } else { p.vy += 240 * dt; p.vx *= .98; p.life -= dt * 1.1; } if (!(p.swoosh && p.t < 0)) { p.x += p.vx * dt; p.y += p.vy * dt; } }
      puffs = puffs.filter(p => p.life > 0 && p.y < Hd + 10).slice(-1800);
      draw();
      if (mv) { if (ghosts.length || (arrive && now - arrive.t < 1300)) raf = requestAnimationFrame(frame); else { raf = -1; tm = setTimeout(() => { tm = 0; raf = requestAnimationFrame(frame); }, 34); } } // 달 넘김 동안만 매 프레임
    }
    function draw() {
      const x = cv.getContext('2d'); x.setTransform(dd, 0, 0, dd, 0, 0); x.clearRect(0, 0, Wd, Hd);
      const D = root.getAttribute('data-theme') === 'dark';
      const L = LIT(); if (L) { x.fillStyle = 'rgba(52,72,104,.34)'; x.beginPath(); for (const f of flakes) if (f.layer < 2) { x.moveTo(f.x + .7 + f.r * 1.15, f.y + .9); x.arc(f.x + .7, f.y + .9, f.r * 1.15, 0, 7); } x.fill(); } // 밝은 하늘에선 눈송이 밑에 회청색 그림자
      for (const f of flakes) if (f.layer === 0) { x.globalAlpha = D ? .55 : .85; x.fillStyle = '#fff'; x.beginPath(); x.arc(f.x, f.y, f.r, 0, 7); x.fill(); }
      x.globalAlpha = 1;
      const shade = new Path2D(), snow = new Path2D(), r = CELL * .78;
      for (const z of zones) if (z.vis && z.panel) pileDraw(x, z, D);
      if (ghosts.length) { const now = performance.now(), T = 560; ghosts = ghosts.filter(g => now - g.t0 < T && !(g.el && !g.el.isConnected && g.att)); const ops = new Map();
        for (const g of ghosts) { const e = Math.max(0, (now - g.t0) / T), ee = e * e; let ox = -g.dir * 150 * ee, oy = -6 * e, op = 1 - ee, sx = 1;
          if (g.el && g.el.isConnected) { g.att = 1; const r = g.el.getBoundingClientRect(), cal = g.el.closest('.cal-ghost'); if (!ops.has(cal)) ops.set(cal, +getComputedStyle(cal).opacity); ox = r.left - g.x0 - g.dir * 40 * ee; oy = r.top + 1.2 - g.y0 - 5 * e; op = Math.min(op, ops.get(cal) * 1.15);
            if (cal._curl) { sx = Math.min(1.2, r.width / (g.el.offsetWidth || 1)); ox = r.left - g.x0 * sx; oy = r.top + 1.2 - g.y0; op = Math.min(op, g.dir > 0 ? +getComputedStyle(g.el).opacity : 1 - e * 3.2); } } // 해 넘김: 눈도 칸과 함께 좁아지고 사라진다
          x.save(); x.globalAlpha = Math.max(0, op); x.translate(ox, oy); x.scale(sx, 1); x.fillStyle = D ? 'rgba(0,0,0,.42)' : 'rgba(40,64,92,.2)'; x.fill(g.sh); x.fillStyle = '#fbfdff'; x.fill(g.path); x.restore(); } }
      for (const z of zones) { if (!z.vis || z.panel) continue; const { cw, ch, S } = z;
        for (let gy = 0; gy < ch; gy++) for (let gx = 0; gx < cw; gx++) { const i = gy * cw + gx; if (!S[i]) continue; const cx = z.x0 + gx * CELL + CELL / 2, cy = z.y0 + gy * CELL + CELL / 2;
          if (gy + 1 >= ch || !S[i + cw]) { shade.moveTo(cx + r, cy + 1.3); shade.arc(cx, cy + 1.3, r, 0, 7); } snow.moveTo(cx + r, cy); snow.arc(cx, cy, r, 0, 7); } }
      x.fillStyle = D ? 'rgba(0,0,0,.45)' : 'rgba(40,64,92,.22)'; x.fill(shade); x.fillStyle = '#fff'; x.fill(snow);
      x.fillStyle = 'rgba(255,255,255,.95)'; for (const p of puffs) { x.globalAlpha = Math.max(0, Math.min(1, p.life)); if (p.fall) { if (p.t < 0) continue; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill(); } else if (p.lump || p.swoosh) { x.beginPath(); x.arc(p.x, p.y, p.lump || p.r, 0, 7); x.fill(); } else if (p.slide) { x.beginPath(); x.arc(p.x + 1.5, p.y + 1.5, 2.3, 0, 7); x.fill(); } else x.fillRect(p.x, p.y, 2.2, 2.2); }
      x.globalAlpha = 1; x.fillStyle = '#fff';
      for (const f of flakes) if (f.layer === 1) { x.beginPath(); x.arc(f.x, f.y, f.r, 0, 7); x.fill(); }
      const bk = bokeh(); if (L) { x.fillStyle = 'rgba(52,72,104,.16)'; for (const f of flakes) if (f.layer === 2) { x.beginPath(); x.arc(f.x + 1, f.y + 1.2, f.r * 1.5, 0, 7); x.fill(); } } for (const f of flakes) if (f.layer === 2) { const rr = f.r * 1.8; x.drawImage(bk, f.x - rr, f.y - rr, rr * 2, rr * 2); }
    }
    let bkC = null; function bokeh() { if (bkC) return bkC; const c = document.createElement('canvas'); c.width = c.height = 32; const q = c.getContext('2d'), g = q.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,.7)'); g.addColorStop(.55, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = g; q.fillRect(0, 0, 32, 32); return bkC = c; }
    function size() { dd = Math.min(2, devicePixelRatio || 1); Wd = innerWidth; Hd = innerHeight; cv.width = Math.round(Wd * dd); cv.height = Math.round(Hd * dd); moved = true; }
    let bx = -1, by = -1;
    addEventListener('pointermove', e => { // 포인터로 쓸면 눈이 털려 떨어진다 (빛·렌즈 없음)
      if (!on || e.pointerType === 'touch') return; const x = e.clientX, y = e.clientY, dx = bx < 0 ? 0 : x - bx, sp = bx < 0 ? 0 : Math.hypot(dx, y - by); bx = x; by = y; if (sp < 2) return;
      const R = 14; for (const z of zones) { if (z.panel) { if (!z.vis || z.g < 1 || x < z.x0 - R || x > z.x0 + z.w + R || y < z.y0 - HMAX - R || y > z.y0 + R) continue;
          for (let i = 0; i < z.n; i++) { const px = z.x0 + i * z.st, sy = z.y0 + z.dr[i] - z.h[i]; if (Math.abs(px - x) > R || Math.abs(sy - y) > R || z.h[i] < .3) continue; if (!z.tgt) { z.tgt = new Float32Array(z.n); shape(z.tgt, z.n, z.st, z.rad, z.tall); z.bm = new Uint8Array(z.n); } for (let j = Math.max(0, i - 4); j <= Math.min(z.n - 1, i + 4); j++) z.bm[j] = 1; z.rf = performance.now(); if (i < 4) z.ovL = 0; if (i > z.n - 5) z.ovR = 0; const m = z.h[i] * .7; z.h[i] -= m; if (Math.random() < m * .25) puffs.push({ x: px, y: sy, vx: Math.max(-160, Math.min(160, dx * 5)) + (Math.random() - .5) * 50, vy: -30 - Math.random() * 60, life: 1 }); }
          continue; }
        if (!z.vis || x < z.x0 - R || x > z.x0 + z.cw * CELL + R || y < z.y0 - R || y > z.y0 + z.ch * CELL + R) continue;
        for (let gy = 0; gy < z.ch; gy++) for (let gx = 0; gx < z.cw; gx++) { const i = gy * z.cw + gx; if (!z.S[i]) continue; const cx = z.x0 + gx * CELL, cy = z.y0 + gy * CELL; if (Math.hypot(cx - x, cy - y) > R) continue; z.S[i] = 0; if (Math.random() < .4) puffs.push({ x: cx, y: cy, vx: Math.max(-160, Math.min(160, dx * 5)) + (Math.random() - .5) * 50, vy: -30 - Math.random() * 60, life: 1 }); } }
    }, { passive: true });
    addEventListener('resize', () => { if (on) { size(); byKey.clear(); zoneT = 0; } });
    addEventListener('scroll', () => { moved = true; }, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => { if (on && !document.hidden && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } });
    function set(v) {
      v = !!v; if (v === on) return; on = v;
      if (!v) { cancelAnimationFrame(raf); clearTimeout(tm); raf = 0; cv.remove(); zones = []; byKey.clear(); flakes = []; puffs = []; return; }
      document.body.appendChild(cv); size(); zoneT = 0; last = performance.now(); raf = requestAnimationFrame(frame);
    }
    function flush(dir) { // 달이 넘어갈 때: 칸 위 눈이 떠나는 달과 같은 방향으로 미끄러지며 사라지고, 새 달 칸에는 물결이 끝날 즈음 다시 내려앉는다
      if (!on) return; const t0 = performance.now();
      ghosts = []; // 쌓인 눈 더미가 떠나는 달 칸(앱의 .cal-ghost 복제본)에 얹힌 채 함께 스윽 빠지고, 바람에 조금 뒤처지며 흩날려 사라진다
      const gc = document.querySelectorAll('.cal-ghost .cell:not(.empty)'); let k = 0;
      for (const z of zones) { if (!z.panel) continue; const el = gc[k++]; if (!z.vis) continue; const i0 = zones.indexOf(z), col = i0 % 7, row = i0 / 7 | 0, ord = ((dir > 0 ? col : 6 - col) + row) * .012;
        ghosts.push({ z, el, x0: z.x0, y0: z.y0, t0: t0 + ord * 1000, dir, path: pilePath(z, 0), sh: pilePath(z, 1.8) });
        for (let i = 0; i < z.n; i += 2) { const hh = z.h[i] * z.g; if (hh < 1.5 || Math.random() < .25) continue; for (let m = 0; m < 1 + hh / 12; m++) puffs.push({ swoosh: 1, x: z.x0 + i * z.st, y: z.y0 + z.dr[i] - hh * Math.random(), vx: -dir * (120 + Math.random() * 260), vy: -70 + Math.random() * 90, r: .9 + Math.random() * 1.2, t: -Math.random() * .12, ph: Math.random() * 7, dl: .05 + Math.random() * .18, life: 1 }); } }
      if (RM.matches) { puffs = puffs.filter(p => !p.swoosh); ghosts = []; } else { arrive = { t: t0, dir }; if (tm) { clearTimeout(tm); tm = 0; raf = requestAnimationFrame(frame); } }
      for (const z of zones) { if (!z.vis || z.panel) continue; for (let i = 0; i < z.S.length; i++) if (z.S[i]) puffs.push({ x: z.x0 + (i % z.cw) * CELL, y: z.y0 + ((i / z.cw) | 0) * CELL, vx: -dir * (220 + Math.random() * 80), vy: -10 + Math.random() * 20, life: 1, slide: true }); }
      zones = []; byKey.clear(); zoneT = performance.now() - 2000; draw();
    }
    return { set, flush, get source() { return src; } };
  })();
  /* ---------- 화면 위 날씨 (비: 유리에 맺히고 흘러내리는 물방울, 눈: 휘날리다 붙어 녹고 판 위에 쌓임) ---------- */
  const fxw = (() => {
    let WX = 'clear', raf = 0, lastF = 0, tmW = 0;
    const cv = document.createElement('canvas'); cv.id = 'lgdrops'; cv.setAttribute('aria-hidden', 'true');
    let drops=[],mist=[],streaks=[],stuck=[],lastT=performance.now(),wxT=0,wind=0;
    const SPR={};function spr(name,sz,fn){if(SPR[name])return SPR[name];const c=document.createElement('canvas');c.width=c.height=sz;fn(c.getContext('2d'),sz);return SPR[name]=c}
    function dropSprite(){const L=LIT();return spr(L?'dropL':'drop',96,(x,S)=>{const K=L?1.7:1;const cx=S/2,cy=S/2,r=S*.36;
      x.save();x.translate(cx+r*.16,cy+r*.34);x.scale(1,1.05);const sh=x.createRadialGradient(0,0,r*.4,0,0,r*1.05);sh.addColorStop(0,`rgba(20,28,40,${.16*K})`);sh.addColorStop(1,'rgba(20,28,40,0)');x.fillStyle=sh;x.beginPath();x.arc(0,0,r*1.05,0,7);x.fill();x.restore();
      const body=()=>{x.beginPath();x.moveTo(cx,cy-r*1.04);x.bezierCurveTo(cx+r*.62,cy-r*1.04,cx+r,cy-r*.2,cx+r,cy+r*.12);x.bezierCurveTo(cx+r,cy+r*.72,cx+r*.55,cy+r,cx,cy+r);x.bezierCurveTo(cx-r*.55,cy+r,cx-r,cy+r*.72,cx-r,cy+r*.12);x.bezierCurveTo(cx-r,cy-r*.2,cx-r*.62,cy-r*1.04,cx,cy-r*1.04);x.closePath()};
      body();x.save();x.clip();let g=x.createLinearGradient(0,cy-r*1.2,0,cy+r);g.addColorStop(0,'rgba(255,255,255,.22)');g.addColorStop(.45,'rgba(220,232,245,.06)');g.addColorStop(1,'rgba(255,255,255,.18)');x.fillStyle=g;x.fillRect(0,0,S,S);
      g=x.createRadialGradient(cx,cy-r*.1,r*.55,cx,cy,r*1.15);g.addColorStop(0,'rgba(30,40,55,0)');g.addColorStop(.8,`rgba(30,40,55,${.18*K})`);g.addColorStop(1,`rgba(30,40,55,${Math.min(.8,.42*K)})`);x.fillStyle=g;x.fillRect(0,0,S,S);
      g=x.createLinearGradient(0,cy,0,cy+r);g.addColorStop(0,'rgba(20,28,40,0)');g.addColorStop(1,`rgba(20,28,40,${.3*K})`);x.fillStyle=g;x.fillRect(0,cy,S,S);
      g=x.createRadialGradient(cx+r*.05,cy+r*.6,0,cx+r*.05,cy+r*.6,r*.5);g.addColorStop(0,'rgba(255,255,255,.75)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.save();x.translate(0,cy+r*.6);x.scale(1,.55);x.translate(0,-(cy+r*.6));x.fillRect(0,0,S,S);x.restore();x.restore();
      x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=S*.012;body();x.stroke();
      x.fillStyle='rgba(255,255,255,.95)';x.beginPath();x.ellipse(cx-r*.38,cy-r*.5,r*.2,r*.12,-.7,0,7);x.fill();x.fillStyle='rgba(255,255,255,.6)';x.beginPath();x.arc(cx-r*.12,cy-r*.72,r*.05,0,7);x.fill()})}
    function mistSprite(){const L=LIT();return spr(L?'mistL':'mist',24,(x,S)=>{const c=S/2,r=S*.4;let g=x.createRadialGradient(c,c,0,c,c,r);g.addColorStop(0,'rgba(255,255,255,.18)');g.addColorStop(.6,'rgba(200,212,225,.12)');g.addColorStop(.85,L?'rgba(40,50,64,.55)':'rgba(40,50,64,.35)');g.addColorStop(1,'rgba(40,50,64,0)');x.fillStyle=g;x.beginPath();x.arc(c,c,r,0,7);x.fill();x.fillStyle='rgba(255,255,255,.95)';x.beginPath();x.arc(c-r*.32,c-r*.35,r*.22,0,7);x.fill()})}
    function crystal(){return spr('crystal',96,(x,S)=>{const c=S/2,L=S*.42;x.translate(c,c);x.shadowColor='rgba(70,90,130,.45)';x.shadowBlur=S*.04;x.strokeStyle='rgba(255,255,255,.96)';x.lineCap='round';
      for(let i=0;i<6;i++){x.rotate(Math.PI/3);x.lineWidth=S*.035;x.beginPath();x.moveTo(0,0);x.lineTo(0,-L);x.stroke();x.lineWidth=S*.025;for(const t of [.38,.62,.82]){const b=L*(.32-t*.18);x.beginPath();x.moveTo(0,-L*t);x.lineTo(-b,-L*t-b*.9);x.moveTo(0,-L*t);x.lineTo(b,-L*t-b*.9);x.stroke()}}
      x.fillStyle='#fff';x.beginPath();x.arc(0,0,S*.05,0,7);x.fill()})}
    /* 물방울 한 살이: 맺힘(톡 커짐) → 잠깐 머묾 → 마르며 사라지거나, 무거워지면 흘러내리며 자국(작은 방울)을 남기고 화면 밖으로.
       자국 방울도 몇 초 뒤 마른다. 그래서 화면은 늘 새 자리에 새 방울이 맺히고 흐르고 사라진다 */
    const DMAX=COARSE?70:120;
    function mkDrop(x,y,r,o){return Object.assign({x,y,r,g:0,a:1,age:0,life:3+Math.random()*9,m:0,v:0,dx:0,tl:0,res:0},o)}
    function wipe(q){const cr=q.r*1.25;for(const m of mist)if(m.r&&Math.abs(m.x-q.x)<cr&&Math.abs(m.y-q.y)<cr)m.r=0}
    function stepDrops(dt,H){
      for(const q of drops){q.age+=dt;q.g=Math.min(1,q.g+dt*5);
        if(q.m===0){if(Math.random()<dt*.06&&!q.res)q.r=Math.min(9,q.r+.5); // 빗방울이 또 맞아 조금씩 커짐
          if(q.r>7.2)q.m=1;else if(q.age>q.life)q.m=(!q.res&&q.r>3.6&&Math.random()<.6)?1:2}
        else if(q.m===1){q.v=Math.min(q.v+dt*(40+q.r*14),40+q.r*24);if(Math.random()<dt*2)q.v*=.3; // 걸렸다 미끄러졌다
          q.dx+=(Math.random()-.5)*dt*90+wind*dt*.6;q.dx*=.92;q.x+=q.dx*dt;q.y+=q.v*dt;q.r-=dt*.32;
          q.tl+=q.v*dt;if(q.tl>q.r*(2.5+Math.random()*3)){q.tl=0;if(Math.random()<.7&&drops.length<DMAX+40)drops.push(mkDrop(q.x+(Math.random()-.5)*2,q.y-q.r*(1.1+Math.random()*.6),.7+Math.random()*Math.random()*2.2,{g:1,res:1,life:1.2+Math.random()*4}))}
          if(mist.length)wipe(q);if(q.r<2.4)q.m=2}
        else{q.a-=dt*.65;q.r*=1-dt*.12}}
      for(let i=0;i<drops.length;i++){const a=drops[i];if(!a.r||a.m===2)continue;for(let j=i+1;j<drops.length;j++){const b=drops[j];if(!b.r||b.m===2)continue;const dx=a.x-b.x,dy=a.y-b.y,rr=(a.r+b.r)*.78;
        if(dx*dx+dy*dy<rr*rr){const big=a.r>=b.r?a:b,sm=big===a?b:a;big.r=Math.min(12,Math.sqrt(big.r*big.r+sm.r*sm.r*.9));big.v=Math.max(big.v,sm.v);big.res=0;big.age=Math.min(big.age,big.life-1);sm.r=0}}}
      drops=drops.filter(q=>q.r>.6&&q.a>0&&q.y<H+30)}
    function wxStep(dt,W,H){wxT+=dt;const mv=!RM.matches;wind=Math.sin(wxT*.21)*18+Math.sin(wxT*.73)*8;
      if(WX==='rain'){const mistMax=Math.min(COARSE?220:340,W*H/1200|0);
        if(!mv){if(!drops.length){for(let i=0;i<45;i++)drops.push(mkDrop(Math.random()*W,Math.random()*H,1.8+Math.pow(Math.random(),1.5)*5.4,{g:1}));for(let i=0;i<mistMax;i++)mist.push({x:Math.random()*W,y:Math.random()*H,r:.5+Math.random()*.9})}return}
        for(let n=dt*45;n>0&&mist.length<mistMax;n--)if(n>=1||Math.random()<n)mist.push({x:Math.random()*W,y:Math.random()*H,r:.5+Math.random()*.9}); // 지나간 자리는 천천히 다시 김이 서림
        const live=drops.filter(q=>!q.res).length;if(live<DMAX&&Math.random()<dt*(live<DMAX*.5?14:7))drops.push(mkDrop(Math.random()*W,Math.random()*H,1.2+Math.pow(Math.random(),1.8)*5.8));
        const SN=Math.min(COARSE?40:70,W*H/15000|0),fresh=!streaks.length;while(streaks.length<SN)streaks.push({x:Math.random()*(W+200)-100,y:fresh?Math.random()*H:-40-Math.random()*H*.5,l:14+Math.random()*26,v:700+Math.random()*500,a:.35+Math.random()*.65});
        for(const s of streaks){s.y+=s.v*dt;s.x+=(wind*2.4+s.v*.08)*dt}streaks=streaks.filter(s=>s.y-s.l<H&&s.x<W+120);
        stepDrops(dt,H);mist=mist.filter(m=>m.r>0)}
      else if(WX==='snow'){mist=[];streaks=[];
        if(!mv){if(!stuck.length)for(let i=0;i<10;i++)stuck.push({x:Math.random()*W,y:Math.random()*H,r:2.6+Math.random()*2.2,rot:Math.random()*6.3,life:.5,max:1e9});return}
        if(stuck.length<(COARSE?14:24)&&Math.random()<dt*1.1)stuck.push({x:Math.random()*W,y:Math.random()*H*.92,r:2.4+Math.random()*2.6,rot:Math.random()*6.3,life:0,max:3+Math.random()*6});
        for(const s of stuck){s.life+=dt;if(s.life>s.max&&!s.done){s.done=1;const r=1.6+s.r*.9;drops.push(mkDrop(s.x,s.y,r,{g:1,m:Math.random()<.55?1:0,life:1+Math.random()*3}))}} // 다 녹으면 물방울이 되어 흐르거나 마른다
        stuck=stuck.filter(s=>s.life<s.max+.6);stepDrops(dt,H)}
      else{drops=[];mist=[];streaks=[];stuck=[]}}
    function wxDraw(){const c=document.getElementById('lgdrops');if(!c)return;const d=Math.min(2,devicePixelRatio||1),W=c.clientWidth,H=c.clientHeight;if(c.width!==Math.round(W*d)){c.width=Math.round(W*d);c.height=Math.round(H*d)}
      const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);if(!ON)return;
      if(streaks.length){const tilt=(wind*2.4)/1000+.08;x.lineCap='round';
        const L=LIT();for(const [col,w,o] of L?[['rgba(44,62,92,.44)',1.8,.6],['rgba(255,255,255,.6)',.9,0]]:[['rgba(70,88,115,.16)',1.6,.6],['rgba(255,255,255,.42)',.9,0]]){x.strokeStyle=col;x.lineWidth=w;x.beginPath();for(const s of streaks){const l=s.l*s.a;x.moveTo(s.x+o,s.y);x.lineTo(s.x+o-tilt*l,s.y-l)}x.stroke()}}
      if(mist.length){const ms=mistSprite();x.globalAlpha=.9;for(const m of mist){const s=m.r*2.6;x.drawImage(ms,m.x-s/2,m.y-s/2,s,s)}x.globalAlpha=1}
      for(const s of stuck){const k=Math.min(1,s.life/s.max),inA=Math.min(1,s.life/.25),e=k*k,out=Math.max(0,1-Math.max(0,s.life-s.max)/.6);
        x.globalAlpha=inA*(1-e*.8)*out;const z=s.r*3.4*(1-e*.5)*(1.3-.3*inA);x.save();x.translate(s.x,s.y);x.rotate(s.rot+k*.2);x.drawImage(crystal(),-z/2,-z/2,z,z);x.restore();
        x.globalAlpha=Math.min(1,k*1.4)*.9*out;const w=s.r*(.7+k*.9)/.72;x.drawImage(dropSprite(),s.x-w/2,s.y-w/2,w,w)}
      const ds=dropSprite();for(const q of drops){const g=1-Math.pow(1-q.g,3);x.globalAlpha=Math.max(0,Math.min(1,q.a))*Math.min(1,q.g*2);const w=q.r*2/.72*(.35+.65*g),h=w*(q.m===1?1+Math.min(.3,q.v/220):1);x.drawImage(ds,q.x-w/2,q.y-h/2-q.r*.06,w,h)}
      x.globalAlpha=1}
    function tick(now) {
      raf = 0; if (!ON || document.hidden || (WX !== 'rain' && WX !== 'snow')) return;
      const dt = Math.min(.05, (now - lastT) / 1000); lastT = now; lastF = now; wxStep(dt, innerWidth, innerHeight); wxDraw();
      if (!RM.matches) { raf = -1; tmW = setTimeout(() => { tmW = 0; raf = requestAnimationFrame(tick); }, 30); } 
    }
    function set(kind) {
      snowfall.set(ON && kind === 'snow'); const next = kind === 'rain' || kind === 'snow' ? kind : 'clear';
      if (next !== WX) { drops = []; mist = []; streaks = []; stuck = []; wxT = 0; }
      WX = next;
      if (WX === 'clear' || !ON) { cancelAnimationFrame(raf); clearTimeout(tmW); tmW = 0; raf = 0; cv.remove(); return; }
      if (!cv.isConnected) document.body.appendChild(cv);
      lastT = performance.now();
      if (RM.matches) { wxStep(.03, innerWidth, innerHeight); wxDraw(); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf && ON && WX !== 'clear' && !RM.matches) { lastT = performance.now(); raf = requestAnimationFrame(tick); } });
    return { set };
  })();
  function caus(el) {
    const want = ON && W.kind === 'clear' && W.phase !== 'night' && !RM.matches;
    const c = el.querySelector(':scope>.lg-caus');
    if (want && !c) { const k = document.createElement('span'); k.className = 'lg-caus'; k.setAttribute('aria-hidden', 'true'); el.prepend(k); }
    else if (!want && c) c.remove();
  }

  /* ---------- 유리 판 · 가까이 가면 휘어지는 가장자리 ---------- */
  const SEL = '.title-bar,.tabs-wrap,.today-card,.dinner-banner,.twk-panel,.modal,.toast,.lgac,.lgfx-sw';
  const PILE_SEL = '.title-bar,.tabs-wrap,.today-card,.dinner-banner';
  const LENS_SEL = '.tabs-wrap,.today-card,.toast,.lgac,.twk-panel,.title-bar,.dinner-banner,.modal';
  const hosts = new Set();
  function decorate(el) {
    if (hosts.has(el) || !el.isConnected) return;
    hosts.add(el);
    if (el.classList.contains('cal-ghost')) return;
    if (getComputedStyle(el).position === 'static') el.classList.add('lg-rel');
    el.classList.add('lg-host');
    const s = document.createElement('span'); s.className = 'lg-shine'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<i class="lg-rg"></i>'; el.prepend(s);
    if (el.matches(PILE_SEL)) { el.classList.add('lg-pile'); caus(el); }
    if (isChromium && el.matches(LENS_SEL) && !RT.matches) lens(el);
  }
  function scan(r) { (r.matches && r.matches(SEL) ? [r] : []).concat([...(r.querySelectorAll ? r.querySelectorAll(SEL) : [])]).forEach(decorate); }

  function dropIn(t) { if (RM.matches) return; t.animate([{ transform: 'translateY(16px) scale(.72,.5)', opacity: 0, filter: 'blur(5px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: S_POP.ms, easing: S_POP.e }); }
  new MutationObserver(ms => {
    if (!ON) return;
    for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType !== 1) return; if (n.classList.contains('tab-ink') || n.classList.contains('tab-lit')) return; if (n.classList.contains('toast')) dropIn(n); scan(n); if (n.matches('.big-date') || n.querySelector('.big-date')) chip(); });
    for (const h of hosts) if (!h.isConnected) { hosts.delete(h); lensDrop(h); }
  }).observe(document.body, { childList: true, subtree: true });

  let svg = null, lensN = 0; const lensMap = new Map();
  function ensureSvg() { if (svg) return svg; svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'; svg.setAttribute('aria-hidden', 'true'); document.body.appendChild(svg); return svg; }
  function dispMap(w, h, rad, bev) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const im = x.createImageData(w, h); const d = im.data; const hx = w / 2, hy = h / 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const qx = Math.abs(i + .5 - hx) - (hx - rad), qy = Math.abs(j + .5 - hy) - (hy - rad);
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
      const t = Math.min(1, Math.max(0, -out / bev)); const e = Math.pow(1 - t, 2.2);
      let gx = 0, gy = 0; if (qx > 0 || qy > 0) { const l = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) || 1; gx = Math.max(qx, 0) / l; gy = Math.max(qy, 0) / l; } else if (qx > qy) gx = 1; else gy = 1;
      gx *= Math.sign(i + .5 - hx); gy *= Math.sign(j + .5 - hy);
      const k = (j * w + i) * 4; d[k] = 128 - gx * e * 127; d[k + 1] = 128 - gy * e * 127; d[k + 2] = 128; d[k + 3] = 255;
    }
    x.putImageData(im, 0, 0); return c.toDataURL();
  }
  const BUMP = 220; let bumpURL = null;
  function bumpMap() { // 가운데로 모아 보이게(살짝 확대되는 렌즈)
    if (bumpURL) return bumpURL; const n = 96, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); const im = x.createImageData(n, n); const d = im.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i + .5) / n * 2 - 1, v = (j + .5) / n * 2 - 1, r = Math.hypot(u, v); const m = r < 1 ? Math.sin(r * Math.PI) * (1 - r) * 1.6 : 0; const k = (j * n + i) * 4; d[k] = 128 - (r ? u / r : 0) * m * 127; d[k + 1] = 128 - (r ? v / r : 0) * m * 127; d[k + 2] = 128; d[k + 3] = 255; }
    x.putImageData(im, 0, 0); return bumpURL = c.toDataURL();
  }
  function lens(el) {
    const id = 'lgl' + (++lensN); const s = ensureSvg();
    const f = document.createElementNS(s.namespaceURI, 'filter'); f.id = id;
    ['x', 'y'].forEach(a => f.setAttribute(a, '0')); ['width', 'height'].forEach(a => f.setAttribute(a, '100%')); f.setAttribute('color-interpolation-filters', 'sRGB');
    f.innerHTML = '<feImage result="m" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G"/>';
    s.appendChild(f);
    const base = getComputedStyle(el).backdropFilter;
    const rec = { id, f, base: base && base !== 'none' ? base : 'blur(22px) saturate(180%)', w: 0, h: 0, near: 0, tgt: 0, bx: -999, by: -999 };
    rec.edge = f.querySelectorAll('feDisplacementMap')[0];
    lensMap.set(el, rec);
    // 크기가 움직이는 동안(오늘 위젯 늘고 줄기·모달 목록 줄 빠짐)엔 매 프레임 굴절 지도를 새로 굽지 않고, 멈춘 뒤 한 번만
    rec.ro = new ResizeObserver(() => { clearTimeout(rec.rt); rec.rt = setTimeout(() => lensFit(el), rec.w ? 180 : 0); }); rec.ro.observe(el); lensFit(el);
  }
  function lensFit(el) {
    const rec = lensMap.get(el); if (!rec) return; const r = el.getBoundingClientRect(); const w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h || (w === rec.w && h === rec.h)) return; rec.w = w; rec.h = h;
    const rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2);
    const q = .5; // 지도는 반 해상도로 굽고 원래 크기로 늘려 쓴다 (부드러운 곡면이라 차이 없음, 4배 가벼움)
    const img = rec.f.querySelector('feImage'); img.setAttribute('href', dispMap(Math.max(1, Math.round(w * q)), Math.max(1, Math.round(h * q)), rad * q, Math.min(18, h / 2.4) * q)); img.setAttribute('width', w); img.setAttribute('height', h);
    rec.el = el; setLens(rec);
  }
  function setLens(rec) {
    const n = rec.el && rec.el.classList.contains('modal') ? 0 : rec.near; const sc = String(Math.round(16 + n * 34)); if (sc !== rec.sc) { rec.sc = sc; rec.edge.setAttribute('scale', sc); }
    if (!rec.el) return; const bf = `url(#${rec.id}) ` + rec.base.replace(/blur\(([\d.]+)px\)/, (_, b) => `blur(${Math.round(+b * (1 - .62 * n))}px)`);
    if (bf !== rec.bf) { rec.bf = bf; rec.el.style.backdropFilter = bf; rec.el.style.webkitBackdropFilter = bf; }
  }
  function lensDrop(el) { const rec = lensMap.get(el); if (!rec) return; clearTimeout(rec.rt); rec.ro.disconnect(); rec.f.remove(); lensMap.delete(el); el.style.backdropFilter = ''; el.style.webkitBackdropFilter = ''; }

  /* 가까이 가면 near 가 0→1 로 스프링처럼 오르고, 멀어지면 천천히 가라앉는다 */
  let px = -1e4, py = -1e4, nearRaf = 0, pulseT = 0;
  // 판 위치는 0.25초마다만 다시 재고(매 프레임 레이아웃 읽기 X), --near 는 판 안의 빛 span 에만 써서 판 속 칸들까지 스타일 재계산이 번지지 않게 한다
  let rectT = 0; const rectC = new Map();
  function nearTick() {
    nearRaf = 0; let busy = false; const now = performance.now();
    if (now - rectT > 250) { rectT = now; rectC.clear(); for (const h of hosts) if (!h.matches('.lgfx-sw')) rectC.set(h, h.getBoundingClientRect()); }
    for (const [h, r] of rectC) {
      if (!r.width || !h.isConnected) continue;
      const dx = Math.max(r.left - px, 0, px - r.right), dy = Math.max(r.top - py, 0, py - r.bottom);
      let tgt = Math.max(0, 1 - Math.hypot(dx, dy) / 64); if (now > pulseT && COARSE) tgt = 0;
      const rec = lensMap.get(h) || h.__lg || (h.__lg = { near: 0 });
      if (rec.near === tgt) continue;
      rec.near += (tgt - rec.near) * (tgt > rec.near ? .16 : .07);
      if (Math.abs(tgt - rec.near) > .004) busy = true; else rec.near = tgt;
      const v = rec.near.toFixed(2); if (v !== rec.nv) { rec.nv = v; const sh = h.querySelector(':scope>.lg-shine'); sh && sh.style.setProperty('--near', v); if (rec.edge) setLens(rec); }
    }
    if (busy || (COARSE && now < pulseT + 600)) nearRaf = requestAnimationFrame(nearTick);
  }
  const kick = () => { if (!nearRaf && ON && !RM.matches) nearRaf = requestAnimationFrame(nearTick); };
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; px = e.clientX; py = e.clientY; kick(); }, { passive: true });
  addEventListener('scroll', () => { rectT = 0; kick(); }, { passive: true, capture: true });
  addEventListener('resize', () => { rectT = 0; });
  document.addEventListener('pointerleave', () => { px = py = -1e4; kick(); });
  addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; px = e.clientX; py = e.clientY; pulseT = performance.now() + 350; kick(); }, { passive: true });

  /* ---------- 유리 위 버튼 누름 ---------- */
  const PRESS = '.title-bar button,.modal button,.tabs-wrap button,.tabs-wrap .tab,.today-card button,.toast button,.twk-panel button,.lgfx-sw button';
  addEventListener('pointerdown', e => {
    if (!ON || RM.matches) return; const b = e.target.closest(PRESS); if (!b || b.disabled) return;
    const a = b.animate([{ transform: 'scale(1)' }, { transform: 'scale(.92,.9)' }], { duration: 120, easing: GTL_EASE.out, fill: 'forwards' });
    const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); a.cancel(); b.animate([{ transform: 'scale(.92,.9)' }, { transform: 'scale(1)' }], { duration: S_PRESS.ms, easing: S_PRESS.e }); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }, true);

  const ACCSS = `
  /* 자동완성 */
  .lgac{position:fixed;z-index:100000;min-width:220px;max-width:min(380px,calc(100vw - 24px));padding:6px;border-radius:20px;
    background:color-mix(in oklch,var(--surface-solid,#fff) 96%,transparent);-webkit-backdrop-filter:blur(30px) saturate(190%);backdrop-filter:blur(30px) saturate(190%);
    box-shadow:var(--glass-rim,inset 0 1px 0 rgba(255,255,255,.75)),0 22px 48px -18px rgba(0,0,0,.32),0 4px 12px -6px rgba(0,0,0,.12);
    color:var(--text,#222);transform-origin:var(--ox,24px) 0;overflow:hidden;font:inherit;contain:layout paint}
  .lgac.up{transform-origin:var(--ox,24px) 100%}
  .lgac-hd{display:flex;align-items:center;justify-content:space-between;padding:6px 10px 4px;font-size:11.5px;font-weight:600;letter-spacing:.02em;color:var(--text-3,var(--muted,#8a8a8a))}
  .lgac-hd kbd{font:inherit;font-weight:500;opacity:.8}
  .lgac-list{position:relative;list-style:none;margin:0;padding:0}
  .lgac-ink{position:absolute;left:0;right:0;top:0;height:44px;border-radius:14px;pointer-events:none;
    background:color-mix(in oklch,var(--surface-solid,#fff) 88%,transparent);
    box-shadow:0 0 0 .5px rgba(0,0,0,.06),0 3px 10px -4px rgba(0,0,0,.18),inset 0 1px 0 rgba(255,255,255,.95);opacity:0;transition:opacity .15s}
  [data-theme="dark"] .lgac-ink{background:rgba(255,255,255,.12);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14),inset 0 1px 0 rgba(255,255,255,.18)}
  .lgac-ink.on{opacity:1}
  .lgac-it{position:relative;z-index:1;display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 10px;border-radius:14px;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
  .lgac-av{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:12.5px;font-weight:700;color:var(--accent,#d0603c);
    background:color-mix(in oklch,var(--accent,#d0603c) 13%,transparent);box-shadow:inset 0 0 0 .5px color-mix(in oklch,var(--accent,#d0603c) 25%,transparent)}
  .lgac-nm{flex:1;min-width:0;font-size:14.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lgac-nm mark{background:none;color:var(--accent,#d0603c);font-weight:700}
  .lgac-fly{position:fixed;z-index:100001;pointer-events:none;white-space:nowrap;font-weight:600;color:var(--accent,#d0603c)}
  .lg-filled{animation:lgFill .7s var(--ease-out)}
  @keyframes lgFill{0%{box-shadow:0 0 0 0 color-mix(in oklch,var(--accent,#d0603c) 45%,transparent)}100%{box-shadow:0 0 0 10px transparent}}

`;
  /* ---------- 자동완성 ---------- */
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const cho = s => [...s].map(ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch; }).join('');
  // 앱과 같은 기준(_menuKey: 안 보이는 글자·공백·문장부호 무시)으로 이름을 묶는다 — 같은 식당이 두 줄로 갈라지지 않게
  const norm = s => typeof window._menuKey === 'function' ? window._menuKey(s) : String(s || '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu, '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const isCho = s => s && [...s].every(ch => CHO.includes(ch));
  const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function stats() { // 이름별 몇 번 후보였는지, 마지막 날짜
    const m = new Map();
    try {
      // eslint-disable-next-line no-undef
      const DD = typeof D !== 'undefined' ? D : {};
      for (const y in DD) for (const mo in DD[y]) for (const dd in DD[y][mo]) for (const e of (DD[y][mo][dd].entries || [])) {
        if (!e.name) continue; const k = norm(e.name); const r = m.get(k) || { n: 0, last: 0, y: 0, mo: 0, d: 0 };
        r.n++; const t = +y * 10000 + +mo * 100 + +dd; if (t > r.last) { r.last = t; r.y = +y; r.mo = +mo; r.d = +dd; } m.set(k, r);
      }
    } catch (_) { }
    return m;
  }
  function optionsFor(inp) { const dl = document.getElementById(inp.dataset.lglist); return dl ? [...dl.options].map(o => o.value).filter(Boolean) : []; }

  /* 한글 자모 단위로도 맞춘다 — 입력 중인 '삼겨'가 '삼겹살'에, '김바'가 '김밥천국'에 걸리도록 */
  const JL = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JV = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'],
    JT = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const JCOMP = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ', 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ' };
  const jamo1 = ch => { const c = ch.charCodeAt(0) - 0xAC00; if (c >= 0 && c < 11172) return JL[Math.floor(c / 588)] + JV[Math.floor(c % 588 / 28)] + JT[c % 28]; return JCOMP[ch] || ch; };
  const SKIP = /[\s·.,()\-_/'"!?~]/;
  function prep(name) {
    const orig = [...name], nch = [], nidx = []; orig.forEach((ch, i) => { if (!SKIP.test(ch)) { nch.push(ch.toLowerCase()); nidx.push(i); } });
    let j = '', jidx = []; nch.forEach((ch, k) => { const s = jamo1(ch); j += s; for (let t = 0; t < s.length; t++) jidx.push(k); });
    return { orig, n: nch.join(''), nidx, j, jidx, c: nch.map(ch => cho(ch)).join('') };
  }
  function matchOf(P, q) {
    const nq = norm(q); if (!nq) return { score: 1, hit: null };
    if (P.n === nq) return { score: 0, hit: [0, nq.length] };
    let at = P.n.indexOf(nq); if (at === 0) return { score: 6, hit: [0, nq.length] };
    if (at > 0) return { score: 5, hit: [at, at + nq.length] };
    const jq = [...nq].map(jamo1).join(''); at = P.j.indexOf(jq);
    if (at >= 0) return { score: at === 0 ? 5.5 : 4.5, hit: [P.jidx[at], P.jidx[at + jq.length - 1] + 1] };
    if (isCho(nq)) { at = P.c.indexOf(nq); if (at >= 0) return { score: at === 0 ? 4 : 3, hit: [at, at + nq.length] }; }
    return null;
  }
  function rank(q, names, st) {
    const out = [];
    for (const name of names) {
      const P = prep(name), m = matchOf(P, q); if (!m) continue;
      const s = st.get(norm(name)) || { n: 0, last: 0 };
      out.push({ name, P, score: m.score, s, hit: m.hit, key: m.score * 1e9 + s.n * 1e7 + (s.last % 1e7) });
    }
    out.sort((a, b) => b.key - a.key);
    return out.slice(0, 6);
  }
  function hl(name, q, hit, P) {
    if (!hit) return escH(name); P = P || prep(name);
    const from = P.nidx[hit[0]], to = P.nidx[hit[1] - 1];
    return P.orig.map((ch, i) => i >= from && i <= to ? '<mark>' + escH(ch) + '</mark>' : escH(ch)).join('').replace(/<\/mark><mark>/g, '');
  }
  // 횟수·마지막 날짜는 화면에 보이지 않고 정렬에만 쓴다 (사용자 요청: 내부 관리용)

  let AC = null; // {inp, el, list, ink, items, idx, closing}
  function ensurePop() {
    const el = document.createElement('div'); el.className = 'lgac'; el.id = 'lgac'; el.setAttribute('role', 'presentation');
    el.innerHTML = '<div class="lgac-hd"><span>예전 후보</span><kbd>↑↓ 고르기 · Enter</kbd></div><ul class="lgac-list" role="listbox" id="lgac-list"><li class="lgac-ink" aria-hidden="true"></li></ul>';
    if (matchMedia('(pointer: coarse)').matches) el.querySelector('kbd').textContent = '눌러서 넣기';
    el.addEventListener('pointerdown', e => e.preventDefault());
    el.addEventListener('click', e => { const it = e.target.closest('.lgac-it'); if (it) pick(+it.dataset.i); });
    el.addEventListener('pointermove', e => { const it = e.target.closest('.lgac-it'); if (it && AC && +it.dataset.i !== AC.idx) setIdx(+it.dataset.i); });
    document.body.appendChild(el);
    return el;
  }
  function place() {
    if (!AC) return; const r = AC.inp.getBoundingClientRect(); const el = AC.el;
    if (!r.width || r.bottom < 0 || r.top > innerHeight) { close(true); return; }
    const w = Math.max(r.width, 240); el.style.width = Math.min(w, innerWidth - 24) + 'px';
    let left = Math.min(Math.max(12, r.left), innerWidth - Math.min(w, innerWidth - 24) - 12);
    const h = el.offsetHeight; const below = innerHeight - r.bottom - 12; const up = below < h + 8 && r.top > below;
    el.classList.toggle('up', up);
    el.style.left = left + 'px'; el.style.top = (up ? r.top - h - 8 : r.bottom + 8) + 'px';
    el.style.setProperty('--ox', Math.max(16, Math.min(w - 16, r.left + 28 - left)) + 'px');
  }
  let posRaf = 0; const follow = () => { place(); posRaf = AC ? requestAnimationFrame(follow) : 0; };

  function render(q) {
    const st = stats(); const res = rank(q, optionsFor(AC.inp), st);
    const exactOnly = res.length === 1 && res[0].score === 0 && !AC.composing;
    if (!res.length || exactOnly) { close(); return false; }
    const list = AC.list; const oldH = AC.el.offsetHeight; if (AC.hAnim) { AC.hAnim.cancel(); AC.hAnim = null; }
    const prevNames = new Set(AC.items.map(x => x.name));
    list.querySelectorAll('.lgac-it').forEach(n => n.remove());
    AC.items = res;
    AC.el.querySelector('.lgac-hd span').textContent = norm(q) ? `예전 후보 ${res.length}곳` : '자주 넣은 곳';
    res.forEach((r, i) => {
      const li = document.createElement('li'); li.className = 'lgac-it'; li.id = 'lgac-o' + i; li.dataset.i = i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      li.innerHTML = `<span class="lgac-av" aria-hidden="true">${escH([...r.name.trim()][0] || '?')}</span><span class="lgac-nm">${hl(r.name, q, r.hit, r.P)}</span>`;
      list.appendChild(li);
      if (!prevNames.has(r.name)) anim(li, [{ opacity: 0, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { ms: S_POP.ms, e: S_POP.e, delay: (AC.fresh ? 40 : 0) + i * 26, fill: 'backwards' });
    });
    AC.fresh = false;
    const newH = AC.el.offsetHeight;
    if (oldH && Math.abs(oldH - newH) > 2 && !RM.matches) AC.hAnim = AC.el.animate([{ height: oldH + 'px' }, { height: newH + 'px' }], { duration: S_INK.ms, easing: S_INK.e });
    AC.idx = -1; setIdx(norm(q) && res[0].score >= 4.5 ? 0 : -1, true);
    place();
    return true;
  }
  function setIdx(i, instant) {
    if (!AC) return; AC.idx = i; const its = AC.list.querySelectorAll('.lgac-it'); its.forEach((n, k) => n.setAttribute('aria-selected', k === i ? 'true' : 'false'));
    const ink = AC.ink; if (i < 0 || !its[i]) { ink.classList.remove('on'); AC.inp.removeAttribute('aria-activedescendant'); return; }
    AC.inp.setAttribute('aria-activedescendant', its[i].id);
    const to = its[i].offsetTop, h = its[i].offsetHeight; const was = ink.classList.contains('on');
    const from = AC.inkY ?? to; AC.inkY = to;
    ink.style.transform = `translateY(${to}px)`; ink.style.height = h + 'px'; ink.classList.add('on');
    if (was && !instant && from !== to && !RM.matches) {
      const stretch = Math.min(1.25, 1 + Math.abs(to - from) / 300);
      ink.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${(from + to) / 2}px) scaleY(${stretch})`, offset: .45 }, { transform: `translateY(${to}px)` }], { duration: S_INK.ms, easing: S_INK.e });
    }
  }
  function open(inp) {
    if (AC && AC.inp === inp) return;
    close(true);
    const el = ensurePop();
    AC = { inp, el, list: el.querySelector('.lgac-list'), ink: el.querySelector('.lgac-ink'), items: [], idx: -1, fresh: true };
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-controls', 'lgac-list'); inp.setAttribute('aria-expanded', 'true');
    if (!render(inp.value)) return;
    if (ON) decorate(el);
    place();
    anim(el, [{ opacity: 0, transform: `translateY(${el.classList.contains('up') ? 8 : -8}px) scale(.94)`, filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { ms: S_POP.ms, e: S_POP.e });
    if (!posRaf) posRaf = requestAnimationFrame(follow);
  }
  function close(instant) {
    if (!AC) return; const { el, inp } = AC; AC = null; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant');
    if (instant || RM.matches) { el.remove(); return; }
    const a = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${el.classList.contains('up') ? 4 : -4}px) scale(.97)` }], { duration: 150, easing: GTL_EASE.in, fill: 'forwards' });
    a.onfinish = () => el.remove();
  }
  function pick(i) {
    if (!AC || !AC.items[i]) return; const name = AC.items[i].name; const inp = AC.inp;
    const li = AC.list.querySelectorAll('.lgac-it')[i]; const nm = li && li.querySelector('.lgac-nm');
    if (nm && !RM.matches) { // 고른 이름이 입력칸으로 날아간다
      const a = nm.getBoundingClientRect(), b = inp.getBoundingClientRect(); const cs = getComputedStyle(inp);
      const fly = document.createElement('span'); fly.className = 'lgac-fly'; fly.textContent = name; fly.style.cssText += `left:${a.left}px;top:${a.top}px;font-size:${getComputedStyle(nm).fontSize}`;
      document.body.appendChild(fly);
      const tx = b.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth) - a.left, ty = b.top + (b.height - a.height) / 2 - a.top;
      const sc = (parseFloat(cs.fontSize) || 15) / (parseFloat(getComputedStyle(nm).fontSize) || 15);
      fly.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${tx}px,${ty}px) scale(${sc})`, opacity: 1, offset: .85 }, { transform: `translate(${tx}px,${ty}px) scale(${sc})`, opacity: 0 }], { duration: 380, easing: GTL_EASE.out }).onfinish = () => fly.remove();
      inp.style.color = 'transparent'; setTimeout(() => { inp.style.color = ''; }, 320);
    }
    inp.value = name; inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.classList.remove('lg-filled'); void inp.offsetWidth; inp.classList.add('lg-filled');
    close();
  }

  function adopt(inp) { if (inp.hasAttribute('list')) { inp.dataset.lglist = inp.getAttribute('list'); inp.removeAttribute('list'); } }
  function release() { document.querySelectorAll('input[data-lglist]').forEach(i => { i.setAttribute('list', i.dataset.lglist); delete i.dataset.lglist; }); close(true); }
  document.addEventListener('focusin', e => { const t = e.target; if (!ON || !(t instanceof HTMLInputElement)) return; adopt(t); });
  document.addEventListener('input', e => { const t = e.target; if (!ON || !t.dataset || !t.dataset.lglist) return; const has = !!norm(t.value); if (AC && AC.inp === t) { has ? render(t.value) : close(); } else if (e.isTrusted && has) open(t); });
  document.addEventListener('focusout', e => { if (AC && e.target === AC.inp) setTimeout(() => { if (AC && document.activeElement !== AC.inp) close(); }, 60); });
  window.addEventListener('keydown', e => {
    if (!AC || e.target !== AC.inp) return;
    if (e.isComposing || e.keyCode === 229) { // 한글 조합 중 Enter: 앱이 덜 된 글자로 넣지 않게 막고, 조합이 끝나면 고른 항목을 넣는다
      if (e.key === 'Enter' && AC.idx >= 0) { e.stopImmediatePropagation(); const inp = AC.inp; let done = false; const go = () => { if (done) return; done = true; if (AC && AC.inp === inp) { render(inp.value); if (AC && AC.idx >= 0) pick(AC.idx); } }; inp.addEventListener('compositionend', () => setTimeout(go, 0), { once: true }); setTimeout(go, 160); }
      return;
    }
    const n = AC.items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((AC.idx + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(AC.idx <= 0 ? n - 1 : AC.idx - 1); }
    else if (e.key === 'Enter' && AC.idx >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(AC.idx); }
    else if (e.key === 'Tab' && AC.idx >= 0 && norm(AC.inp.value)) { pick(AC.idx); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  addEventListener('resize', () => AC && place());

  /* ---------- 삭제: 반짝이는 유리 가루로 흩어지고, 남은 줄은 스프링으로 메운다 · 되돌리면 다시 모인다 ---------- */
  const DEL = { snap: null, gone: new Map() };
  const rowKey = el => (el.dataset.eid ? 'e' : 't') + (el.dataset.eid || el.dataset.entryId) + (el.closest('.modal') ? 'm' : 'c');
  function snapRows() { const m = new Map(); document.querySelectorAll('[data-eid],[data-entry-id]').forEach(el => { if (el.closest('.cell') || el.closest('.lg-ghost')) return; const r = el.getBoundingClientRect(); if (r.height) m.set(rowKey(el), r.top); }); return m; }
  function flip() {
    if (!DEL.snap) return; for (const [id] of DEL.gone) if (document.querySelector(`.erow[data-eid="${id}"]:not(.removing)`) && !DEL.restoring) return;
    const old = DEL.snap; DEL.snap = null; DEL.restoring = false;
    document.querySelectorAll('[data-eid],[data-entry-id]').forEach(el => {
      if (el.closest('.cell') || el.closest('.lg-ghost')) return; const k = rowKey(el); const id = el.dataset.eid || el.dataset.entryId;
      if (DEL.gone.has(id) && DEL.gone.get(id).back) { reform(el); return; }
      if (!old.has(k)) return; const dy = old.get(k) - el.getBoundingClientRect().top; if (Math.abs(dy) < 1) return;
      anim(el, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { ms: S_POP.ms, e: S_POP.e });
    });
    for (const [id, g] of DEL.gone) if (g.back) DEL.gone.delete(id);
  }
  function reform(el) { // 되돌리기: 흩어진 알갱이가 다시 모인다 (픽셀이 없으면 흐릿한 가루가 모여 선명해진다)
    const id = el.dataset.eid || el.dataset.entryId; const P = PIX.get(id); if (P && !RM.matches) { PIX.delete(id); if (pixelGather(el, P)) return; }
    anim(el, [{ opacity: 0, transform: 'scale(.94)', filter: 'blur(8px) brightness(1.4)' }, { opacity: 1, transform: 'none', filter: 'none' }], { ms: Math.max(520, S_POP.ms), e: S_POP.e });
    if (!RM.matches) dust(el.getBoundingClientRect(), el, true);
  }
  function dust(r, src, inward) { // 가로로 쓸리며 흩어지는 가루 (작은 캔버스 하나, 0.9초)
    const pad = 70, c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1);
    c.className = 'lg-dust'; c.style.cssText = `position:fixed;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;z-index:260;pointer-events:none`;
    c.width = (r.width + pad * 2) * d; c.height = (r.height + pad * 2) * d; document.body.appendChild(c); const x = c.getContext('2d'); x.scale(d, d);
    const cs = getComputedStyle(src); const bg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : '#ffffff'; const wx = getComputedStyle(root).getPropertyValue('--wxA').trim() || '#bcd'; const cols = ['#ffffff', '#ffffff', '#ffffff', bg, bg, wx, cs.color];
    const P = []; const N = Math.min(220, Math.round(r.width * r.height / 90));
    for (let i = 0; i < N; i++) { const u = Math.random(), v = Math.random(); P.push({ x0: pad + u * r.width, y0: pad + v * r.height, u, vx: 30 + Math.random() * 90, vy: -20 - Math.random() * 70, s: .8 + Math.random() * 2.4, c: cols[(Math.random() * cols.length) | 0], sp: Math.random() < .25 }); }
    const T = 900, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / T); x.clearRect(0, 0, c.width, c.height);
      for (const p of P) {
        let k = inward ? 1 - t : (t * 1.35 - p.u * .55) / .8; if (k <= 0 || k >= 1) continue; const e = k * k;
        const px = p.x0 + p.vx * e + Math.sin(p.u * 20 + k * 6) * 4, py = p.y0 + p.vy * e;
        x.globalAlpha = (1 - k) * (p.sp ? 1 : p.c === cs.color ? .35 : .85); x.fillStyle = p.c;
        if (p.sp) { x.fillStyle = '#fff'; x.shadowColor = wx; x.shadowBlur = 8; } else { x.shadowColor = 'rgba(40,60,100,.25)'; x.shadowBlur = 2; }
        x.beginPath(); x.arc(px, py, p.s * (1 - k * .5), 0, 7); x.fill();
      }
      if (t < 1) requestAnimationFrame(step); else c.remove();
    };
    requestAnimationFrame(step);
  }
  function dissolve(el) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const g = el.cloneNode(true); const cs = getComputedStyle(el);
    g.classList.remove('removing'); g.classList.add('lg-ghost'); g.removeAttribute('onclick'); g.setAttribute('aria-hidden', 'true');
    ['background', 'color', 'font', 'borderRadius', 'padding', 'boxShadow', 'border', 'display', 'gap', 'alignItems', 'flexDirection'].forEach(k => g.style[k] = cs[k]);
    g.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:255;pointer-events:none;box-sizing:border-box;animation:none;transition:none`;
    const id = el.dataset.eid || el.dataset.entryId;
    document.body.appendChild(g);
    if (RM.matches) { el.style.visibility = 'hidden'; g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = () => g.remove(); return; }
    // 누른 프레임은 가볍게 — 겉모습이 같은 복제본을 먼저 띄우고, 실제 픽셀 읽기(무거움)는 다음 프레임 뒤로 미룬다
    g.animate([{ filter: 'none' }, { filter: 'brightness(1.12)' }], { duration: 80, fill: 'forwards' });
    requestAnimationFrame(() => setTimeout(() => {
      const snap = HIC && el.isConnected ? snapMany([el]) : null; // 지우기 직전 실제 화면 픽셀
      el.style.visibility = 'hidden';
      if (snap) { snap.then(out => { if (out && out[0]) { g.remove(); pixelBurst(r, out[0], id); } else fallbackDel(g, r, el); }); return; }
      fallbackDel(g, r, el);
    }, 0));
  }
  function fallbackDel(g, r, el) {
    g.animate([{ transform: 'none', filter: 'none' }, { transform: 'scale(1.02,.9)', filter: 'brightness(1.15)', offset: .18 }, { transform: 'translateX(10px) scale(1,.96)', filter: 'blur(2px) brightness(1.3)' }],
      { duration: 480, easing: GTL_EASE.out, fill: 'forwards' });
    const m = g.animate([{ '--lgp': '-20%' }, { '--lgp': '-20%', offset: .1 }, { '--lgp': '110%' }], { duration: 480, easing: GTL_EASE.io, fill: 'forwards' });
    g.style.webkitMaskImage = g.style.maskImage = 'linear-gradient(90deg,transparent var(--lgp),#000 calc(var(--lgp) + 22%))';
    m.onfinish = () => g.remove(); setTimeout(() => g.remove(), 1200);
    setTimeout(() => dust(r, el.isConnected ? el : g), 110);
  }
  /* html-in-canvas 'Pixel Disintegration' 방식: 줄의 실제 픽셀을 알갱이로 나눠 왼쪽부터 바람에 쓸려 흩어진다. 되돌리면 같은 알갱이가 제자리로 모인다 */
  const PIX = new Map();
  function grains(img) {
    const P = [], st = Math.max(2, Math.round(Math.sqrt(img.w * img.h / 1500))), d = img.d;
    for (let y = 0; y < img.h; y += st) for (let x = 0; x < img.w; x += st) { const k = (y * img.w + x) * 4, a = img.data[k + 3]; if (a < 40) continue;
      P.push({ x: x / d, y: y / d, s: st / d + .4, c: `rgba(${img.data[k]},${img.data[k + 1]},${img.data[k + 2]},${(a / 255).toFixed(2)})`, vx: 40 + Math.random() * 120, vy: -25 - Math.random() * 70, w: Math.random() * 6.3, j: Math.random() * .2 }); }
    return P;
  }
  function grainCanvas(r, pad) {
    const c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1); c.className = 'lg-dust';
    c.style.cssText = `position:fixed;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;z-index:260;pointer-events:none`;
    c.width = Math.round((r.width + pad * 2) * d); c.height = Math.round((r.height + pad * 2) * d); document.body.appendChild(c); const x = c.getContext('2d'); x.scale(d, d); return [c, x];
  }
  function pixelBurst(r, img, id) {
    const P = grains(img); if (!P.length) return; if (id) PIX.set(id, P);
    const pad = 90, [c, x] = grainCanvas(r, pad), T = 640, t0 = performance.now(), w = r.width;
    const step = now => { const t = (now - t0) / T; x.clearRect(0, 0, r.width + pad * 2, r.height + pad * 2); let alive = false;
      for (const p of P) { const k = Math.min(1, Math.max(0, (t * 1.5 - p.x / w * .4 - p.j * .6) / .85)); if (k >= 1) continue; alive = true; const e = k * (2 - k) * .55 + k * k * .45;
        x.globalAlpha = 1 - k; x.fillStyle = p.c; x.fillRect(pad + p.x + p.vx * e + Math.sin(p.w + k * 5) * 5 * k, pad + p.y + p.vy * e, p.s * (1 - k * .4), p.s * (1 - k * .4)); }
      if (alive && t < 2) requestAnimationFrame(step); else c.remove(); };
    requestAnimationFrame(step);
  }
  function pixelGather(el, P) {
    const r = el.getBoundingClientRect(); if (!r.width) return false; const pad = 90, [c, x] = grainCanvas(r, pad), T = 760, t0 = performance.now();
    el.style.opacity = '0';
    const step = now => { const t = Math.min(1, (now - t0) / T); x.clearRect(0, 0, r.width + pad * 2, r.height + pad * 2);
      for (const p of P) { const k = 1 - Math.min(1, Math.max(0, (t * 1.3 - (1 - p.x / r.width) * .3 - p.j))); const e = k * k; x.globalAlpha = 1 - k * .9; x.fillStyle = p.c; x.fillRect(pad + p.x + p.vx * e, pad + p.y + p.vy * e, p.s, p.s); }
      if (t < 1) requestAnimationFrame(step); else { el.style.opacity = ''; el.animate([{ filter: 'brightness(1.25)' }, { filter: 'none' }], { duration: 260 }); c.remove(); } };
    requestAnimationFrame(step); return true;
  }
  new MutationObserver(ms => {
    if (!ON) return;
    for (const m of ms) {
      const el = m.target; if (!el.classList || !el.classList.contains('removing') || (m.oldValue || '').includes('removing')) continue;
      if (el.closest('.cell') || el.classList.contains('chip') || el.__lgdel) continue; el.__lgdel = 1;
      if (!DEL.snap) DEL.snap = snapRows(); DEL.gone.set(el.dataset.eid || el.dataset.entryId, { back: false }); dissolve(el);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
  document.addEventListener('click', e => { const b = e.target.closest('.toast-act'); if (!b || !ON) return; DEL.snap = snapRows(); DEL.restoring = true; for (const [, g] of DEL.gone) g.back = true; }, true);
  let flipRaf = 0; // 감시는 아래 bodyWatch 하나로 묶었다

  /* ---------- 달 넘김: 새 달 칸들이 넘기는 방향에서 대각선 물결로 들어온다 ---------- */
  let monKey = null, monRaf = 0;
  const monthNow = () => { try { return curYear * 12 + cur; } catch (_) { return null; } };
  function monthIn() {
    monRaf = 0; const k = monthNow(); if (k == null) return; if (ON) setTimeout(() => ON && sky.move(), monKey == null ? 0 : 520); if (monKey == null) { monKey = k; return; }
    if (k === monKey) return; const dir = k > monKey ? 1 : -1; monKey = k; snowfall.flush(dir); if (!ON || RM.matches) return;
    const cg = document.getElementById('calGrid'); if (cg && cg._turning) return; // 해 넘김(motion.js)은 장이 넘어가며 드러난다
    const cells = [...document.querySelectorAll('.cal:not(.cal-ghost) .cell')]; const cols = 7;
    cells.forEach((c, i) => { const col = i % cols, row = (i / cols) | 0; const order = dir > 0 ? col + row : (cols - 1 - col) + row;
      c.animate([{ opacity: .4, transform: `translateX(${dir * 18}px) scale(.97)` }, { opacity: 1, transform: 'none' }], { duration: S_POP.ms, easing: S_POP.e, delay: order * 10, fill: 'backwards' }); });
  }


  /* ---------- 성에: 눈 오는 날 창을 열면 가장자리에 성에가 껴 있다가 안쪽부터 녹아 물러나고, 물방울 몇 개가 흘러내린다 ----------
     깃털 모양 결정은 창 크기마다 한 번 그려 두고, 매 프레임은 1/5 크기 지도로 어디까지 남았는지만 정해 겹친다. 글자는 가리지 않게 가장자리에만 */
  const FROST_T = 2300;
  function frostTexture(w, h, d) {
    const c = document.createElement('canvas'); c.width = Math.round(w * d); c.height = Math.round(h * d); const x = c.getContext('2d'); x.scale(d, d); x.lineCap = 'round';
    const lit = root.getAttribute('data-theme') !== 'dark';
    const g = (x0, y0, x1, y1) => { const G = x.createLinearGradient(x0, y0, x1, y1); G.addColorStop(0, lit ? 'rgba(196,216,238,.72)' : 'rgba(214,230,250,.42)'); G.addColorStop(1, 'rgba(214,230,250,0)'); return G; };
    const B = Math.min(46, w * .11);
    x.fillStyle = g(0, 0, B, 0); x.fillRect(0, 0, B, h); x.fillStyle = g(w, 0, w - B, 0); x.fillRect(w - B, 0, B, h);
    x.fillStyle = g(0, 0, 0, B); x.fillRect(0, 0, w, B); x.fillStyle = g(0, h, 0, h - B); x.fillRect(0, h - B, w, B);
    const white = new Path2D(), thin = new Path2D();
    const fern = (px, py, a, len) => { // 살짝 휘는 줄기에서 60도로 잔가지가 뻗는다
      const n = Math.max(4, len / 5 | 0), bend = (Math.random() - .5) * .07; white.moveTo(px, py);
      for (let i = 1; i <= n; i++) { a += bend; px += Math.cos(a) * len / n; py += Math.sin(a) * len / n; white.lineTo(px, py);
        const bl = len * .34 * (1 - i / (n + 1)) * (.6 + Math.random() * .6);
        for (const sd of [-1, 1]) { const ba = a + sd * 1.05, ex = px + Math.cos(ba) * bl, ey = py + Math.sin(ba) * bl; thin.moveTo(px, py); thin.lineTo(ex, ey);
          for (const f of [.45, .75]) { const qx = px + (ex - px) * f, qy = py + (ey - py) * f, tl = bl * .3 * (1.2 - f); thin.moveTo(qx, qy); thin.lineTo(qx + Math.cos(ba + sd * .9) * tl, qy + Math.sin(ba + sd * .9) * tl); thin.moveTo(qx, qy); thin.lineTo(qx + Math.cos(ba - sd * .9) * tl, qy + Math.sin(ba - sd * .9) * tl); } } }
    };
    const per = 2 * (w + h);
    for (let s = 0; s < per; s += 5 + Math.random() * 9) {
      let px, py, a, k = s; if (k < w) { px = k; py = 0; a = Math.PI / 2; } else if ((k -= w) < h) { px = w; py = k; a = Math.PI; } else if ((k -= h) < w) { px = w - k; py = h; a = -Math.PI / 2; } else { k -= w; px = 0; py = h - k; a = 0; }
      const corner = Math.max(0, 1 - Math.hypot(Math.min(px, w - px), Math.min(py, h - py)) / 130);
      fern(px, py, a + (Math.random() - .5) * 1.1, (7 + Math.pow(Math.random(), 1.8) * 25) * (1 + corner * 1.7) * Math.min(1, w / 420));
    }
    if (lit) { x.strokeStyle = 'rgba(92,128,170,.34)'; x.save(); x.translate(.7, .9); x.lineWidth = 1.1; x.stroke(white); x.lineWidth = .6; x.stroke(thin); x.restore(); }
    x.strokeStyle = lit ? 'rgba(255,255,255,.95)' : 'rgba(236,244,255,.75)'; x.lineWidth = .95; x.stroke(white); x.lineWidth = .5; x.stroke(thin);
    return c;
  }
  function frost() {
    if (!ON || !WXON || W.kind !== 'snow' || RM.matches || RT.matches) return;
    const m = document.querySelector('#mw .modal'); if (!m || m.querySelector('.lg-frost')) return;
    const w = m.clientWidth, h = m.clientHeight; if (!w || !h) return;
    const d = Math.min(2, devicePixelRatio || 1), cv = document.createElement('canvas'); cv.className = 'lg-frost'; cv.setAttribute('aria-hidden', 'true');
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    cv.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;pointer-events:none;border-radius:inherit;z-index:4`;
    if (getComputedStyle(m).position === 'static') m.style.position = 'relative';
    m.appendChild(cv);
    const tex = frostTexture(w, h, d), x = cv.getContext('2d'), K = 5, mw = Math.ceil(w / K), mh = Math.ceil(h / K);
    const mk = document.createElement('canvas'); mk.width = mw; mk.height = mh; const mx = mk.getContext('2d'), im = mx.createImageData(mw, mh), F = new Float32Array(mw * mh);
    // 가장자리까지 거리(모서리는 더 깊게) + 울퉁불퉁 → 값이 클수록 먼저 녹는다
    const p1 = Math.random() * 9, p2 = Math.random() * 9;
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const X = i * K, Y = j * K, a = Math.min(X, w - X), b = Math.min(Y, h - Y);
      const e = Math.min(a, b) - 26 * Math.max(0, 1 - Math.hypot(a, b) / 120); F[j * mw + i] = e + Math.sin(X * .045 + p1) * 6 + Math.sin(Y * .06 + p2 + X * .02) * 6 + Math.sin((X + Y) * .13 + p1) * 3; }
    const beads = Array.from({ length: Math.max(5, Math.min(11, w / 48 | 0)) }, () => ({ x: 10 + Math.random() * (w - 20), y: 6 + Math.random() * 30, r: 1.6 + Math.random() * 1.9, at: 600 + Math.random() * 1000, v: 0, go: 26 + Math.random() * 60 }));
    for (const s of [0, 1]) for (let i = 0; i < 3; i++) beads.push({ x: s ? w - 5 - Math.random() * 12 : 5 + Math.random() * 12, y: h * (.2 + Math.random() * .5), r: 1.6 + Math.random() * 1.7, at: 500 + Math.random() * 1000, v: 0, go: 50 + Math.random() * 90 });
    const t0 = performance.now(); let last = t0;
    const step = now => {
      if (!cv.isConnected) return; const t = now - t0, dt = Math.min(.05, (now - last) / 1000); last = now;
      if (t > FROST_T + 900 || !ON) return cv.remove();
      const q = Math.max(0, Math.min(1, (t - 350) / (FROST_T - 350))), lv = 74 - 104 * q * (.55 + .45 * q);
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, cv.width, cv.height);
      if (q < 1) {
        for (let i = 0; i < F.length; i++) { const v = (lv - F[i]) / 14; im.data[i * 4 + 3] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255; }
        mx.putImageData(im, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(mk, 0, 0, mw * K * d, mh * K * d); x.globalCompositeOperation = 'source-in'; x.drawImage(tex, 0, 0); x.globalCompositeOperation = 'source-over';
      }
      x.setTransform(d, 0, 0, d, 0, 0);
      for (const b of beads) { const u = t - b.at; if (u < 0) continue; const grow = Math.min(1, u / 260);
        if (u > 260 && b.go > 0) { b.v = Math.min(120, b.v + 190 * dt); b.y += b.v * dt; b.go -= b.v * dt; }
        const al = Math.max(0, Math.min(1, (FROST_T + 800 - t) / 500)), r = b.r * grow; if (r < .3 || b.y > h - 3) continue; x.globalAlpha = al;
        if (b.v) { const G = x.createLinearGradient(0, b.y - 26, 0, b.y); G.addColorStop(0, 'rgba(150,180,215,0)'); G.addColorStop(1, 'rgba(150,180,215,.35)'); x.fillStyle = G; x.fillRect(b.x - r * .5, b.y - 26, r, 26); }
        const G = x.createRadialGradient(b.x, b.y, r * .2, b.x, b.y, r * 1.1); G.addColorStop(0, 'rgba(235,244,255,.55)'); G.addColorStop(.8, 'rgba(96,126,164,.6)'); G.addColorStop(1, 'rgba(96,126,164,0)');
        x.fillStyle = G; x.beginPath(); x.ellipse(b.x, b.y, r, r * 1.2, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.arc(b.x - r * .3, b.y - r * .4, r * .28, 0, 7); x.fill(); }
      x.globalAlpha = 1; requestAnimationFrame(step);
    };
    step(t0);
  }
  const origOpenFx = window._animateModalOpen;
  window._animateModalOpen = function () { const r = origOpenFx && origOpenFx.apply(this, arguments); frost(); return r; };

  /* ---------- 메뉴 정해줘 ---------- */
  const origRoll = window.rollDice;
  /* 메뉴 정해줘 — 새 창 없이 지금 화면(오늘 카드)에서 고른다. 후보가 사이드바에 다 안 보이면 앱처럼 오늘 창을 열어 그 목록에서 고른다 */
  const rlCss = `
  .lgr-card{position:relative;will-change:transform;background:var(--surface-solid)!important;box-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 0 0 .5px rgba(0,0,0,.08),0 10px 22px -12px rgba(20,30,60,.45)!important}
  .lgr-card.lgr-pick{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--accent) 70%,white),0 0 26px -4px color-mix(in srgb,var(--accent) 55%,transparent),0 16px 30px -14px rgba(20,30,60,.5)!important}
  .lgfx :is(.erow,.pm-row).removing{animation:none!important}
  .lgfx .dice-btn.lgr-spin .dice{animation:lgrDice .5s linear infinite}
  @keyframes lgrDice{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion: reduce){.lgfx .dice-btn.lgr-spin .dice{animation:none}}`;
  let rlBusy = false;
  function rollHere() {
    if (rlBusy) return; let entries = []; try { entries = getTodayEntries(); } catch (_) { return origRoll && origRoll(); } if (entries.length < 2) return;
    const sb = document.getElementById('todaySidebar'); const shown = sb ? [sb.querySelector('.today-leader'), ...sb.querySelectorAll('.today-row')].filter(Boolean) : [];
    const inModal = shown.length < entries.length; rlBusy = true; try { _setDiceBusy(true); } catch (_) { }
    const btn = document.getElementById('diceBtnSide'); if (btn) btn.classList.add('lgr-spin');
    if (inModal) try { openModalForToday(todayInfo().d, { focus: false }); } catch (_) { }
    setTimeout(() => {
      const rows = inModal ? [...document.querySelectorAll('#modalList .erow[data-eid]')] : shown;
      const done = () => { rlBusy = false; try { _setDiceBusy(false); } catch (_) { } const b = document.getElementById('diceBtnSide'); if (b) b.classList.remove('lgr-spin'); };
      if (rows.length < 2) return done();
      const byId = new Map(getTodayEntries().map(e => [String(e.id), e])); let rec = new Set(); try { if (getSkipRecent()) rec = recentLunchKeys(); } catch (_) { }
      let pool = rows.map((r, i) => i).filter(i => { const e = byId.get(rows[i].getAttribute('data-entry-id') || rows[i].getAttribute('data-eid')); try { return !(e && rec.has(_menuKey(e.name))); } catch (_) { return true; } });
      if (!pool.length) pool = rows.map((r, i) => i);
      deck(rows, pool[Math.floor(Math.random() * pool.length)], done);
    }, inModal ? 620 : 120);
  }
  /* 카드 섞기 (사용자: 룰렛·하나씩 지우기·통통 물방울 말고 다른 예쁜 방식) — 후보 줄들이 카드처럼 가운데로 모여
     살짝 비뚤게 한 무더기가 되고, 맨 위 카드를 들어 밑으로 넣으며 세 번 섞는다. 그다음 무더기 속에서 한 장이
     빛나며 쏙 뽑혀 올라오고, 나머지는 제자리로 흩어져 돌아간 뒤 뽑힌 카드가 제자리에 내려앉으며 도장. 약 1.7초 */
  function deck(rows, pick, done) {
    const n = rows.length;
    const land = () => { const w = rows[pick];
      w.scrollIntoView({ block: 'nearest', behavior: w.closest('.elist') ? 'auto' : 'smooth' });
      if (navigator.vibrate) { try { navigator.vibrate([12, 60, 18]); } catch (_) { } }
      w.classList.add('dice-winner'); w.addEventListener('animationend', () => w.classList.remove('dice-winner'), { once: true });
      if (window._onDiceWinner) window._onDiceWinner(w); done(); };
    if (RM.matches) return land();
    const win = rows[pick]; const list = win.closest('.elist');
    if (list) win.scrollIntoView({ block: 'nearest' });
    const R = rows.map(r => r.getBoundingClientRect());
    // 무더기 자리: 목록이 스크롤되는 창이면 보이는 칸 가운데, 아니면 후보들 가운데
    let cx, cy;
    if (list) { const b = list.getBoundingClientRect(); cx = b.left + b.width / 2; cy = b.top + Math.min(b.height, 260) / 2; }
    else { const top = Math.min(...R.map(r => r.top)), bot = Math.max(...R.map(r => r.bottom)); cx = R[0].left + R[0].width / 2; cy = (top + bot) / 2; }
    // 1위 카드처럼 큰 줄은 무더기에서 작게 줄여 카드 크기를 맞춘다
    const hMin = Math.min(...R.map(r => r.height));
    const sc = R.map(r => Math.min(.94, Math.max(.5, hMin * 1.6 / r.height)));
    const lift = Math.max(...R.map((r, i) => r.height * sc[i])) * .9;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const st = rows.map((r, i) => ({ x: 0, y: 0, r: 0, s: 1, hx: cx - (R[i].left + R[i].width / 2), hy: cy - (R[i].top + R[i].height / 2) }));
    const order = rows.map((_, i) => i).sort(() => Math.random() - .5);   // 아래 → 위
    const z = () => order.forEach((i, k) => { rows[i].style.zIndex = String(10 + k); });
    const tf = s => `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) rotate(${s.r.toFixed(2)}deg) scale(${s.s.toFixed(3)})`;
    const live = [];
    const go = (i, to, ms, e, delay) => { const s = st[i]; const from = tf(s); Object.assign(s, to);
      live.push(rows[i].animate([{ transform: from }, { transform: tf(s) }], { duration: ms, easing: e || GTL_EASE.out, delay: delay || 0, fill: 'forwards' })); };
    rows.forEach(r => r.classList.add('lgr-card'));
    z();
    // 1) 모으기 — 아래 카드부터 차례로, 살짝 비뚤게
    order.forEach((i, k) => go(i, { x: st[i].hx + rnd(-3, 3), y: st[i].hy + rnd(-2, 2), r: rnd(-5, 5), s: sc[i] }, 380, S_POP.e, k * 28));
    let t = 380 + n * 28;
    // 2) 섞기 세 번 — 맨 위 카드를 들어 올렸다가 맨 밑으로 넣는다
    for (let c = 0; c < 3; c++) {
      const at = t + c * 210;
      setTimeout(() => {
        const i = order[order.length - 1]; const side = c % 2 ? 1 : -1;
        go(i, { y: st[i].hy - lift, x: st[i].hx + side * 14, r: side * 9 }, 105, GTL_EASE.io);
        setTimeout(() => { order.unshift(order.pop()); z(); go(i, { y: st[i].hy + rnd(-2, 2), x: st[i].hx + rnd(-3, 3), r: rnd(-5, 5) }, 105, GTL_EASE.out); }, 105);
      }, at);
    }
    t += 3 * 210 + 60;
    // 3) 뽑기 — 무더기 속에서 당첨 카드가 빛나며 위로 쏙
    setTimeout(() => {
      win.style.zIndex = '60'; win.classList.add('lgr-pick');
      go(pick, { y: st[pick].hy - lift * 1.05, x: st[pick].hx, r: 0, s: Math.min(1.04, sc[pick] * 1.12) }, 300, S_POP.e);
      // 나머지는 제자리로 흩어져 돌아감
      order.filter(i => i !== pick).forEach((i, k) => go(i, { x: 0, y: 0, r: 0, s: 1 }, S_POP.ms, S_POP.e, 220 + k * 30));
    }, t);
    // 4) 뽑힌 카드가 제자리에 내려앉음
    setTimeout(() => go(pick, { x: 0, y: 0, r: 0, s: 1 }, S_POP.ms, S_POP.e), t + 560);
    setTimeout(() => {
      live.forEach(a => a.cancel());
      rows.forEach(r => { r.classList.remove('lgr-card', 'lgr-pick'); r.style.zIndex = ''; });
      land();
    }, t + 560 + Math.min(S_POP.ms, 520));
  }
  /* 회식 취소: 확인을 누르면 배너·달력 회식 표시·설정 줄이 실제 픽셀 알갱이로 흩어진다 (원래 취소 동작은 그대로 실행) */
  const origDinDel = window.onDeleteDinnerClick;
  if (typeof origDinDel === 'function') window.onDeleteDinnerClick = async function (id) {
    if (!ON || RM.matches) return origDinDel.apply(this, arguments);
    let ok = false; try { ok = await showConfirm('이 회식을 취소할까요? 장소 후보와 투표도 함께 삭제돼요.', '회식 취소'); } catch (_) { return origDinDel.apply(this, arguments); }
    if (!ok) return;
    const els = [...document.querySelectorAll(`.dinner-banner[onclick*="openDinnerModal(${id})"]`)];
    const tr = document.querySelector(`[data-twk-dinner-del="${id}"]`); if (tr) els.push(tr.closest('.twk-dinner-row') || tr);
    try { const d = (window.DINNERS || DINNERS).find(x => x.id === id); if (d && d.year === curYear && d.month - 1 === cur) document.querySelectorAll('.cal:not(.cal-ghost) .cell.dinner').forEach(c => { const dn = c.querySelector('.dn'); if (dn && +dn.textContent.trim() === d.day) { const t = c.querySelector('.dinner-tag'); if (t) els.push(t); } }); } catch (_) { }
    const rects = els.map(e => e.getBoundingClientRect()); const imgs = HIC ? await snapMany(els) : null;
    const sc = window.showConfirm; window.showConfirm = async () => true; let pr; try { pr = origDinDel.call(this, id); } finally { window.showConfirm = sc; }
    const mv = [...document.querySelectorAll('.main-col .tabs-wrap,.main-col .cal:not(.cal-ghost)')].map(e => [e, e.getBoundingClientRect().top]);
    setTimeout(() => mv.forEach(([e, t0]) => { if (!e.isConnected) return; const dy = t0 - e.getBoundingClientRect().top; if (Math.abs(dy) > 1) anim(e, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { ms: S_POP.ms, e: S_POP.e, delay: 120 }); }), 0);
    els.forEach((e, i) => { const r = rects[i]; if (!r.width) return; if (imgs && imgs[i]) pixelBurst(r, imgs[i], null); else dust(r, e, false); });
    return pr;
  };
  if (typeof origRoll === 'function') window.rollDice = function () { return ON ? rollHere() : origRoll.apply(this, arguments); };
  const origDinRoll = window.rollDinnerDice;
  if (typeof origDinRoll === 'function') window.rollDinnerDice = function () {
    if (!ON) return origDinRoll.apply(this, arguments);
    const list = document.getElementById('dinnerList'); const rows = list ? [...list.querySelectorAll('.erow')] : []; if (rows.length < 2) return;
    const btn = document.getElementById('dinnerDiceBtn'); if (btn) { if (btn.disabled) return; btn.disabled = true; }
    deck(rows, Math.floor(Math.random() * rows.length), () => { if (btn) btn.disabled = false; });
  };

  /* ---------- 비교 스위치 + 날씨 미리보기 ---------- */
  const swCss = `
  .lgfx-sw{position:fixed;left:14px;bottom:14px;z-index:99999;display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;font:600 12.5px/1 system-ui,sans-serif;max-width:calc(100vw - 28px);overflow-x:auto;scrollbar-width:none;
    background:color-mix(in oklch,var(--surface-solid,#fff) 72%,transparent);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.08),inset 0 1px 0 rgba(255,255,255,.8),0 10px 28px -12px rgba(0,0,0,.35);color:var(--text,#222);transition:opacity .2s}
  .lgfx-sw::-webkit-scrollbar{display:none}
  .lgfx-sw button{flex:none;font:inherit;color:inherit;border:0;background:transparent;border-radius:999px;padding:9px 11px;cursor:pointer;min-height:36px}
  .lgfx-sw button[aria-pressed="true"]{background:color-mix(in oklch,var(--surface-solid,#fff) 94%,transparent);color:var(--accent,#d0603c);box-shadow:0 2px 8px -2px rgba(0,0,0,.18),inset 0 1px 0 #fff}
  [data-theme="dark"] .lgfx-sw button[aria-pressed="true"]{background:rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)}
  .lgfx-sw i{flex:none;width:1px;height:18px;margin:0 4px;background:color-mix(in oklch,var(--text,#222) 15%,transparent)}
  .lgfx-sw:not(.on) .wxg{display:none}
  body:has(.backdrop) .lgfx-sw{opacity:0;pointer-events:none}
  @media (max-width:720px){.lgfx-sw{left:14px;right:14px;bottom:calc(10px + env(safe-area-inset-bottom))}}
  @media (prefers-reduced-transparency: reduce),(prefers-contrast: more){.lgac{background:var(--surface-solid,#fff)}.lgfx .lg-shine{display:none}}`;

  function sw() {
    const b = document.createElement('div'); b.className = 'lgfx-sw on'; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', '시안 비교와 날씨 미리보기');
    const W8 = [['live', '날씨 실시간'], ['clear', '맑음'], ['cloudy', '흐림'], ['rain', '비'], ['snow', '눈']], T8 = [['live', '시간 실시간'], ['day', '아침·낮'], ['dusk', '저녁'], ['night', '밤']];
    b.innerHTML = '<button type="button" data-v="0" aria-pressed="false">지금</button><button type="button" data-v="1" aria-pressed="true">효과 얹은 시안</button>' +
      '<i class="wxg"></i>' + T8.map(([k, n]) => `<button type="button" class="wxg" data-ph="${k}" aria-pressed="${k === 'live'}">${n}</button>`).join('') +
      '<i class="wxg"></i>' + W8.map(([k, n]) => `<button type="button" class="wxg" data-wx="${k}" aria-pressed="${k === 'live'}">${n}</button>`).join('');
    b.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.v) { setOn(t.dataset.v === '1'); return; }
      const isPh = 'ph' in t.dataset, k = isPh ? t.dataset.ph : t.dataset.wx; // 시간대와 날씨는 따로 고른다 (아침 눈, 밤 비 등)
      b.querySelectorAll(isPh ? '[data-ph]' : '[data-wx]').forEach(x => x.setAttribute('aria-pressed', x === t ? 'true' : 'false'));
      const P0 = Object.assign({}, PREVIEW || {}); if (isPh) { if (k === 'live') delete P0.phase; else P0.phase = k; } else { if (k === 'live') delete P0.kind; else P0.kind = k; }
      PREVIEW = P0.phase || P0.kind ? P0 : null;
      applyWx();
    });
    document.body.appendChild(b);
  }
  function setOn(v, keep) {
    v = !!v; if (keep !== false) ls.set('gtl-fx', v ? '1' : '0');
    if (v === ON && (v ? root.classList.contains('lgfx') : true)) { syncUI(); return; }
    ON = v; root.classList.toggle('lgfx', v);
    if (!v) { release(); for (const h of [...hosts]) { h.classList.remove('lg-host', 'lg-pile', 'lg-rel'); h.querySelector(':scope>.lg-caus')?.remove(); h.querySelector(':scope>.lg-shine')?.remove(); lensDrop(h); } hosts.clear(); rectC.clear(); sky.stop(); chip(); fxw.set('clear'); }
    else { scan(document.body); sky.start(); applyWx(); if (!LIVE) fetchLive(); }
    syncUI();
  }
  function setWx(v) { WXON = !!v; ls.set('gtl-fx-wx', WXON ? '1' : '0'); if (ON) fxw.set(WXON ? W.kind : 'clear'); syncUI(); }
  function syncUI() {
    const b = document.querySelector('.lgfx-sw'); if (b) { b.classList.toggle('on', ON); b.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', String((x.dataset.v === '1') === ON))); }
    document.querySelectorAll('.lgopt').forEach(x => { const on = x.dataset.lgopt === 'fx' ? ON : WXON; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); if (x.dataset.lgopt === 'wx') x.disabled = !ON; });
  }
  /* 설정 패널에 '효과' 항목 — 앱이 패널을 다시 그릴 때마다 다시 붙인다 */
  function settingsSection() {
    const body = document.querySelector('.twk-panel .twk-body'); if (!body || body.querySelector('.lgfx-set')) return;
    const sec = document.createElement('div'); sec.className = 'twk-section lgfx-set';
    sec.innerHTML = '<div class="twk-section-title">효과</div><div class="twk-pair">' +
      '<button class="twk-btn-line lgopt" type="button" data-lgopt="fx" title="끄면 기본 화면으로 (이 기기에만 저장)"><i class="ti ti-bolt"></i>유리·날씨<span class="twk-switch"></span></button>' +
      '<button class="twk-btn-line lgopt" type="button" data-lgopt="wx" title="화면에 비·눈 맺힘"><i class="ti ti-cloud"></i>비·눈 맺힘<span class="twk-switch"></span></button></div>';
    sec.addEventListener('click', e => { const t = e.target.closest('.lgopt'); if (!t || t.disabled) return; e.stopPropagation(); if (t.dataset.lgopt === 'fx') setOn(!ON); else setWx(!WXON); });
    const pal = [...body.querySelectorAll('.twk-section')].find(x => /팔레트/.test(x.textContent.slice(0, 20)));
    body.insertBefore(sec, pal || null); syncUI();
  }
  // 화면 전체 변경 감시는 하나로 — 삭제 뒤 줄 메우기 · 달 넘김 물결 · 설정 창 '효과' 칸 끼우기
  new MutationObserver(() => {
    if (DEL.snap && !flipRaf) flipRaf = requestAnimationFrame(() => { flipRaf = 0; flip(); });
    if (!monRaf) monRaf = requestAnimationFrame(monthIn);
    if (document.querySelector('.twk-panel .twk-body:not(:has(.lgfx-set))')) settingsSection();
  }).observe(document.body, { childList: true, subtree: true });
  const optCss = `
  .lgopt .twk-switch{margin-left:auto}
  .lgopt.on .twk-switch{background:var(--accent)}
  .lgopt.on .twk-switch::after{transform:translateX(12px)}
  .lgopt .twk-switch::after{transition:transform .25s var(--ease-pop)}
  .lgopt[disabled]{opacity:.45;cursor:default}`;
  st.textContent = css + ACCSS + swCss + optCss + rlCss;
  const PREVIEW_UI = /[?&]fxpreview\b/.test(location.search); // 시간·날씨 미리보기 버튼은 ?fxpreview 일 때만 (실제 화면은 서울 실시간)
  const boot = () => { if (PREVIEW_UI && !document.querySelector('.lgfx-sw')) sw(); syncUI(); if (!ON) return; scan(document.body); sky.start(); applyWx(); fetchLive(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.glassfx = { setOn, setWx, preview: k => { PREVIEW = k; applyWx(); } };
})();
