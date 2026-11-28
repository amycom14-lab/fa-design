/**
 * F&A Design — serveur de production (aucune dépendance externe).
 * Lance : node server.js   (PORT et HOST configurables)
 *
 * - sert le site vitrine et l'espace admin
 * - API portfolio partagée entre tous les visiteurs
 * - API statistiques de visite
 *
 * Stockage : fichier data.json en local, ou Upstash Redis (REST) en ligne
 * lorsque UPSTASH_REDIS_REST_URL et UPSTASH_REDIS_REST_TOKEN sont définis.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = process.env.FA_DATA_FILE || path.join(ROOT, 'data.json');
const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY = 8 * 1024 * 1024;
const REDIS_URL = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REDIS_KEY = 'fa-design:data:v1';
const REDIS_MODE = Boolean(REDIS_URL && REDIS_TOKEN);

const DEFAULT_SOCIALS = [];

const DEFAULT_PROJECTS = [
  { id: 'projet-1', title: 'Nom du projet', category: 'Identité visuelle', description: 'Décrivez ici le projet : objectif, style, livrables et résultat obtenu pour le client.', image: 'images/projet-1.jpg', icon: '✦', tone: 'media-alt-0', published: true, createdAt: '' },
  { id: 'projet-2', title: 'Nom du projet', category: 'Design web', description: 'Présentez le site ou l’interface réalisée, son ambiance visuelle et l’expérience proposée.', image: 'images/projet-2.jpg', icon: '◈', tone: 'media-alt-1', published: true, createdAt: '' },
  { id: 'projet-3', title: 'Nom du projet', category: 'Print & affiche', description: 'Ajoutez un aperçu de votre affiche, flyer ou support imprimé avec quelques détails sur la demande.', image: 'images/projet-3.jpg', icon: '❖', tone: 'media-alt-2', published: true, createdAt: '' },
  { id: 'projet-4', title: 'Nom du projet', category: 'Réseaux sociaux', description: 'Montrez une série de visuels, templates ou publications créées pour une marque ou un événement.', image: 'images/projet-4.jpg', icon: '✧', tone: 'media-alt-3', published: true, createdAt: '' },
  { id: 'projet-5', title: 'Nom du projet', category: 'Branding', description: 'Présentez un logo, une charte graphique ou une déclinaison visuelle réalisée pour un client.', image: 'images/projet-5.jpg', icon: '✦', tone: 'media-alt-4', published: true, createdAt: '' },
  { id: 'projet-6', title: 'Nom du projet', category: 'Projet personnalisé', description: 'Utilisez cet espace pour tout autre projet : présentation, packaging, carte, événement, etc.', image: 'images/projet-6.jpg', icon: '◈', tone: 'media-alt-5', published: true, createdAt: '' }
];

function freshData() {
  return {
    projects: JSON.parse(JSON.stringify(DEFAULT_PROJECTS)),
    socials: [],
    adminHash: null,
    events: []
  };
}

function normalizeData(parsed) {
  const base = freshData();
  if (!parsed || typeof parsed !== 'object') return base;
  return {
    projects: Array.isArray(parsed.projects) ? parsed.projects : base.projects,
    socials: Array.isArray(parsed.socials) ? parsed.socials.map(normalizeSocial) : base.socials,
    adminHash: typeof parsed.adminHash === 'string' ? parsed.adminHash : null,
    events: Array.isArray(parsed.events) ? parsed.events : []
  };
}

function loadData() {
  try {
    if (!fs.existsSync(DATA_FILE)) return freshData();
    return normalizeData(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch (error) {
    console.error('[fa] lecture data.json impossible, utilisation des valeurs par défaut :', error.message);
    return freshData();
  }
}

let data = freshData();

async function redis(command) {
  const response = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) throw new Error(body.error || `Redis HTTP ${response.status}`);
  return body.result;
}

async function bootstrap() {
  if (!REDIS_MODE) {
    data = loadData();
    return;
  }
  const raw = await redis(['GET', REDIS_KEY]);
  data = raw ? normalizeData(JSON.parse(raw)) : freshData();
  await redis(['SET', REDIS_KEY, JSON.stringify(data)]);
  console.log('[fa-design] Stockage partagé : Upstash Redis');
}

async function persistData() {
  if (!REDIS_MODE) {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    return;
  }
  await redis(['SET', REDIS_KEY, JSON.stringify(data)]);
}

function hashPassword(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function currentHash() {
  return data.adminHash || hashPassword(process.env.FA_ADMIN_PASSWORD || 'fadesign2026');
}

const sessions = new Map();
const trackLimiter = new Map();

function cleanSessions() {
  const now = Date.now();
  for (const [token, expiry] of sessions) if (expiry < now) sessions.delete(token);
}

function isAdmin(req) {
  cleanSessions();
  const token = String(req.headers['x-fa-admin'] || '');
  return Boolean(token && sessions.get(token) > Date.now());
}

function safeSocialUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 2000);
  } catch (error) {
    return '';
  }
}

function normalizeSocial(s) {
  return {
    id: String(s.id || crypto.randomUUID()),
    name: String(s.name || 'Réseau social').trim().slice(0, 60) || 'Réseau social',
    url: safeSocialUrl(s.url),
    published: s.published !== false
  };
}

function normalizeProject(p) {
  return {
    id: String(p.id || crypto.randomUUID()),
    title: String(p.title || 'Sans titre').slice(0, 160),
    category: String(p.category || 'Projet').slice(0, 100),
    description: String(p.description || '').slice(0, 2000),
    image: String(p.image || '').slice(0, 3_000_000),
    icon: String(p.icon || '✦').slice(0, 4),
    tone: /^media-alt-[0-5]$/.test(p.tone) ? p.tone : 'media-alt-0',
    published: p.published !== false,
    createdAt: String(p.createdAt || new Date().toISOString())
  };
}

function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function analyticsData() {
  const events = data.events;
  const unique = new Set(events.map((e) => e.visitorId).filter(Boolean));
  const byDay = {};
  const pages = {};
  const referrers = {};

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    byDay[dayKey(d)] = 0;
  }

  for (const event of events) {
    if (event.day in byDay) byDay[event.day] += 1;
    const page = event.page || '/';
    pages[page] = (pages[page] || 0) + 1;
    const ref = event.referrer || 'Direct';
    referrers[ref] = (referrers[ref] || 0) + 1;
  }

  const top = (obj) => Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  return {
    totalViews: events.length,
    uniqueVisitors: unique.size,
    todayViews: byDay[dayKey()] || 0,
    last7Days: Object.entries(byDay).map(([day, count]) => ({ day, count })),
    topPages: top(pages),
    topReferrers: top(referrers),
    latest: events.slice(-8).reverse().map((e) => ({
      time: e.time,
      page: e.page,
      referrer: e.referrer || 'Direct',
      visitor: String(e.visitorId || '').slice(0, 8)
    }))
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const PUBLIC_FILES = new Set([
  'index.html', 'admin.html', 'styles.css', 'admin.css',
  'script.js', 'admin.js', 'portfolio-store.js', 'analytics.js'
]);

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  rel = rel.replace(/^\/+/, '');

  const isImage = /^images\/[A-Za-z0-9._-]+\.(png|jpe?g|webp|svg|ico)$/i.test(rel);
  if (!PUBLIC_FILES.has(rel) && !isImage) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Page introuvable.');
  }

  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    return res.end('Accès refusé.');
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Fichier introuvable.');
  }

  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': rel.startsWith('images/') ? 'public, max-age=3600' : 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Requête trop volumineuse.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (error) {
        reject(new Error('JSON invalide.'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'fa-design', date: new Date().toISOString() });
    }

    if (pathname === '/api/socials' && req.method === 'GET') {
      const admin = isAdmin(req);
      return sendJson(res, 200, admin ? data.socials : data.socials.filter((s) => s.published));
    }

    if (pathname === '/api/socials' && req.method === 'PUT') {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Non autorisé.' });
      const body = await readBody(req);
      if (!Array.isArray(body.socials)) return sendJson(res, 400, { error: 'Liste de liens attendue.' });
      data.socials = body.socials.slice(0, 60).map(normalizeSocial);
      await persistData();
      return sendJson(res, 200, { ok: true, count: data.socials.length });
    }

    if (pathname === '/api/projects' && req.method === 'GET') {
      const admin = isAdmin(req);
      return sendJson(res, 200, admin ? data.projects : data.projects.filter((p) => p.published));
    }

    if (pathname === '/api/projects' && req.method === 'PUT') {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Non autorisé.' });
      const body = await readBody(req);
      if (!Array.isArray(body.projects)) return sendJson(res, 400, { error: 'Liste de projets attendue.' });
      data.projects = body.projects.slice(0, 300).map(normalizeProject);
      await persistData();
      return sendJson(res, 200, { ok: true, count: data.projects.length });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      if (hashPassword(body.password || '') !== currentHash()) {
        return sendJson(res, 401, { error: 'Mot de passe incorrect.' });
      }
      cleanSessions();
      const token = crypto.randomUUID();
      sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
      return sendJson(res, 200, { ok: true, token });
    }

    if (pathname === '/api/auth/password' && req.method === 'PUT') {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Non autorisé.' });
      const body = await readBody(req);
      if (hashPassword(body.current || '') !== currentHash()) {
        return sendJson(res, 401, { error: 'Mot de passe actuel incorrect.' });
      }
      if (String(body.next || '').length < 4) {
        return sendJson(res, 400, { error: 'Nouveau mot de passe trop court.' });
      }
      data.adminHash = hashPassword(body.next);
      await persistData();
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/analytics/track' && req.method === 'POST') {
      const body = await readBody(req);
      const visitorId = String(body.visitorId || '').slice(0, 80) || crypto.randomUUID();
      const page = String(body.page || '/').slice(0, 120);
      const key = visitorId + '|' + page;
      const now = Date.now();
      if (trackLimiter.get(key) && now - trackLimiter.get(key) < 45_000) {
        return sendJson(res, 200, { ok: true, counted: false });
      }
      trackLimiter.set(key, now);
      if (trackLimiter.size > 5000) trackLimiter.clear();

      const referrer = String(body.referrer || '').slice(0, 200);
      data.events.push({
        time: new Date().toISOString(),
        day: dayKey(),
        page,
        referrer,
        visitorId
      });
      if (data.events.length > 10_000) data.events = data.events.slice(-10_000);
      await persistData();
      return sendJson(res, 200, { ok: true, counted: true });
    }

    if (pathname === '/api/analytics' && req.method === 'GET') {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Non autorisé.' });
      return sendJson(res, 200, analyticsData());
    }

    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Route API inconnue.' });
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);
    res.writeHead(405);
    res.end('Méthode non autorisée.');
  } catch (error) {
    console.error('[fa]', error);
    if (!res.headersSent) sendJson(res, 400, { error: error.message || 'Erreur serveur.' });
    else res.end();
  }
});

bootstrap().then(() => {
  server.listen(PORT, HOST, () => {
    console.log(`[fa-design] Site prêt sur http://localhost:${PORT}`);
    console.log(`[fa-design] Admin : http://localhost:${PORT}/admin.html`);
    console.log(`[fa-design] Statistiques : tableau de bord de l'admin`);
    console.log(`[fa-design] Données : ${REDIS_MODE ? 'Upstash Redis (' + REDIS_KEY + ')' : DATA_FILE}`);
  });
}).catch((error) => {
  console.error('[fa-design] Démarrage impossible :', error);
  process.exit(1);
});
