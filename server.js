const express = require('express');
const path = require('path');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let tests = [];
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || null;

// Auto-detect pages - tries sitemap + homepage links
app.post('/api/detect', async (req, res) => {
  let { url } = req.body;
  if(!url) return res.json({error:'No URL'});
  if(!url.startsWith('http')) url = 'https://' + url;
  let pages = [];
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'VIEWORA-Bot' } });
    const html = await r.text();
    const matches = [...html.matchAll(/href="(https?:\/\/[^"]+|\/[^"]+)"/g)]
      .map(m => m[1]).filter(h => !h.includes('#') && !h.endsWith('.css') && !h.endsWith('.js') && !h.includes('.png') && !h.includes('.jpg'))
      .slice(0, 30);
    const unique = [...new Set(matches)].map(h => h.startsWith('/') ? new URL(h, url).href : h);
    pages = [url, ...unique].slice(0, 30);
  } catch(e) { pages = [url]; }
  if(pages.length === 0) pages = [url];
  res.json({ url, pages, total: pages.length });
});

// Save test result
app.post('/api/save-test', (req, res) => {
  const t = { ...req.body, time: new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' }), id: Date.now() };
  tests.unshift(t);
  tests = tests.slice(0, 100);
  res.json({ ok: true });
});

app.post('/api/admin-login', (req, res) => {
  res.json({ ok: !!ADMIN_PASSWORD && req.body.password === ADMIN_PASSWORD });
});

app.get('/api/admin-tests', (req, res) => {
  if(!ADMIN_PASSWORD || req.headers['x-admin'] !== ADMIN_PASSWORD) return res.status(401).json({error:'Unauthorized'});
  res.json({
    today: tests.filter(t => t.time.includes(new Date().toLocaleDateString('en-PK'))).length,
    total: tests.length,
    pages: tests.reduce((a,t)=>a+(t.total||0),0),
    list: tests
  });
});

app.get('/admin', (req,res)=> res.sendFile(path.join(__dirname,'public','admin.html')));
const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=> console.log('VIEWORA live on', PORT));
