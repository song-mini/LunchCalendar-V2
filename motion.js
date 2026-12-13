/* =================================================================
   motion.js — 달력 연출 (fx.js 바로 뒤에서 읽힘, 없어도 앱은 동작)
   참고: lemo-opuscar(MIT) 데모들의 움직임 문법을 웹 UI 에 옮김.
   - 펜 동그라미: 달을 열면 오늘·회식 날 숫자에 손으로 그린 동그라미 (whiteboard 획 속도)
   - 월 글자 솟음: 달을 넘기면 새 달 글자가 잘린 틀 안에서 아래로부터 올라옴 (swiss-motion)
   - 공휴일 색연필: 달을 열면 공휴일 칸이 왼→오 거친 앞면으로 칠해짐 (colored-pencil)
   - 저녁 불: 저녁·밤이 되면 칸마다 은은한 불이 오늘 칸부터 차례로 켜짐 (paper-lantern)
   - 후보 톡: 새 후보 칩이 0.6배에서 살짝 넘치며 커지고 링이 퍼짐 (transit-map 정거장)
   - 회식 태그 착지: 새 회식 태그가 위에서 내려앉으며 그림자가 또렷해지고 링 (transit-map 환승역)
   - 회식 배너 펼침: 점 → 가는 선 → 양쪽으로 열림 → 글자 솟음 (art-deco)
   - D-day 맞춤: 숫자가 오른쪽부터 한 자리씩 자리를 잡음 (hologram-hud rolling value)
   - 하늘 수채 번짐: 날씨·시간대가 바뀌면 예전 하늘이 물결 앞면으로 번지며 걷힘 (watercolor) — fx.js 가 부름
   팔레트·다크 스퀴지와 네온 점등은 index.html switchTheme / _squeegee 에 있다.
   움직임 줄이기면 모두 건너뛴다(동그라미·불은 정지 상태로만).
   ================================================================= */
(function motion(){
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => RM.matches;
  const root = document.documentElement;

  const css = `
  .mo-circle{position:absolute;pointer-events:none;overflow:visible;z-index:2}
  .mo-circle path{fill:none;stroke:var(--accent);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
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
  const SPRING_OUT = 'cubic-bezier(.34, 1.56, .64, 1)';
  const sonar = (el, c) => { if(window._sonar && el && el.isConnected) window._sonar(el, c || 'var(--accent)', 1); };

  /* ---------- 1. 펜 동그라미 ---------- */
  // 손으로 그린 원: 시작점을 살짝 넘겨 겹치게, 반지름은 천천히 흔들리게
  function circlePath(w, h, seed){
    const cx = w / 2, cy = h / 2, rx = w / 2 - 2, ry = h / 2 - 2, pts = [];
    const a0 = -2.1 + hash(seed) * .5, sweep = Math.PI * 2 + .55;
    for(let i = 0; i <= 40; i++){
      const u = i / 40, a = a0 + sweep * u;
      const wob = 1 + .045 * Math.sin(a * 2 + seed) + .03 * Math.sin(a * 3.7 + seed * 2) + u * .06;
      pts.push((cx + Math.cos(a) * rx * wob).toFixed(1) + ' ' + (cy + Math.sin(a) * ry * wob * (1 - u * .05)).toFixed(1));
    }
    return 'M' + pts.join(' L');
  }
  function drawCircles(g, animate){
    let i = 0;
    g.querySelectorAll('.cell[data-dn]').forEach(cell => {
      const isToday = cell.classList.contains('today'), hasDinner = !!cell.querySelector('.dinner-tag');
      if(!isToday && !hasDinner) return;
      const dn = cell.querySelector('.dn'); if(!dn || !dn.offsetWidth) return;
      // 숫자 글자 자체의 크기 (칸 안 위치) — .dn 상자는 글자보다 넓을 수 있다
      const rg = document.createRange(); rg.selectNodeContents(dn);
      const tr = rg.getBoundingClientRect(), cr = cell.getBoundingClientRect();
      if(!tr.width) return;
      const w = Math.max(tr.width, tr.height) + 14, h = tr.height + 10;
      const ox = tr.left - cr.left - cell.clientLeft + tr.width / 2, oy = tr.top - cr.top - cell.clientTop + tr.height / 2;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'mo-circle'); svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.style.left = (ox - w / 2) + 'px';
      svg.style.top = (oy - h / 2) + 'px';
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', circlePath(w, h, +cell.dataset.dn));
      svg.appendChild(p); cell.appendChild(svg);
      if(!animate || still()) return;
      const len = p.getTotalLength();
      p.style.strokeDasharray = len; p.style.strokeDashoffset = len;
      // 펜 속도: 천천히 → 빠르게 → 천천히 (u − sin(2πu)/2π × 0.8)
      const kf = []; for(let s = 0; s <= 16; s++){ const u = s / 16; const q = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI) * .8; kf.push({ strokeDashoffset: len * (1 - q) }); }
      p.animate(kf, { duration: 650, delay: 380 + i++ * 160, easing: 'linear', fill: 'both' });
    });
  }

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
      layer.animate([{ clipPath: poly(-16) }, { clipPath: poly(W + 16) }], { duration: 560, delay, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' });
      // 다 칠하면 결이 가라앉아 원래 칸 색만 남는다
      const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: delay + 560, fill: 'forwards' });
      const end = () => { cell.style.removeProperty('--hol-bg'); cell.style.removeProperty('isolation'); layer.remove(); };
      setTimeout(() => cell.style.removeProperty('--hol-bg'), delay + 560);  // 칠이 끝나면 진짜 배경을 돌려놓고 결만 서서히
      fade.onfinish = fade.oncancel = end;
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
      c.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)' });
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
      ], { duration: 460, easing: 'cubic-bezier(.55, 0, .7, .4)' });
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
      drawCircles(g, fresh);
      if(fresh) paintHolidays(g); else { popNew(g, s); if(s) paintHolidays(g, s.hols); }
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
    inner.animate([{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 420, delay, easing: 'cubic-bezier(.7, 0, .2, 1)', fill: 'both' });
  }
  const origSw = window.sw;
  if(typeof origSw === 'function'){
    window.sw = function(y, m){
      const before = mkey();
      const r = origSw.apply(this, arguments);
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

  /* ---------- 8·9. 회식 배너 펼침 · D-day 맞춤 ---------- */
  function unfold(b){
    if(still() || !b || typeof b.animate !== 'function') return;
    const h = b.offsetHeight / 2;
    b.animate([
      { clipPath: 'inset(' + h + 'px 50% ' + h + 'px 50% round 999px)', opacity: .4 },
      { clipPath: 'inset(' + (h - 1) + 'px 0% ' + (h - 1) + 'px 0% round 999px)', opacity: 1, offset: .38 },
      { clipPath: 'inset(0px 0% 0px 0% round 28px)', opacity: 1 }
    ], { duration: 760, easing: 'cubic-bezier(.65, 0, .25, 1)' });
    [...b.children].forEach((c, i) => c.animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 380, delay: 420 + i * 70, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' }));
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
