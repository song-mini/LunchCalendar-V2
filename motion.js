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
   - 해 넘김: 연도가 바뀌는 달 이동(12월↔1월, 연도 화살표)에서만 달력 한 장이 왼쪽을 축으로 휘며 넘어감 (유리 칸 그대로)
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
      if(y0 !== curYear && !still()) turnPage(g, curYear > y0 ? 1 : -1, sx);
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

  /* ---------- 해 넘김: 해가 바뀌면 달력 한 장이 왼쪽 제본을 축으로 살짝 휘며 넘어간다 ----------
     따로 종이를 만들지 않고 유리 칸을 그대로 쓴다. 일곱 열이 휘어진 한 장처럼 이어져서 바깥쪽 열이 먼저 들리고 안쪽이 따라온다.
     밑에 깔린 달은 장이 지나간 자리까지만 보여 두 달이 겹쳐 보이지 않는다. 이전 해로 가면 같은 움직임을 거꾸로 — 넘어갔던 장이 되돌아와 덮인다. */
  function turnPage(g, dir, sx){
    const ghost = document.querySelector('.cal-ghost');
    if(!g || !ghost || !ghost.offsetWidth) return;
    if(g._turnStop) g._turnStop();
    ghost._curl = true; g._turning = true;
    g.classList.remove('flip-next', 'flip-prev');
    ghost.style.animation = 'none'; ghost.style.zIndex = dir > 0 ? '2' : '';
    const T = 900, N = 26, page = dir > 0 ? ghost : g, under = dir > 0 ? g : ghost, anims = [], shades = [];
    const W = page.offsetWidth, H = page.offsetHeight, cx = W / 2, cy = H / 2, P = Math.max(1400, W * 3.4);
    const items = [...page.children].filter(c => c.offsetWidth), ox = g === page ? g.offsetLeft : 0, oy = g === page ? g.offsetTop : 0;
    // 칸의 자리 (달력 왼쪽 위 기준) → 열
    const at = items.map(c => ({ c, x: c.offsetLeft, y: c.offsetTop }));
    if(getComputedStyle(page).position === 'static') at.forEach(o => { o.x -= ox; o.y -= oy; });
    const xs = [...new Set(at.map(o => Math.round(o.x)))].sort((a, b) => a - b);
    const smooth = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
    // 시각마다 각 열의 각도와 이어진 자리를 미리 셈해 둔다
    const frames = Array.from({ length: N + 1 }, (_, i) => {
      const e = 1 - Math.pow(1 - i / N, 1.7), p = dir > 0 ? e : 1 - e, cols = [];   // 바로 움직이기 시작해 끝에서 가라앉는다
      let X = 0, Z = 0, edge = 0;
      xs.forEach((x, k) => {
        const lead = 1 - (k + 1) / xs.length, th = Math.PI / 2 * smooth(p * 1.34 - .34 * lead), w = (k + 1 < xs.length ? xs[k + 1] : W) - x;
        cols.push({ X, Z, th });
        X += w * Math.cos(th); Z += w * Math.sin(th);
        edge = Math.max(edge, cx + (X - cx) * P / (P - Z));
      });
      return { cols, edge };
    });
    const opt = { duration: T, easing: 'linear', fill: 'both' };
    at.forEach(o => {
      const k = xs.indexOf(Math.round(o.x)); if(k < 0) return;
      const dow = o.c.classList.contains('dow');
      o.c.style.transformOrigin = (cx - o.x) + 'px ' + (cy - o.y) + 'px';
      anims.push(o.c.animate(frames.map(f => { const q = f.cols[k]; return {
        transform: 'perspective(' + P + 'px) translate3d(' + (q.X - cx).toFixed(2) + 'px,0,' + q.Z.toFixed(2) + 'px) rotateY(' + (-q.th * 180 / Math.PI).toFixed(2) + 'deg) translateX(' + (cx - o.x).toFixed(2) + 'px)',
        opacity: dow ? Math.pow(Math.cos(q.th), 5) : smooth((Math.cos(q.th) - .04) / .4) }; }), opt));   // 요일 글자는 위 월 선택 줄에 겹치기 전에 먼저 흐려진다
      if(!o.c.classList.contains('cell') || o.c.classList.contains('empty')) return;
      // 들릴수록 그늘이 진다
      const sh = document.createElement('span'); sh.setAttribute('aria-hidden', 'true');
      sh.style.cssText = 'position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(90deg,rgba(24,34,58,.26),rgba(24,34,58,.08))';
      o.c.append(sh); shades.push(sh);
      anims.push(sh.animate(frames.map(f => ({ opacity: Math.sin(f.cols[k].th) })), opt));
    });
    const M = 40;   // 칸 그림자·왕관이 잘리지 않게 바깥 여유
    anims.push(under.animate(frames.map(f => ({ clipPath: 'inset(-' + M + 'px -' + M + 'px -' + M + 'px ' + (f.edge >= W - .5 ? W + M : f.edge < 1 ? -M : f.edge).toFixed(1) + 'px)' })), opt));
    if(sx) anims.push(ghost.animate([{ transform: 'translateX(' + sx + 'px)' }, { transform: 'none' }], { duration: 200, easing: GTL_EASE.out }));
    let live = true;
    const stop = g._turnStop = () => {
      if(!live) return; live = false; g._turning = false; g._turnStop = null;
      anims.forEach(a => a.cancel()); shades.forEach(e => e.remove()); at.forEach(o => { o.c.style.transformOrigin = ''; }); ghost.remove();
    };
    anims[0].onfinish = stop; setTimeout(stop, T + 200);
    // 폰은 위쪽 오늘 카드 높이가 바뀌며 달력이 움직인다 — 지난 장도 새 달력 자리를 따라간다
    const follow = () => {
      if(!live) return; if(!ghost.isConnected) return stop();
      const d = g.getBoundingClientRect().top - ghost.getBoundingClientRect().top;
      if(Math.abs(d) > .3) ghost.style.top = parseFloat(ghost.style.top) + d + 'px';
      requestAnimationFrame(follow);
    };
    follow();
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
