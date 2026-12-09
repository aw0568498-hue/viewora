// Viewora — public website testing tool (no dependencies, pure Node)
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8137;
const PUB = __dirname;

function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const start = Date.now();
  return fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'VieworaChecker/1.0' } })
    .then(async (res) => {
      const body = await res.text();
      clearTimeout(t);
      return { status: res.status, ms: Date.now() - start, body, size: Buffer.byteLength(body) };
    })
    .catch((e) => { clearTimeout(t); return { status: 0, ms: Date.now() - start, body: '', size: 0, error: e.message }; });
}

function locsFromSitemap(xml) {
  const out = [];
  const re = /<loc>([^<]+)<\/loc>/g;
  let m;
  while ((m = re.exec(xml)) !== null) out.push(m[1].trim());
  return out;
}

async function getPages(siteUrl) {
  const origin = new URL(siteUrl).origin;
  let pages = [];
  // 1) sitemap.xml
  const sm = await fetchWithTimeout(origin + '/sitemap.xml', 12000);
  if (sm.status === 200 && sm.body.includes('<loc>')) {
    let locs = locsFromSitemap(sm.body);
    const nested = locs.filter((u) => u.endsWith('.xml')).slice(0, 3);
    const direct = locs.filter((u) => !u.endsWith('.xml'));
    pages = pages.concat(direct);
    for (const n of nested) {
      const sub = await fetchWithTimeout(n, 12000);
      if (sub.status === 200) pages = pages.concat(locsFromSitemap(sub.body));
    }
  }
  // 2) homepage internal links
  const home = await fetchWithTimeout(siteUrl, 12000);
  if (home.body) {
    const re = /href=["']([^"'#]+)["']/g;
    let m;
    while ((m = re.exec(home.body)) !== null) {
      try {
        const u = new URL(m[1], siteUrl);
        if (u.origin === origin && !/\.(css|js|png|jpg|jpeg|gif|svg|ico|woff|woff2|pdf|zip|mp4)(\?|$)/i.test(u.pathname)) {
          pages.push(u.origin + u.pathname);
        }
      } catch (e) {}
    }
  }
  pages = [...new Set(pages)];
  if (!pages.includes(siteUrl)) pages.unshift(siteUrl);
  return pages.slice(0, 30);
}

async function checkSite(siteUrl) {
  const pages = await getPages(siteUrl);
  const results = [];
  for (const p of pages) {
    const r = await fetchWithTimeout(p, 12000);
    let title = '';
    const tm = r.body.match(/<title>([^<]*)<\/title>/i);
    if (tm) title = tm[1].trim().slice(0, 80);
    results.push({ url: p, status: r.status, ms: r.ms, sizeKB: Math.round(r.size / 1024), title, pass: r.status >= 200 && r.status < 400 });
  }
  const passed = results.filter((r) => r.pass).length;
  const avg = results.length ? Math.round(results.reduce((a, r) => a + r.ms, 0) / results.length) : 0;
  return { site: siteUrl, pagesFound: results.length, passed, failed: results.length - passed, avgMs: avg, pages: results, checkedAt: new Date().toISOString() };
}

// ---- Admin (password protected): site ki asal report sirf owner ke liye ----
const DATA_FILE = path.join(__dirname, 'viewora_data.json');
let DB = { passHash: null, tests: [] };
try { if (fs.existsSync(DATA_FILE)) DB = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) {}
function saveDB() { try { fs.writeFileSync(DATA_FILE, JSON.stringify(DB)); } catch (e) {} }
const sessions = new Set();
function isAdmin(req) {
  const c = (req.headers.cookie || '').split(';').map(s => s.trim());
  return c.some(x => x.startsWith('vw_admin=') && sessions.has(x.slice(9)));
}
function recordTest(site, found, passed, failed) {
  DB.tests.unshift({ site, found, passed, failed, at: new Date().toISOString() });
  if (DB.tests.length > 50) DB.tests.length = 50;
  saveDB();
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/check') {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10000) req.destroy(); });
    req.on('end', async () => {
      try {
        const { url } = JSON.parse(data || '{}');
        let u = String(url || '').trim();
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        const parsed = new URL(u);
        const out = await checkSite(parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        recordTest(out.site, out.pagesFound, out.passed, out.failed);
        res.end(JSON.stringify(out));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid URL or site unreachable' }));
      }
    });
    return;
  }
  if (req.url === '/admin') {
    const fp = path.join(PUB, 'admin.html');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    fs.createReadStream(fp).pipe(res); return;
  }
  if (req.url === '/api/admin' && req.method === 'GET') {
    if (!DB.passHash) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ setup: true })); return; }
    if (!isAdmin(req)) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'login required' })); return; }
    const today = new Date().toISOString().slice(0, 10);
    const todayCount = DB.tests.filter(t => t.at.slice(0, 10) === today).length;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ total: DB.tests.length, today: todayCount, tests: DB.tests.slice(0, 20) })); return;
  }
  if (req.url === '/api/admin' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      let pw = '';
      try { pw = String(JSON.parse(body).password || ''); } catch (e) {}
      if (pw.length < 4) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'password kam az kam 4 characters' })); return; }
      const hash = crypto.createHash('sha256').update(pw).digest('hex');
      if (!DB.passHash) { DB.passHash = hash; saveDB(); }
      else if (hash !== DB.passHash) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'ghalat password' })); return; }
      const tok = crypto.randomBytes(18).toString('hex');
      sessions.add(tok);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'vw_admin=' + tok + '; Path=/; HttpOnly; Max-Age=86400' });
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }
  if (req.url === '/bg.jpg') {
    const fp = path.join(PUB, 'bg.jpg');
    if (fs.existsSync(fp)) { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }); fs.createReadStream(fp).pipe(res); return; }
  }
  if (req.url !== '/' && req.url !== '/index.html') { res.writeHead(404); res.end('Not found'); return; }
  const fp = path.join(PUB, 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(fp).pipe(res);
});

server.listen(PORT, () => console.log('Viewora running on port ' + PORT));
