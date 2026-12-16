// Servidor da comunidade Radar Wi-Fi — zero dependências, Node 18+
// Rodar: node server.js   (porta pela variável PORT, padrão 3000)
const http = require('http');
const fs = require('fs');
const path = require('path');

const DB = path.join(__dirname, 'data.json');
let db = { posts: [], nextId: 1 };
try { db = JSON.parse(fs.readFileSync(DB, 'utf8')); } catch (e) {}
function save() { fs.writeFileSync(DB, JSON.stringify(db)); }

// Palavras que indicam senha de rede privada alheia / abuso: post vai pra revisão (oculto)
const BLOCK = /(senha do vizinho|quebrar senha|hack|crack)/i;

function clean(s, max) { return String(s || '').trim().slice(0, max); }

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 200, {});
  const url = new URL(req.url, 'http://x');
  let body = '';
  req.on('data', c => { body += c; if (body.length > 20000) req.destroy(); });
  req.on('end', () => {
    let data = {};
    try { data = JSON.parse(body || '{}'); } catch (e) {}

    // GET /posts?city=Trindade
    if (req.method === 'GET' && url.pathname === '/posts') {
      const city = (url.searchParams.get('city') || '').toLowerCase();
      const posts = db.posts.filter(p => !p.hidden && (!city || p.city.toLowerCase().includes(city)))
        .sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
      return send(res, 200, { posts });
    }
    // POST /posts {author, city, place, network, note}
    if (req.method === 'POST' && url.pathname === '/posts') {
      const post = {
        id: db.nextId++,
        author: clean(data.author, 40) || 'anônimo',
        city: clean(data.city, 60),
        place: clean(data.place, 80),
        network: clean(data.network, 60),
        note: clean(data.note, 300),
        comments: [], reports: 0, hidden: false,
        createdAt: Date.now()
      };
      if (!post.city || !post.place || !post.network)
        return send(res, 400, { error: 'Preencha cidade, lugar e nome da rede.' });
      if (BLOCK.test(post.place + ' ' + post.note)) post.hidden = true;
      db.posts.push(post); save();
      return send(res, 201, { post });
    }
    // POST /posts/:id/comments {author, text}
    let m = url.pathname.match(/^\/posts\/(\d+)\/comments$/);
    if (req.method === 'POST' && m) {
      const post = db.posts.find(p => p.id == m[1]);
      if (!post || post.hidden) return send(res, 404, { error: 'Post não encontrado.' });
      const text = clean(data.text, 300);
      if (!text) return send(res, 400, { error: 'Escreva um comentário.' });
      post.comments.push({ author: clean(data.author, 40) || 'anônimo', text, createdAt: Date.now() });
      save();
      return send(res, 201, { post });
    }
    // POST /posts/:id/report
    m = url.pathname.match(/^\/posts\/(\d+)\/report$/);
    if (req.method === 'POST' && m) {
      const post = db.posts.find(p => p.id == m[1]);
      if (!post) return send(res, 404, { error: 'Post não encontrado.' });
      post.reports++;
      if (post.reports >= 3) post.hidden = true; // some do mural após 3 denúncias
      save();
      return send(res, 200, { ok: true, reports: post.reports, hidden: post.hidden });
    }
    if (url.pathname === '/') return send(res, 200, { app: 'Radar Wi-Fi Comunidade', posts: db.posts.filter(p=>!p.hidden).length });
    send(res, 404, { error: 'Rota não encontrada.' });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Comunidade Radar Wi-Fi na porta ' + PORT));
