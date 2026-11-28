/**
 * Tests end-to-end F&A Design avec Playwright (Chromium).
 * Lance : node tests/run-tests.mjs
 *
 * Démarre un serveur de test isolé, vérifie le site, l'admin, le portfolio
 * partagé, les statistiques de visite et le formulaire de contact.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4410;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_FILE = path.join(os.tmpdir(), `fa-design-test-${Date.now()}.json`);

const results = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { results.push(`  ✓ ${name}`); console.log(`✓ ${name}`); })
    .catch((error) => {
      results.push(`  ✗ ${name} — ${error.message}`);
      console.error(`✗ ${name}\n  ${error.message}`);
      throw error;
    });
}

async function waitForServer(timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Le serveur de test ne répond pas.');
}

const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', FA_DATA_FILE: DATA_FILE },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', (c) => { serverLog += c.toString(); });
server.stderr.on('data', (c) => { serverLog += c.toString(); });

let browser;
let failures = 0;

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  /* --- Site public --- */
  await check('La page d’accueil se charge avec son titre et ses sections', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    assert.equal(await page.title(), 'F&A Design — Studio de design élégant');
    assert.equal(await page.locator('#apropos').count(), 1);
    assert.equal(await page.locator('#services').count(), 1);
    assert.equal(await page.locator('#realisations').count(), 1);
    assert.equal(await page.locator('#contact').count(), 1);
  });

  await check('Le portfolio affiche les 6 projets de départ', async () => {
    await page.waitForFunction(() => document.querySelectorAll('.portfolio-card').length === 6);
    assert.equal(await page.locator('.portfolio-card').count(), 6);
  });

  await check('Le formulaire de contact confirme l’envoi', async () => {
    await page.locator('#contact-form input[name="name"]').fill('Aminata');
    await page.locator('#contact-form input[name="email"]').fill('aminata@example.com');
    await page.locator('#contact-form select[name="project"]').selectOption({ index: 1 });
    await page.locator('#contact-form textarea[name="message"]').fill('Bonjour, je souhaite un logo.');
    await page.locator('#contact-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('form-note').textContent.includes('Aminata'));
    assert.match(await page.locator('#form-note').textContent(), /Aminata/);
  });

  /* --- Statistiques : le suivi anonyme enregistre la visite --- */
  let token = '';
  await check('Une visite est comptée et reste anonyme', async () => {
    await page.waitForFunction(async () => {
      const r = await fetch('/api/health');
      return r.ok;
    });
    const loginRes = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'fadesign2026' })
    });
    const login = await loginRes.json();
    assert.ok(login.token, 'le login API doit renvoyer un token');
    token = login.token;

    const denied = await fetch(`${BASE}/api/analytics`);
    assert.equal(denied.status, 401, 'les stats ne doivent pas être publiques');

    await new Promise((r) => setTimeout(r, 300));
    const res = await fetch(`${BASE}/api/analytics`, { headers: { 'x-fa-admin': token } });
    const stats = await res.json();
    assert.ok(stats.totalViews >= 1, 'au moins une vue doit être enregistrée');
    assert.ok(stats.uniqueVisitors >= 1, 'au moins un visiteur unique');
    assert.equal(stats.last7Days.length, 7);
    assert.ok(!JSON.stringify(stats).includes('127.0.0.1'), 'aucune IP ne doit être stockée');
  });

  /* --- Admin --- */
  await check('Connexion à l’espace admin via l’interface', async () => {
    await page.goto(`${BASE}/admin.html`, { waitUntil: 'networkidle' });
    await page.locator('#login-password').fill('fadesign2026');
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !document.getElementById('admin-app').hidden);
    assert.equal(await page.locator('#view-title').textContent(), 'Tableau de bord');
  });

  await check('Tous les boutons de navigation ouvrent la bonne section', async () => {
    const expected = {
      dashboard: 'Tableau de bord',
      projects: 'Projets',
      socials: 'Réseaux sociaux',
      stats: 'Statistiques de visite',
      editor: 'Éditeur de projet',
      settings: 'Paramètres'
    };
    for (const [view, title] of Object.entries(expected)) {
      await page.locator(`.admin-nav-item[data-view="${view}"]`).click();
      assert.equal(await page.locator('#view-title').textContent(), title, `vue ${view}`);
      assert.ok(await page.locator(`#view-${view}`).evaluate((el) => el.classList.contains('active')));
    }
    await page.locator('.admin-nav-item[data-view="editor"]').click();
    await page.locator('#editor-cancel').click();
    assert.equal(await page.locator('#view-title').textContent(), 'Projets');
  });

  await check('Le panneau statistiques affiche les visiteurs et un graphique 7 jours', async () => {
    await page.locator('.admin-nav-item[data-view="stats"]').click();
    await page.waitForFunction(() => Number(document.getElementById('stat-views').textContent) >= 1);
    assert.ok(Number(await page.locator('#stat-visitors').textContent()) >= 1);
    assert.equal(await page.locator('#visits-chart .chart-col').count(), 7);
    await page.locator('#refresh-stats').click();
    assert.ok(Number(await page.locator('#stat-views').textContent()) >= 1);
  });

  const testTitle = 'Test E2E — Affiche événement';
  await check('Ajout et publication d’un projet depuis l’admin', async () => {
    await page.locator('.admin-nav-item[data-view="editor"]').click();
    await page.locator('#field-title').fill(testTitle);
    await page.locator('#field-category').fill('Print & affiche');
    await page.locator('#field-description').fill('Projet de test automatisé.');
    await page.locator('#field-image').fill('images/projet-3.jpg');
    await page.locator('#field-published').check();
    await page.locator('#editor-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('publié en ligne'));
    assert.equal(await page.locator('.admin-project-card').count(), 7);
  });

  await check('Le nouveau projet apparaît sur le site public (données partagées)', async () => {
    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    await visitor.waitForFunction(() => document.querySelectorAll('.portfolio-card').length === 7);
    assert.match(await visitor.locator('#portfolio-showcase').textContent(), /Test E2E/);
    await visitor.close();
  });

  await check('Dépublier masque le projet du site puis le republie', async () => {
    const card = page.locator('.admin-project-card', { hasText: testTitle });
    await card.getByRole('button', { name: 'Dépublier' }).click();
    await page.waitForFunction(() => document.getElementById('stat-draft').textContent === '1');

    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    await visitor.waitForFunction(() => document.querySelectorAll('.portfolio-card').length === 6);
    assert.doesNotMatch(await visitor.locator('#portfolio-showcase').textContent(), /Test E2E/);
    await visitor.close();

    await page.locator('.admin-project-card', { hasText: testTitle }).getByRole('button', { name: 'Publier' }).click();
    await page.waitForFunction(() => document.getElementById('stat-draft').textContent === '0');
  });

  await check('Modification d’un projet', async () => {
    const card = page.locator('.admin-project-card', { hasText: testTitle });
    await card.getByRole('button', { name: 'Modifier' }).click();
    await page.locator('#field-title').fill('Test E2E — Modifié');
    await page.locator('#editor-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('publié en ligne'));
    assert.equal(await page.locator('.admin-project-card', { hasText: 'Test E2E — Modifié' }).count(), 1);
  });

  await check('Suppression d’un projet', async () => {
    page.once('dialog', (d) => d.accept());
    await page.locator('.admin-project-card', { hasText: 'Test E2E — Modifié' }).getByRole('button', { name: 'Supprimer' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.admin-project-card').length === 6);
  });

  await check('Ajout d’un lien social depuis l’admin et publication sur le site', async () => {
    await page.locator('.admin-nav-item[data-view="socials"]').click();
    await page.locator('#social-name').fill('Snapchat');
    await page.locator('#social-url').fill('snapchat.com/add/fadesign');
    await page.locator('#social-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('Liens mis à jour en ligne'));
    assert.equal(await page.locator('.social-item').count(), 1);

    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    await visitor.waitForFunction(() => document.querySelectorAll('#social-links a').length === 1);
    assert.equal(await visitor.locator('#social-links a').textContent(), 'Snapchat');
    assert.equal(await visitor.locator('#social-links a').getAttribute('href'), 'https://snapchat.com/add/fadesign');
    assert.equal(await visitor.locator('.footer-socials a').count(), 1);
    await visitor.close();
  });

  await check('Un lien social invalide est refusé', async () => {
    await page.locator('#social-name').fill('Interdit');
    await page.locator('#social-url').fill('javascript:alert(1)');
    await page.locator('#social-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('social-error').textContent.includes('invalide'));
    assert.equal(await page.locator('.social-item').count(), 1);
  });

  await check('Modification d’un lien social', async () => {
    await page.locator('.social-item').getByRole('button', { name: 'Modifier' }).click();
    await page.locator('#social-name').fill('Snapchat F&A');
    await page.locator('#social-url').fill('https://www.snapchat.com/');
    await page.locator('#social-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('Liens mis à jour en ligne'));

    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    await visitor.waitForFunction(() => document.querySelectorAll('#social-links a').length === 1);
    assert.equal(await visitor.locator('#social-links a').textContent(), 'Snapchat F&A');
    assert.equal(await visitor.locator('#social-links a').getAttribute('href'), 'https://www.snapchat.com/');
    await visitor.close();
  });

  await check('Masquer puis réafficher un lien social', async () => {
    await page.locator('.social-item').getByRole('button', { name: 'Masquer' }).click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('Lien masqué'));
    const publicList = await (await fetch(`${BASE}/api/socials`)).json();
    assert.equal(publicList.length, 0, 'un lien masqué ne doit pas être public');

    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    assert.equal(await visitor.locator('#social-links a').count(), 0);
    assert.ok(await visitor.locator('#social-links').evaluate((el) => el.hidden));
    await visitor.close();

    await page.locator('.social-item').getByRole('button', { name: 'Afficher' }).click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('Lien affiché'));
  });

  await check('Suppression d’un lien social', async () => {
    page.once('dialog', (d) => d.accept());
    await page.locator('.social-item').getByRole('button', { name: 'Supprimer' }).click();
    await page.waitForFunction(() => document.getElementById('save-status').textContent.includes('Lien supprimé'));
    assert.equal(await page.locator('.social-item').count(), 0);

    const visitor = await context.newPage();
    await visitor.goto(BASE, { waitUntil: 'networkidle' });
    assert.equal(await visitor.locator('#social-links a').count(), 0);
    await visitor.close();
  });

  await check('Changement du mot de passe admin', async () => {
    await page.locator('.admin-nav-item[data-view="settings"]').click();
    await page.locator('#pass-current').fill('fadesign2026');
    await page.locator('#pass-new').fill('portfolio2026');
    await page.locator('#password-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('pass-note').textContent.includes('mis à jour'));
    await page.locator('#logout').click();
    await page.locator('#login-password').fill('portfolio2026');
    await page.locator('#login-form button[type="submit"]').click();
    await page.waitForFunction(() => !document.getElementById('admin-app').hidden);
    await page.locator('.admin-nav-item[data-view="settings"]').click();
    await page.locator('#pass-current').fill('portfolio2026');
    await page.locator('#pass-new').fill('fadesign2026');
    await page.locator('#password-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('pass-note').textContent.includes('mis à jour'));
  });

  await check('Menu mobile fonctionnel sur téléphone', async () => {
    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(BASE, { waitUntil: 'networkidle' });
    await mobile.locator('.nav-toggle').click();
    assert.ok(await mobile.locator('#site-nav').evaluate((el) => el.classList.contains('open')));
    await mobile.locator('#site-nav a[href="#services"]').click();
    assert.ok(!await mobile.locator('#site-nav').evaluate((el) => el.classList.contains('open')));
    await mobile.close();
  });

  await check('Aucune erreur JavaScript pendant les tests', async () => {
    assert.deepEqual(errors, []);
  });

  console.log('\n' + results.join('\n'));
  console.log(`\n${results.length} tests réussis.`);
} catch (error) {
  failures++;
  console.error('\nServeur (journal) :\n' + serverLog);
  console.error('\nÉchec des tests.');
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
  try { fs.unlinkSync(DATA_FILE); } catch {}
}
