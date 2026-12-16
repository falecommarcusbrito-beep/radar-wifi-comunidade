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

const PAGE = (title, body) => '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title +
  ' — Radar Wi-Fi</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;' +
  'padding:0 20px;line-height:1.6;color:#14201a}h1{font-size:26px}h2{font-size:18px;margin-top:28px}</style></head><body>' +
  body + '</body></html>';

const PRIVACY = PAGE('Política de privacidade',
  '<h1>Política de privacidade — Radar Wi-Fi</h1><p>Última atualização: 16 de dezembro de 2026.</p>' +
  '<h2>O radar</h2><p>A varredura de redes Wi-Fi acontece só no seu aparelho. O nome, a força do sinal e a banda das redes ao redor não são enviados para nenhum servidor. A permissão de localização é exigida pelo Android para permitir a varredura de redes Wi-Fi; o app não usa, não guarda e não envia a sua localização GPS.</p>' +
  '<h2>O mural da comunidade</h2><p>Se você publicar no mural, o que você digitar fica visível para outros usuários do app: nome ou apelido, cidade, lugar, nome da rede, dica e comentários. Não publique dados pessoais nem senha de rede privada de outra pessoa. Posts denunciados 3 vezes saem do mural. Para pedir a remoção de um post seu, escreva para acessomarcusbrito@gmail.com informando cidade, lugar e nome da rede.</p>' +
  '<h2>Compra do Pro</h2><p>A compra da versão Pro é processada pelo Google Play. O app não recebe nem guarda dados do seu cartão.</p>' +
  '<h2>Contato</h2><p>Dúvidas sobre esta política: acessomarcusbrito@gmail.com.</p>');

const TERMS = PAGE('Regras do mural',
  '<h1>Regras do mural — Radar Wi-Fi</h1>' +
  '<p>Compartilhe só Wi-Fi gratuito e público: praça, shopping, biblioteca ou comércio que oferece a rede aos clientes.</p>' +
  '<p>É proibido publicar senha de rede privada de outra pessoa, dados pessoais de terceiros, conteúdo ofensivo, ilegal ou propaganda enganosa. Posts denunciados 3 vezes saem do mural automaticamente e podem ser removidos pela moderação.</p>' +
  '<p>Contato: acessomarcusbrito@gmail.com.</p>');

function sendHtml(res, html) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}


const DOWNLOAD = PAGE('Radar Wi-Fi — baixar grátis',
  '<h1>Radar Wi-Fi</h1>' +
  '<p>Veja todas as redes Wi-Fi ao redor num radar estilo sonar de submarino, com bússola de verdade: norte, sul, leste e oeste.</p>' +
  '<ul><li>Redes ao redor com nome e força do sinal</li>' +
  '<li>Comunidade: compartilhe e encontre Wi-Fi gratuito perto de você</li>' +
  '<li>Ache o melhor ponto da casa pro roteador ou repetidor</li></ul>' +
  '<p><a href="/download" ' +
  'style="display:inline-block;background:#1db954;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-size:18px">Baixar o app grátis (Android)</a></p>' +
  '<p>Como instalar: baixe o arquivo, toque nele, permita instalar desta fonte se o Android pedir, e aceite as permissões de localização e dispositivos próximos (o Android exige pra varrer Wi-Fi).</p>' +
  '<p><a href="/privacidade">Política de privacidade</a> · <a href="/termos">Regras da comunidade</a></p>');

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
    if (req.method === 'GET' && url.pathname === '/app-ads.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('google.com, pub-4242601720392703, DIRECT, f08c47fec0942fa0\n');
    }
    if (url.pathname === '/download') { db.downloads = (db.downloads||0)+1; save(); res.writeHead(302,{Location:'https://github.com/falecommarcusbrito-beep/radar-wifi-comunidade/raw/main/radar-wifi.apk'}); return res.end(); }
    if (url.pathname === '/stats') return send(res, 200, { downloads: db.downloads||0, posts: db.posts.filter(p=>!p.hidden).length });
    if (url.pathname === '/' || url.pathname === '/baixar') return sendHtml(res, DOWNLOAD);
    if (url.pathname === '/privacidade') return sendHtml(res, PRIVACY);
    if (url.pathname === '/termos') return sendHtml(res, TERMS);
    send(res, 404, { error: 'Rota não encontrada.' });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Comunidade Radar Wi-Fi na porta ' + PORT));
