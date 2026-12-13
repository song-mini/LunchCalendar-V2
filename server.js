/**
 * 팀 GTL 캘린더 — 의존성 0개 Node 서버
 *
 *   GET /                  index.html (gzip + ETag)
 *   GET /polish.js         연출 스크립트 (gzip + ETag)
 *   GET /fx.js             효과 레이어 (gzip + ETag)
 *   GET /config.js         Supabase URL / anon key 를 브라우저에 주입
 *   GET /api/holidays/YYYY 공휴일 (KASI 특일 정보 프록시, 하루 캐시)
 *   GET /api/weather       서울 현재 날씨 (Open-Meteo → 실패 시 met.no, 10분 캐시)
 *   GET /healthz           정적 ok — Render 헬스체크 · 웨이크업 핑 대상 (supabase/keepalive.sql)
 *   GET /healthz/db        Supabase 1건 읽기 — 7일 무활동 일시중지 방지 (.github/workflows/supabase-keepalive.yml)
 *
 * 데이터 저장/실시간 동기화는 전부 브라우저 ↔ Supabase 가 직접 처리.
 */

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const zlib   = require('zlib');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;

const SUPABASE_URL      = process.env.SUPABASE_URL      || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const HOLIDAY_API_KEY   = process.env.HOLIDAY_API_KEY   || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('⚠️  환경 변수 SUPABASE_URL / SUPABASE_ANON_KEY 가 설정되지 않았습니다.');
  console.warn('    Render → Environment 에서 두 값을 추가해주세요.');
}
if (!HOLIDAY_API_KEY) {
  console.warn('ℹ️  환경 변수 HOLIDAY_API_KEY 가 비어 있어 공휴일 자동 조회가 비활성화됩니다.');
  console.warn('    공공데이터포털 "특일 정보" 서비스키를 Render 에 추가하면 자동 동기화됩니다.');
}

// 공공데이터포털 KASI 특일 정보 — getRestDeInfo (공휴일 정보 조회)
const HOLIDAY_API_URL = 'https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo';
const HOLIDAY_TTL_MS  = 24 * 60 * 60 * 1000;   // 1 day
const holidayCache    = new Map();              // year -> { fetchedAt, data }

// ── 서울 현재 날씨 (fx.js 하늘 배경용) ──────────────────────────
// 브라우저가 Open-Meteo 를 직접 못 부르는 환경(회사망·확장 프로그램 차단)에 대비해 서버가 대신 받는다.
// Open-Meteo 가 실패하면 met.no 로 한 번 더. 10분 캐시, 실패하면 마지막 성공값(최대 3시간)을 준다.
const SEOUL_LAT = 37.5665, SEOUL_LON = 126.978;
let wxCache = null; // { at, data }
let wxPending = null;
function wxKindFromWmo(c) {
  return c <= 1 ? 'clear' : c <= 48 ? 'cloudy'
    : ((c >= 71 && c <= 77) || c === 85 || c === 86) ? 'snow' : 'rain';
}
function wxKindFromMetno(sym) {
  sym = String(sym || '');
  if (/snow/.test(sym)) return 'snow';
  if (/rain|sleet|thunder|shower/.test(sym)) return 'rain';
  if (/clearsky|fair/.test(sym)) return 'clear';
  return 'cloudy';
}
async function fetchOpenMeteo() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${SEOUL_LAT}&longitude=${SEOUL_LON}` +
    '&current=weather_code,is_day,temperature_2m&timezone=Asia%2FSeoul';
  const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('open-meteo ' + r.status);
  const c = (await r.json()).current;
  if (!c || typeof c.weather_code !== 'number') throw new Error('open-meteo bad body');
  return { kind: wxKindFromWmo(c.weather_code), temp: Math.round(c.temperature_2m),
           isDay: !!c.is_day, code: c.weather_code, source: 'open-meteo' };
}
async function fetchMetno() {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${SEOUL_LAT.toFixed(4)}&lon=${SEOUL_LON.toFixed(4)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(5000),
    headers: { 'User-Agent': 'gtl-lunch-calendar/1.0 github.com/song-mini/LunchCalendar-V2' } });
  if (!r.ok) throw new Error('met.no ' + r.status);
  const t = ((await r.json()).properties || {}).timeseries || [];
  const d = t[0] && t[0].data;
  if (!d) throw new Error('met.no bad body');
  const sym = (d.next_1_hours || d.next_6_hours || {}).summary;
  const symbol = sym && sym.symbol_code;
  return { kind: wxKindFromMetno(symbol), temp: Math.round(d.instant.details.air_temperature),
           isDay: !/_night/.test(symbol || ''), code: symbol, source: 'met.no' };
}
function getWeather() {
  const now = Date.now();
  if (wxCache && now - wxCache.at < 10 * 60 * 1000) return Promise.resolve(wxCache.data);
  if (wxPending) return wxPending;
  wxPending = fetchOpenMeteo()
    .catch(e => { console.error('weather open-meteo 실패:', e && e.message); return fetchMetno(); })
    .then(data => { data.at = new Date().toISOString(); wxCache = { at: Date.now(), data }; return data; })
    .catch(e => {
      console.error('weather 실패:', e && e.message);
      if (wxCache && now - wxCache.at < 3 * 60 * 60 * 1000) return Object.assign({ stale: true }, wxCache.data);
      throw e;
    })
    .finally(() => { wxPending = null; });
  return wxPending;
}

async function fetchHolidaysForYear(year) {
  const cached = holidayCache.get(year);
  if (cached && Date.now() - cached.fetchedAt < HOLIDAY_TTL_MS) return cached.data;

  const url = HOLIDAY_API_URL
    + '?solYear=' + year
    + '&ServiceKey=' + encodeURIComponent(HOLIDAY_API_KEY)
    + '&_type=json&numOfRows=100';

  // KASI 가 응답을 안 주면 브라우저 첫 화면이 같이 기다리게 되므로 끊는다
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('upstream HTTP ' + res.status);
  const json = await res.json();

  const items = json && json.response && json.response.body && json.response.body.items
    ? json.response.body.items.item : null;
  const list = Array.isArray(items) ? items : items ? [items] : [];

  const result = {};
  for (const it of list) {
    const ld = String(it.locdate || '');
    if (ld.length !== 8) continue;
    const m = parseInt(ld.slice(4, 6), 10);
    const d = parseInt(ld.slice(6, 8), 10);
    if (Number.isInteger(m) && Number.isInteger(d)) result[m + '-' + d] = it.dateName || '';
  }

  holidayCache.set(year, { fetchedAt: Date.now(), data: result });
  return result;
}

// Supabase 활동 핑 (프로젝트 자동 일시중지 방지)
// Supabase Free 는 프로젝트가 7일간 아무 요청도 받지 못하면 자동으로 일시중지된다.
// Render 웨이크업 핑(supabase/keepalive.sql)이 치는 /healthz 는 정적 'ok' 라 Supabase 를 전혀
// 건드리지 않고, 주말·공휴일엔 그마저 쉬어서 팀이 한 주 쉬면(연휴·휴가) 그대로 pause 대상이 된다.
// 여기서 entries 를 1건만 읽어 "활동"을 남긴다 — 쓰기가 아니라 데이터는 건드리지 않음.
async function pingSupabase() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY not configured on server');
  }
  const url = SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/entries?select=id&limit=1';
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + SUPABASE_ANON_KEY
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error('supabase HTTP ' + res.status + ' ' + detail.slice(0, 200));
  }
  return res.status;
}

// index.html 캐시 — mtime 이 바뀔 때만 다시 읽어 gzip 본문과 ETag 를 미리 만들어 둔다.
// (매 요청 readFileSync 제거, 전송량 ~200KB → ~40KB, 재방문은 304 로 즉시 응답)
let htmlCache = null; // { mtimeMs, raw, gz, etag }

function getHtmlCache() {
  const htmlPath = path.join(__dirname, 'index.html');
  const stat = fs.statSync(htmlPath);
  if (!htmlCache || htmlCache.mtimeMs !== stat.mtimeMs) {
    let html = fs.readFileSync(htmlPath, 'utf8');
    // Supabase 도메인 preconnect 주입 — 첫 데이터 요청의 DNS+TLS 핸드셰이크를 앞당김
    if (SUPABASE_URL) {
      html = html.replace(
        '</title>',
        '</title>\n<link rel="preconnect" href="' + SUPABASE_URL + '" crossorigin>'
      );
    }
    const raw = Buffer.from(html, 'utf8');
    htmlCache = {
      mtimeMs: stat.mtimeMs,
      raw,
      gz: zlib.gzipSync(raw, { level: 9 }),
      etag: 'W/"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 16) + '"'
    };
  }
  return htmlCache;
}

// 정적 스크립트 (polish.js 연출 · fx.js 효과) — index.html 과 같은 방식으로 캐시
const JS_FILES = ['polish.js', 'fx.js', 'motion.js'];
const jsCache = {}; // name -> { mtimeMs, raw, gz, etag }

function getJsCache(name) {
  const jsPath = path.join(__dirname, name);
  const stat = fs.statSync(jsPath);
  const c = jsCache[name];
  if (!c || c.mtimeMs !== stat.mtimeMs) {
    const raw = fs.readFileSync(jsPath);
    jsCache[name] = {
      mtimeMs: stat.mtimeMs,
      raw,
      gz: zlib.gzipSync(raw, { level: 9 }),
      etag: 'W/"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 16) + '"'
    };
  }
  return jsCache[name];
}

// 캐시된 본문을 no-cache + ETag 로 응답 (배포본이 그대로면 304)
function sendCached(req, res, cache, contentType) {
  if (req.headers['if-none-match'] === cache.etag) {
    res.writeHead(304, { 'ETag': cache.etag, 'Vary': 'Accept-Encoding' });
    res.end();
    return;
  }
  const gzipOk = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
  const body = gzipOk ? cache.gz : cache.raw;
  const headers = {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache, must-revalidate',
    'ETag': cache.etag,
    'Vary': 'Accept-Encoding',
    'Content-Length': body.length
  };
  if (gzipOk) headers['Content-Encoding'] = 'gzip';
  res.writeHead(200, headers);
  res.end(body);
}

function getLocalIP() {
  const { networkInterfaces } = require('os');
  for (const iface of Object.values(networkInterfaces())) {
    for (const alias of iface) {
      if (alias.family === 'IPv4' && !alias.internal) return alias.address;
    }
  }
  return 'localhost';
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0]; // ?fxpreview 같은 쿼리가 붙어도 같은 페이지
  // 브라우저에 Supabase 설정 주입
  if (req.method === 'GET' && req.url === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end(
      'window.SUPABASE_URL = '      + JSON.stringify(SUPABASE_URL)      + ';\n' +
      'window.SUPABASE_ANON_KEY = ' + JSON.stringify(SUPABASE_ANON_KEY) + ';\n'
    );
    return;
  }

  // 메인 페이지 — no-cache 로 항상 재검증하되, 배포본이 그대로면 304 로 즉시 끝낸다
  // (헤더가 없으면 브라우저 휴리스틱 캐시가 예전 HTML 을 재사용할 수 있음)
  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/index.html')) {
    let cache;
    try { cache = getHtmlCache(); }
    catch (e) { res.writeHead(404); res.end('index.html not found'); return; }

    sendCached(req, res, cache, 'text/html; charset=utf-8');
    return;
  }

  // 연출·효과 스크립트 — index.html 이 <script src="/polish.js"> · <script src="/fx.js"> 로 읽는다
  const jsName = req.method === 'GET' && JS_FILES.find(n => urlPath === '/' + n);
  if (jsName) {
    let cache;
    try { cache = getJsCache(jsName); }
    catch (e) { res.writeHead(404); res.end(jsName + ' not found'); return; }
    sendCached(req, res, cache, 'application/javascript; charset=utf-8');
    return;
  }

  // 헬스체크 (Render UptimeRobot 등에서 사용)
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }

  // Supabase 까지 확인하는 헬스체크 — Supabase 자동 일시중지 방지용 핑 대상.
  // /healthz 는 Render 헬스체크가 쓰므로 항상 즉답(ok)으로 두고, DB 왕복은 여기서만 한다.
  if (req.method === 'GET' && req.url === '/healthz/db') {
    pingSupabase()
      .then(status => {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify({ ok: true, supabase: status }));
      })
      .catch(err => {
        const msg = String(err && err.message || err);
        console.error('supabase keepalive 핑 실패:', msg);
        res.writeHead(503, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify({ ok: false, error: msg }));
      });
    return;
  }

  // 서울 현재 날씨 — /api/weather
  if (req.method === 'GET' && urlPath === '/api/weather') {
    getWeather()
      .then(data => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
        res.end(JSON.stringify(data));
      })
      .catch(err => {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ error: String(err && err.message || err) }));
      });
    return;
  }

  // 공휴일 프록시 — /api/holidays/YYYY
  const holidayMatch = req.method === 'GET' && req.url.match(/^\/api\/holidays\/(\d{4})(?:\?.*)?$/);
  if (holidayMatch) {
    const year = parseInt(holidayMatch[1], 10);
    if (!HOLIDAY_API_KEY) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'HOLIDAY_API_KEY not configured on server' }));
      return;
    }
    fetchHolidaysForYear(year)
      .then(data => {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=86400'
        });
        res.end(JSON.stringify(data));
      })
      .catch(err => {
        console.error('holiday fetch error', year, err && err.message);
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: String(err && err.message || err) }));
      });
    return;
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log('');
  console.log('✅ 팀 GTL 캘린더 (Supabase 모드) 시작');
  console.log('');
  console.log(`   로컬:   http://localhost:${PORT}`);
  console.log(`   같은망: http://${ip}:${PORT}`);
  console.log('');
  console.log('   Supabase URL 설정됨:', SUPABASE_URL ? 'yes' : 'NO ❗');
  console.log('   Anon key 설정됨:    ', SUPABASE_ANON_KEY ? 'yes' : 'NO ❗');
  console.log('   공휴일 API 키 설정됨:', HOLIDAY_API_KEY ? 'yes' : 'no');
  console.log('');
});
