/* =================================================================
   motion.js — 달력 연출 (fx.js 바로 뒤에서 읽힘, 없어도 앱은 동작)
   참고: lemo-opuscar(MIT) 데모들의 움직임 문법을 웹 UI 에 옮김.
   - 공동 휴무: 달을 열면 휴무 칸에 셔터가 드르륵 내려왔다 걷히고, '휴무' 팻말이 핀에 매달려 흔들리다 멈춤 (shadow-puppet 감쇠 진자)
   - 월 글자 솟음: 달을 넘기면 새 달 글자가 잘린 틀 안에서 아래로부터 올라옴 (swiss-motion)
   - 공휴일 색연필: 달을 열면 공휴일 칸이 왼→오 거친 앞면으로 칠해짐 (colored-pencil)
   - 저녁 불: 저녁·밤이 되면 칸마다 은은한 불이 오늘 칸부터 차례로 켜짐 (paper-lantern)
   - 후보 톡: 새 후보 칩이 0.6배에서 살짝 넘치며 커지고 링이 퍼짐 (transit-map 정거장)
   - 회식 태그 착지: 새 회식 태그가 위에서 내려앉으며 그림자가 또렷해지고 링 (transit-map 환승역)
   - 새해: 1월 첫 주에 처음 열면 연도 숫자가 작년에서 올해로 한 번 굴러 넘어감
   - 회식 배너 펼침: 점 → 가는 선 → 양쪽으로 열림 → 글자 솟음 (art-deco)
   - D-day 맞춤: 숫자가 오른쪽부터 한 자리씩 자리를 잡음 (hologram-hud rolling value)
   - 하늘 수채 번짐: 날씨·시간대가 바뀌면 예전 하늘이 물결 앞면으로 번지며 걷힘 (watercolor) — fx.js 가 부름
   - 종이 넘김: 연도가 바뀌는 달 이동(12월↔1월, 연도 화살표)에서만 지난 달력이 종이처럼 모서리부터 말려 넘어감
   - 투표 물결: 투표하면 그 줄의 유리가 누른 자리에서부터 한 번 출렁임 (효과 켜짐일 때)
   팔레트·다크 스퀴지와 네온 점등은 index.html switchTheme / _squeegee 에 있다.
   움직임 줄이기면 모두 건너뛴다(동그라미·불은 정지 상태로만).
   ================================================================= */
(function motion(){
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => RM.matches;
  const root = document.documentElement;

  const css = `
  .mo-clip{display:inline-block;overflow:hidden;vertical-align:bottom;line-height:inherit}
  .mo-clip>span{display:inline-block}
  .mo-paint{position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:-1}
  /* 저녁 불 — 칸 아래쪽에서 번지는 따뜻한 빛. 켜질 땐 오늘 칸에서 먼 칸일수록 늦게 */
  .cell:not(.empty):not(.skeleton)::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;
    background:radial-gradient(120% 70% at 50% 108%,rgba(255,184,108,.26),rgba(255,184,108,0) 70%);
    box-shadow:inset 0 0 0 1px rgba(255,196,130,.18),inset 0 -10px 24px -14px rgba(255,170,90,.45);
    transition:opacity .9s ease calc(var(--ripple,0) * 110ms)}
  .lg-eve .cell:not(.empty):not(.skeleton)::after{opacity:1}
  [data-theme="dark"] .lg-eve .cell:not(.empty):not(.skeleton)::after{opacity:.8}
  /* 다크 모드로 바꾸면 오늘 칸·왕관이 형광등처럼 틱틱 켜진다 */
  .mo-neon .cell.today,.mo-neon .chip-crown,.mo-neon .today-leader .rank,.mo-neon .erow.winner .erank{animation:moNeon .75s linear both}
  @keyframes moNeon{
    0%{filter:brightness(.55)} 7%{filter:brightness(1.7) drop-shadow(0 0 7px var(--accent))} 15%{filter:brightness(.55)}
    22%{filter:brightness(1.25) drop-shadow(0 0 5px var(--accent))} 30%{filter:brightness(.6)}
    45%{filter:brightness(1.35) drop-shadow(0 0 8px var(--accent))} 100%{filter:none}}
  @media (prefers-reduced-motion: reduce){.cell::after{transition:none!important}.mo-neon *{animation:none!important}}`;
  const st = document.createElement('style'); st.id = 'motion-css'; st.textContent = css; document.head.appendChild(st);

  /* ---------- 공통 ---------- */
  const mkey = () => curYear + '-' + cur;
  let lastKey = '';
  const hash = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
  const SPRING_OUT = GTL_EASE.pop;
  const sonar = (el, c) => { if(window._sonar && el && el.isConnected) window._sonar(el, c || 'var(--accent)', 1); };

  /* ---------- 3. 공휴일 색연필 ---------- */
  function paintHolidays(g, skip){
    if(still()) return;
    let i = 0;
    g.querySelectorAll('.cell.hol:not(.today)').forEach(cell => {
      if(skip && skip.has(cell.dataset.dn)) return;  // 이미 칠해져 있던 칸 (공휴일 정보가 늦게 오면 그때 새로 생긴 칸만)
      const cs = getComputedStyle(cell), bg = cs.getPropertyValue('--hol-bg').trim(), bd = cs.getPropertyValue('--hol-bd').trim();
      if(!bg) return;
      const W = cell.offsetWidth, H = cell.offsetHeight; if(!W) return;
      const layer = document.createElement('span'); layer.className = 'mo-paint'; layer.setAttribute('aria-hidden', 'true');
      layer.style.background = 'repeating-linear-gradient(118deg, ' + bd + ' 0 1.2px, transparent 1.2px 4px), ' + bg;
      cell.style.isolation = 'isolate'; cell.style.setProperty('--hol-bg', 'transparent');
      cell.prepend(layer);
      // 거친 앞면: 줄마다 조금씩 들쭉날쭉 (12점), 0→1 로 같은 모양이 왼→오로 지나감
      const n = 12, jag = Array.from({ length: n + 1 }, (_, k) => (hash(k * 7.3 + +cell.dataset.dn) - .5) * 14);
      const poly = x => 'polygon(0 0, ' + jag.map((j, k) => (x + j).toFixed(1) + 'px ' + (k / n * 100).toFixed(1) + '%').join(', ') + ', 0 100%)';
      const delay = 300 + i++ * 140;
      layer.animate([{ clipPath: poly(-16) }, { clipPath: poly(W + 16) }], { duration: 560, delay, easing: GTL_EASE.io, fill: 'both' });
      // 다 칠하면 결이 가라앉아 원래 칸 색만 남는다
      const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: delay + 560, fill: 'forwards' });
      const end = () => { cell.style.removeProperty('--hol-bg'); cell.style.removeProperty('isolation'); layer.remove(); };
      setTimeout(() => cell.style.removeProperty('--hol-bg'), delay + 560);  // 칠이 끝나면 진짜 배경을 돌려놓고 결만 서서히
      fade.onfinish = fade.oncancel = end;
    });
  }

  /* ---------- 공동 휴무: 셔터 + 흔들리는 팻말 ---------- */
  function closeShop(g){
    if(still()) return;
    g.querySelectorAll('.cell.off').forEach(cell => {
      const cs = getComputedStyle(cell), bd = cs.getPropertyValue('--off-bd').trim() || 'rgba(0,0,0,.15)', bg = cs.getPropertyValue('--off-bg').trim() || 'rgba(0,0,0,.05)';
      const sh = document.createElement('span'); sh.className = 'mo-paint'; sh.setAttribute('aria-hidden', 'true');
      // 가로 살이 촘촘한 셔터 — 위에서 내려와 잠깐 머물렀다가 위로 말려 올라가며 걷힘
      sh.style.background = 'repeating-linear-gradient(180deg, ' + bg + ' 0 5px, ' + bd + ' 5px 6px), ' + bg;
      sh.style.boxShadow = 'inset 0 -2px 0 ' + bd;
      cell.style.isolation = 'isolate'; cell.prepend(sh);
      const a = sh.animate([
        { clipPath: 'inset(0 0 100% 0)', opacity: 1 },
        { clipPath: 'inset(0 0 0% 0)', opacity: 1, offset: .42 },
        { clipPath: 'inset(0 0 0% 0)', opacity: 1, offset: .62 },
        { clipPath: 'inset(0 0 0% 0)', opacity: 0 }
      ], { duration: 1500, delay: 320, easing: GTL_EASE.io, fill: 'both' });
      a.onfinish = a.oncancel = () => { sh.remove(); cell.style.removeProperty('isolation'); };
      // 팻말: 위쪽 가운데 핀을 축으로 감쇠 진자처럼 흔들리다 멈춤
      const tag = cell.querySelector('.off-tag'); if(!tag) return;
      tag.style.transformOrigin = '50% -6px';
      const kf = []; for(let i = 0; i <= 24; i++){ const t = i / 24; kf.push({ transform: 'rotate(' + (16 * Math.exp(-4.2 * t) * Math.cos(t * 14)).toFixed(2) + 'deg)' }); }
      kf[0].opacity = 0; kf[1].opacity = 1;
      tag.animate(kf, { duration: 1300, delay: 620, easing: 'linear', fill: 'backwards' });
    });
  }

  /* ---------- 5·7. 새 후보 톡 · 새 회식 태그 착지 ---------- */
  function snapCells(g){
    const chips = new Set(), dinners = new Set(), hols = new Set();
    g.querySelectorAll('.cell.hol[data-dn]').forEach(c => hols.add(c.dataset.dn));
    g.querySelectorAll('.chip[data-eid]').forEach(c => chips.add(c.dataset.eid));
    g.querySelectorAll('.cell[data-dn]').forEach(c => { if(c.querySelector('.dinner-tag')) dinners.add(c.dataset.dn); });
    return { chips, dinners, hols };
  }
  function popNew(g, s){
    if(still() || !s) return;
    g.querySelectorAll('.chip[data-eid]').forEach(c => {
      if(s.chips.has(c.dataset.eid)) return;
      if(!c.offsetWidth) c = c.closest('.cell').querySelector('.chip');  // 폰은 칸마다 아이콘 하나만 보인다
      c.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }],
        { duration: 300, easing: GTL_EASE.out });
      setTimeout(() => sonar(c), 140);
    });
    g.querySelectorAll('.cell[data-dn]').forEach(cell => {
      const t = cell.querySelector('.dinner-tag'); if(!t || s.dinners.has(cell.dataset.dn)) return;
      // 3배 크기로 위에서 떨어지며 흐린 그림자가 또렷해지고, 닿으면 살짝 눌렸다가 링
      t.animate([
        { transform: 'translateY(-34px) scale(2.4)', opacity: 0, filter: 'blur(3px) drop-shadow(0 18px 10px rgba(0,0,0,.25))' },
        { transform: 'translateY(-6px) scale(1.15)', opacity: 1, filter: 'blur(.5px) drop-shadow(0 6px 5px rgba(0,0,0,.2))', offset: .7 },
        { transform: 'translateY(0) scale(1.08, .9)', filter: 'none', offset: .85 },
        { transform: 'none', filter: 'none' }
      ], { duration: 460, easing: GTL_EASE.in });
      setTimeout(() => sonar(t), 330);
    });
  }

  /* ---------- render 감싸기 ---------- */
  const origRender = window.render;
  if(typeof origRender === 'function'){
    window.render = function(animate){
      const g = document.getElementById('calGrid');
      const sameMonth = lastKey === mkey();
      const s = g && sameMonth && !animate ? snapCells(g) : null;
      const r = origRender.apply(this, arguments);
      if(!g) return r;
      const fresh = !sameMonth || animate;
      if(typeof _loaded !== 'undefined' && !_loaded) return r;
      lastKey = mkey();
      if(fresh){ paintHolidays(g); closeShop(g); } else { popNew(g, s); if(s) paintHolidays(g, s.hols); }
      return r;
    };
  }

  /* ---------- 2. 달 넘길 때 새 달 글자 솟음 ---------- */
  function riseText(el, delay){
    if(!el || el.querySelector('.mo-clip')) return;
    const txt = el.textContent; if(!txt) return;
    el.textContent = '';
    const clip = document.createElement('span'); clip.className = 'mo-clip';
    const inner = document.createElement('span'); inner.textContent = txt;
    clip.appendChild(inner); el.appendChild(clip);
    inner.animate([{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 420, delay, easing: GTL_EASE.out, fill: 'both' });
  }
  const origSw = window.sw;
  if(typeof origSw === 'function'){
    window.sw = function(y, m){
      const before = mkey(), y0 = curYear, g = document.getElementById('calGrid'), sx = g && g._dragX || 0;
      const r = origSw.apply(this, arguments);
      if(y0 !== curYear && !still()) curlPage(g, curYear > y0 ? 1 : -1, sx);
      if(before !== mkey() && !still()){
        const wrap = document.getElementById('monthTabs');
        const idx = MONTHS.indexOf(cur);
        riseText(wrap && wrap.querySelector('.tab.active'), 90);
        const lit = wrap && wrap.querySelectorAll('.tab-lit .tab')[idx];
        riseText(lit, 90);
      }
      return r;
    };
  }

  /* ---------- 종이 넘김: 해가 바뀌면 지난 달력(.cal-ghost)이 아래 모서리부터 원통에 감기듯 말려 넘어간다 ----------
     종이를 접는 선 하나가 모서리에서 반대쪽으로 지나간다. 선 앞쪽은 복제본을 잘라 그대로 두고(clip-path),
     선을 넘은 부분은 반지름 R 원통을 따라 휘어 뒷면이 보이게 캔버스에 그린다. 모든 브라우저에서 같은 모양이다. */
  function curlPage(g, dir, sx){
    const ghost = document.querySelector('.cal-ghost');
    if(!g || !ghost || !ghost.offsetWidth) return;
    ghost._curl = true;
    g.classList.remove('flip-next', 'flip-prev');
    const dark = root.getAttribute('data-theme') === 'dark', PAD = 8, W = ghost.offsetWidth, H = ghost.offsetHeight;
    ghost.style.animation = 'none'; ghost.style.transform = 'none'; ghost.style.zIndex = '3';
    const paper = dark ? '#2a2a2e' : '#fbf9f4';
    ghost.style.background = paper; ghost.style.boxShadow = '0 0 0 ' + PAD + 'px ' + paper; ghost.style.borderRadius = '10px';
    ghost.animate([{ opacity: .0, transform: 'translateX(' + sx + 'px)' }, { opacity: 1, transform: 'none' }], { duration: sx ? 200 : 110, easing: 'ease-out' });
    const cells = [...ghost.querySelectorAll('.cell:not(.empty)')].map(c => [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]);
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:60';
    const dd = Math.min(2, devicePixelRatio || 1), VW = innerWidth, VH = innerHeight;
    cv.width = Math.round(VW * dd); cv.height = Math.round(VH * dd); document.body.appendChild(cv);
    const x = cv.getContext('2d'), page = [[-PAD, -PAD], [W + PAD, -PAD], [W + PAD, H + PAD], [-PAD, H + PAD]];
    const T = 1150, t0 = performance.now() + 60;
    let ok = true;
    const end = () => { ok = false; cv.remove(); ghost.remove(); };
    const step = now => {
      if(!ok) return;
      if(!ghost.isConnected) return end();   // 도중에 또 넘기면 앱이 복제본을 치운다
      const p = Math.min(1, Math.max(0, (now - t0) / T)), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const a = .62 - .46 * e, nx = Math.cos(a) * dir, ny = Math.sin(a);
      const dot = q => q[0] * nx + q[1] * ny, ds = page.map(dot), hi = Math.max(...ds), lo = Math.min(...ds);
      const R = Math.max(20, Math.min(62, W * .065)) * (.5 + .5 * Math.sin(Math.PI * Math.min(1, e + .12)));
      const s = hi - (hi - lo + R) * e;
      // 반평면으로 자르기: sg=1 이면 선 너머(d≥c), -1 이면 선 앞쪽만 남긴다
      const cut = (poly, c, sg) => { const out = [];
        poly.forEach((A, i) => { const B = poly[(i + 1) % poly.length], da = (dot(A) - c) * sg, db = (dot(B) - c) * sg;
          if(da >= 0) out.push(A);
          if((da > 0 && db < 0) || (da < 0 && db > 0)){ const k = da / (da - db); out.push([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]); } });
        return out; };
      // 종이 위 점 → 말린 뒤 화면 자리
      const bend = q => { const d = dot(q) - s; if(d <= 0) return q;
        const to = d < Math.PI * R ? R * Math.sin(d / R) : -(d - Math.PI * R);
        return [q[0] + nx * (to - d), q[1] + ny * (to - d)]; };
      const trace = poly => { x.beginPath(); let first = true;
        poly.forEach((A, i) => { const B = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 10));
          for(let k = 0; k < n; k++){ const q = bend([A[0] + (B[0] - A[0]) * k / n, A[1] + (B[1] - A[1]) * k / n]); first ? x.moveTo(q[0], q[1]) : x.lineTo(q[0], q[1]); first = false; } });
        x.closePath(); };
      const flat = cut(page, s, -1);
      ghost.style.clipPath = flat.length > 2 ? 'polygon(' + flat.map(q => q[0].toFixed(1) + 'px ' + q[1].toFixed(1) + 'px').join(',') + ')' : 'inset(50%)';
      // 폰은 위쪽 오늘 카드 높이가 바뀌며 달력이 움직인다 — 종이도 새 달력 자리를 따라간다
      const b = g.getBoundingClientRect(), gb = ghost.getBoundingClientRect();
      if(p > .2 || !sx) ghost.style.left = parseFloat(ghost.style.left) + b.left - gb.left + 'px';
      ghost.style.top = parseFloat(ghost.style.top) + b.top - gb.top + 'px';
      const fade = p > .72 ? 1 - (p - .72) / .28 : 1;
      x.setTransform(dd, 0, 0, dd, 0, 0); x.clearRect(0, 0, VW, VH);
      x.setTransform(dd, 0, 0, dd, b.left * dd, b.top * dd); x.globalAlpha = fade;
      const grad = (c0, c1, stops) => { const G = x.createLinearGradient(nx * c0, ny * c0, nx * c1, ny * c1); stops.forEach(([o, c]) => G.addColorStop(o, c)); return G; };
      const roll = cut(page, s, 1);
      if(roll.length > 2){
        // 말려 올라가는 앞면 (좁은 띠) → 그 위로 뒷면
        x.fillStyle = paper; trace(cut(roll, s + Math.PI * R / 2, -1)); x.fill();
        x.fillStyle = grad(s, s + R, [[0, 'rgba(0,0,0,0)'], [1, dark ? 'rgba(0,0,0,.4)' : 'rgba(60,50,40,.22)']]); x.fill();
        const back = cut(page, s + Math.PI * R / 2, 1);
        if(back.length > 2){
          x.save(); x.shadowColor = dark ? 'rgba(0,0,0,.6)' : 'rgba(40,34,28,.34)'; x.shadowBlur = R * .9 * dd; x.shadowOffsetX = dir * R * .12 * dd; x.shadowOffsetY = R * .22 * dd;
          x.fillStyle = dark ? '#36363b' : '#f3efe6'; trace(back); x.fill(); x.restore();
          // 얇은 종이라 앞면의 칸이 뒤에 희미하게 비친다
          x.fillStyle = dark ? 'rgba(255,255,255,.035)' : 'rgba(90,76,58,.055)';
          for(const [cx, cy, cw, ch] of cells){ const c = cut([[cx, cy], [cx + cw, cy], [cx + cw, cy + ch], [cx, cy + ch]], s + Math.PI * R / 2, 1); if(c.length > 2){ trace(c); x.fill(); } }
          // 원통 음영: 바깥 모서리는 어둡고 어깨는 빛을 받고, 접힌 자리는 살짝 그늘
          x.fillStyle = grad(s + R, s - R * 1.6, dark
            ? [[0, 'rgba(0,0,0,.45)'], [.16, 'rgba(255,255,255,.1)'], [.36, 'rgba(0,0,0,.12)'], [.7, 'rgba(0,0,0,.05)'], [1, 'rgba(0,0,0,0)']]
            : [[0, 'rgba(80,66,50,.34)'], [.16, 'rgba(255,255,255,.85)'], [.38, 'rgba(80,66,50,.12)'], [.7, 'rgba(80,66,50,.05)'], [1, 'rgba(80,66,50,0)']]);
          trace(back); x.fill();
        }
      }
      if(p < 1) requestAnimationFrame(step); else end();
    };
    requestAnimationFrame(step);
  }

  /* ---------- 투표 물결: 누른 자리에서 물결 고리가 퍼지며 그 줄의 유리가 한 번 출렁인다 ----------
     고리 모양 변위 지도(feImage)를 키워 가며 feDisplacementMap 의 세기를 줄인다. 실시간 알림으로 줄이 다시 그려져도 이어지게 매 프레임 줄을 다시 찾는다.
     HTML 에 SVG 변위 필터를 못 쓰는 브라우저(사파리)는 빛 고리만 보인다. */
  const canWarp = /Firefox|Chrome\//.test(navigator.userAgent);
  let waveF = null;
  function waveFilter(){
    if(waveF) return waveF;
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const q = c.getContext('2d'), im = q.createImageData(S, S);
    for(let i = 0; i < S * S; i++){
      const dx = (i % S + .5) / S * 2 - 1, dy = ((i / S | 0) + .5) / S * 2 - 1, d = Math.hypot(dx, dy) || 1e-6;
      // 바깥쪽 60% 에 마루 하나 반 — 양 끝은 0 으로 모인다
      const k = d > .4 && d < 1 ? Math.sin((d - .4) / .6 * Math.PI * 3) * Math.sin((d - .4) / .6 * Math.PI) : 0;
      im.data[i * 4] = 128 + 127 * k * dx / d; im.data[i * 4 + 1] = 128 + 127 * k * dy / d; im.data[i * 4 + 2] = 128; im.data[i * 4 + 3] = 255;
    }
    q.putImageData(im, 0, 0);
    const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    box.innerHTML = '<svg width="0" height="0"><filter id="mo-wave" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="-2%" y="-10%" width="104%" height="120%">' +
      '<feFlood flood-color="rgb(128,128,128)" result="n"/><feImage href="' + c.toDataURL() + '" preserveAspectRatio="none" result="m"/>' +
      '<feMerge result="map"><feMergeNode in="n"/><feMergeNode in="m"/></feMerge>' +
      '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="0"/></filter></svg>';
    document.body.appendChild(box);
    return waveF = { img: box.querySelector('feImage'), disp: box.querySelector('feDisplacementMap') };
  }
  let waveRun = null;
  window._voteWave = function(id, btn){
    const row0 = btn && btn.closest('.erow');
    if(still() || !row0 || !root.classList.contains('lgfx')) return;
    if(waveRun) waveRun.stop();
    const r0 = row0.getBoundingClientRect(), b = btn.getBoundingClientRect(), ox = b.left + b.width / 2 - r0.left, oy = b.top + b.height / 2 - r0.top;
    const F = canWarp ? waveFilter() : null, T = 900, t0 = performance.now(), reach = Math.max(ox, r0.width - ox) * 1.25;
    const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:fixed;overflow:hidden;pointer-events:none;z-index:9000;border-radius:' + getComputedStyle(row0).borderRadius;
    const ring = document.createElement('i'); ring.style.cssText = 'position:absolute;border-radius:50%;background:radial-gradient(closest-side,transparent 58%,color-mix(in srgb,var(--accent) 9%,transparent) 72%,rgba(255,255,255,.6) 82%,color-mix(in srgb,var(--accent) 7%,transparent) 90%,transparent)';
    box.append(ring); document.body.append(box);
    let row = null, alive = true;
    const run = waveRun = { stop(){ alive = false; if(row) row.style.filter = ''; box.remove(); if(waveRun === run) waveRun = null; } };
    const step = now => {
      if(!alive) return;
      const p = Math.min(1, (now - t0) / T), cur = document.querySelector('#mw .erow[data-eid="' + id + '"]');
      if(!cur || p >= 1) return run.stop();
      const R = 18 + reach * (1 - Math.pow(1 - p, 2)), r = cur.getBoundingClientRect();
      if(F){
        F.img.setAttribute('x', ox - R); F.img.setAttribute('y', oy - R); F.img.setAttribute('width', R * 2); F.img.setAttribute('height', R * 2);
        F.disp.setAttribute('scale', (26 * Math.pow(1 - p, 1.4)).toFixed(2));
        if(row !== cur){ if(row) row.style.filter = ''; cur.style.filter = 'url(#mo-wave)'; }
      }
      row = cur;
      box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
      const l = cur.parentElement.getBoundingClientRect();   // 목록 밖으로 가려진 줄이면 빛도 같이 가려지게
      box.style.clipPath = 'inset(' + Math.max(0, l.top - r.top) + 'px 0 ' + Math.max(0, r.bottom - l.bottom) + 'px)';
      ring.style.left = ox - R + 'px'; ring.style.top = oy - R + 'px'; ring.style.width = ring.style.height = R * 2 + 'px'; ring.style.opacity = Math.pow(1 - p, 1.2);
      requestAnimationFrame(step);
    };
    step(t0);
  };
  if(canWarp) (window.requestIdleCallback || setTimeout)(() => waveFilter());   // 지도를 미리 만들어 첫 투표부터 보이게

  /* ---------- 새해: 1월 첫 주에 처음 열면 연도가 작년에서 올해로 한 번 굴러 넘어간다 (기기마다 한 해 한 번) ---------- */
  const NY_KEY = 'gtl-ny';
  let nyFrom = (() => {
    const t = new Date(), y = t.getFullYear();
    if(still() || t.getMonth() !== 0 || t.getDate() > 7 || !YEARS.includes(y)) return 0;
    try { return localStorage.getItem(NY_KEY) === String(y) ? 0 : y - 1; } catch(_){ return 0; }
  })();
  let nyT0 = 0;
  // 연도가 보이는 곳 — PC 는 연도 글자, 폰은 '2027년 1월' 버튼
  const yearNode = () => {
    const el = [...document.querySelectorAll('#monthTabs .year-label, #monthTabs .ym-toggle')].find(e => e.offsetWidth);
    const tn = el && el.firstChild;
    return tn && tn.nodeType === 3 && tn.nodeValue.startsWith(String(nyFrom + 1)) ? tn : null;
  };
  function rollYear(tn, at){   // at: 연출이 시작된 뒤 지난 시간 — 도중에 탭이 다시 그려져도 이어서 굴러간다
    const a = String(nyFrom), b = String(nyFrom + 1), box = document.createElement('span');
    [...b].forEach((c, i) => {
      if(a[i] === c){ box.append(c); return; }
      const clip = document.createElement('span'); clip.className = 'mo-clip'; clip.style.position = 'relative';
      const nw = document.createElement('span'), old = document.createElement('span');
      nw.textContent = c; old.textContent = a[i]; old.setAttribute('aria-hidden', 'true');
      old.style.cssText = 'position:absolute;left:0;top:0';
      clip.append(nw, old); box.append(clip);
      const o = { duration: 900, delay: 1100, easing: GTL_EASE.io, fill: 'both' };
      nw.animate([{ transform: 'translateY(105%)' }, { transform: 'none' }], o).currentTime = at;
      const out = old.animate([{ transform: 'none' }, { transform: 'translateY(-105%)' }], o);
      out.currentTime = at;
      out.onfinish = () => old.remove();
    });
    box.append(tn.nodeValue.slice(b.length));   // '년 1월'도 한 덩어리로 — 폰 버튼은 flex 라 나누면 사이가 벌어진다
    tn.replaceWith(box);
  }
  const origTabs = window.renderTabs;
  if(nyFrom && typeof origTabs === 'function'){
    window.renderTabs = function(){
      const r = origTabs.apply(this, arguments);
      if(!nyFrom || curYear !== nyFrom + 1) return r;
      const tn = yearNode(); if(!tn) return r;
      if(typeof _loaded !== 'undefined' && !_loaded){ tn.nodeValue = nyFrom + tn.nodeValue.slice(4); return r; }  // 불러오는 동안은 작년 숫자로
      if(!nyT0){ nyT0 = performance.now(); try { localStorage.setItem(NY_KEY, String(nyFrom + 1)); } catch(_){} }
      const at = performance.now() - nyT0;
      if(at < 2000) rollYear(tn, at); else nyFrom = 0;
      return r;
    };
  }

  /* ---------- 8·9. 회식 배너 펼침 · D-day 맞춤 ---------- */
  function unfold(b){
    if(still() || !b || typeof b.animate !== 'function') return;
    const h = b.offsetHeight / 2;
    b.animate([
      { clipPath: 'inset(' + h + 'px 50% ' + h + 'px 50% round 999px)', opacity: .4 },
      { clipPath: 'inset(' + (h - 1) + 'px 0% ' + (h - 1) + 'px 0% round 999px)', opacity: 1, offset: .38 },
      { clipPath: 'inset(0px 0% 0px 0% round 28px)', opacity: 1 }
    ], { duration: 760, easing: GTL_EASE.io });
    [...b.children].forEach((c, i) => c.animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 380, delay: 420 + i * 70, easing: GTL_EASE.out, fill: 'both' }));
  }
  function lockDday(el, txt){
    if(still() || !el) return;
    const chars = [...txt], digits = chars.map(c => /\d/.test(c));
    if(!digits.some(Boolean)) return;
    let locked = chars.length; // 오른쪽부터 한 자리씩 잠긴다
    const tick = () => {
      if(!el.isConnected){ clearInterval(iv); return; }
      el.firstChild && el.firstChild.nodeType === 3 && (el.firstChild.nodeValue = chars.map((c, i) => i >= locked || !digits[i] ? c : String(Math.floor(Math.random() * 10))).join(''));
      if(locked <= 0){ clearInterval(iv); return; }
      locked--;
      while(locked > 0 && !digits[locked]) locked--;
    };
    const iv = setInterval(tick, 75); tick();
  }
  let lastDday = null, bannerShown = false;
  const origBanner = window.renderDinnerBanner;
  if(typeof origBanner === 'function'){
    window.renderDinnerBanner = function(){
      const r = origBanner.apply(this, arguments);
      const host = document.getElementById('dinnerBanner');
      const b = host && !host.hidden ? host.querySelector('.dinner-banner') : null;
      const dd = b && b.querySelector('.db-dday');
      if(b && !bannerShown) unfold(b);
      bannerShown = !!b;
      const t = dd ? dd.textContent : null;
      if(dd && t !== lastDday) lockDday(dd, t);
      lastDday = t;
      return r;
    };
  }

  /* ---------- 12. 하늘 수채 번짐 (fx.js 의 하늘이 바뀔 때 예전 하늘 사진을 이걸로 걷어 냄) ---------- */
  window._skyBleed = function(snap, done){
    const x = snap.getContext('2d'); if(!x) return false;
    const W = snap.width, H = snap.height, D = 2200, t0 = performance.now(), rows = 26, R = H / rows;
    const ph = Array.from({ length: rows + 1 }, (_, k) => hash(k * 3.1) * 6.28);
    const step = now => {
      if(!snap.isConnected) return done();
      const p = Math.min(1, (now - t0) / D), e = p * p * (3 - 2 * p);
      x.globalCompositeOperation = 'destination-out';
      for(let k = 0; k <= rows; k++){
        const y = k * R;
        // 물결 앞면: 위아래로 다른 위상으로 출렁이며 왼→오로 번져 나감 (위쪽이 조금 먼저)
        const fx = e * (W * 1.35) - W * .25 + Math.sin(k * .55 + ph[k] + p * 4) * W * .045 + (1 - k / rows) * W * .06;
        x.fillStyle = '#000'; x.fillRect(0, y - R, Math.max(0, fx - R * 1.4), R * 2.2);
        const gr = x.createRadialGradient(fx, y, 0, fx, y, R * 2.2);
        gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = gr; x.beginPath(); x.arc(fx, y, R * 2.2, 0, 7); x.fill();
      }
      if(p < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
    return true;
  };

  /* ---------- 11. 네온 점등 (index.html switchTheme 이 다크로 바뀐 뒤 부름) ---------- */
  window._neonOn = function(){
    if(still()) return;
    root.classList.remove('mo-neon'); void root.offsetWidth; root.classList.add('mo-neon');
    clearTimeout(window._neonT); window._neonT = setTimeout(() => root.classList.remove('mo-neon'), 850);
  };

  // 이미 그려져 있으면(부팅이 먼저 끝난 경우) 지금 달 기준을 잡아 둔다
  if(document.querySelector('#calGrid .cell')) lastKey = mkey();
})();
