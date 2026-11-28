/* F&A Design — couche de données partagée (API en ligne, localStorage en local) */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'fa_design_portfolio_v1';
  var SOCIALS_KEY = 'fa_design_socials_v1';
  var PASS_KEY = 'fa_design_admin_pass_v1';
  var SESSION_KEY = 'fa_design_admin_session';
  var TOKEN_KEY = 'fa_design_admin_token';
  var DEFAULT_PASS = 'fadesign2026';
  var API_MODE = /^https?:$/.test(global.location && global.location.protocol);

  var DEFAULT_PROJECTS = [
    { id: 'projet-1', title: 'Nom du projet', category: 'Identité visuelle', description: 'Décrivez ici le projet : objectif, style, livrables et résultat obtenu pour le client.', image: 'images/projet-1.jpg', icon: '✦', tone: 'media-alt-0', published: true, createdAt: '' },
    { id: 'projet-2', title: 'Nom du projet', category: 'Design web', description: 'Présentez le site ou l’interface réalisée, son ambiance visuelle et l’expérience proposée.', image: 'images/projet-2.jpg', icon: '◈', tone: 'media-alt-1', published: true, createdAt: '' },
    { id: 'projet-3', title: 'Nom du projet', category: 'Print & affiche', description: 'Ajoutez un aperçu de votre affiche, flyer ou support imprimé avec quelques détails sur la demande.', image: 'images/projet-3.jpg', icon: '❖', tone: 'media-alt-2', published: true, createdAt: '' },
    { id: 'projet-4', title: 'Nom du projet', category: 'Réseaux sociaux', description: 'Montrez une série de visuels, templates ou publications créées pour une marque ou un événement.', image: 'images/projet-4.jpg', icon: '✧', tone: 'media-alt-3', published: true, createdAt: '' },
    { id: 'projet-5', title: 'Nom du projet', category: 'Branding', description: 'Présentez un logo, une charte graphique ou une déclinaison visuelle réalisée pour un client.', image: 'images/projet-5.jpg', icon: '✦', tone: 'media-alt-4', published: true, createdAt: '' },
    { id: 'projet-6', title: 'Nom du projet', category: 'Projet personnalisé', description: 'Utilisez cet espace pour tout autre projet : présentation, packaging, carte, événement, etc.', image: 'images/projet-6.jpg', icon: '◈', tone: 'media-alt-5', published: true, createdAt: '' }
  ];

  var DEFAULT_SOCIALS = [];
  var pendingSync = null;
  var pendingSocialsSync = null;

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function safeSocialUrl(value) {
    var raw = String(value || '').trim();
    if (!raw) return '';
    var candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw;
    try {
      var parsed = new URL(candidate);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.toString().slice(0, 2000) : '';
    } catch (e) {
      return '';
    }
  }

  function normalizeSocial(social) {
    return {
      id: String(social.id || createId()),
      name: String(social.name || 'Réseau social').trim().slice(0, 60) || 'Réseau social',
      url: safeSocialUrl(social.url),
      published: social.published !== false
    };
  }

  function normalize(project) {
    return {
      id: String(project.id || createId()),
      title: String(project.title || 'Sans titre'),
      category: String(project.category || 'Projet'),
      description: String(project.description || ''),
      image: String(project.image || ''),
      icon: String(project.icon || '✦'),
      tone: /^media-alt-[0-5]$/.test(project.tone) ? project.tone : 'media-alt-0',
      published: project.published !== false,
      createdAt: String(project.createdAt || '')
    };
  }

  function loadProjects() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_PROJECTS);
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return clone(DEFAULT_PROJECTS);
      return parsed.map(normalize);
    } catch (e) {
      return clone(DEFAULT_PROJECTS);
    }
  }

  function cacheProjects(list) {
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.map(normalize))); } catch (e) {}
  }

  function loadSocials() {
    try {
      var raw = global.localStorage.getItem(SOCIALS_KEY);
      if (!raw) return clone(DEFAULT_SOCIALS);
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return clone(DEFAULT_SOCIALS);
      return parsed.map(normalizeSocial);
    } catch (e) {
      return clone(DEFAULT_SOCIALS);
    }
  }

  function cacheSocials(list) {
    try { global.localStorage.setItem(SOCIALS_KEY, JSON.stringify(list.map(normalizeSocial))); } catch (e) {}
  }

  function fetchList(route) {
    return global.fetch(route, { headers: authHeaders() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function init() {
    if (!API_MODE || !global.fetch) return Promise.resolve(loadProjects());
    return Promise.all([fetchList('/api/projects'), fetchList('/api/socials')]).then(function (lists) {
      var projects;
      if (Array.isArray(lists[0])) {
        projects = lists[0].map(normalize);
        cacheProjects(projects);
      } else {
        projects = loadProjects();
      }
      if (Array.isArray(lists[1])) cacheSocials(lists[1]);
      return projects;
    });
  }

  function saveProjects(projects) {
    var list = projects.map(normalize);
    cacheProjects(list);
    pendingSync = list;
    return true;
  }

  function saveSocials(socials) {
    var list = socials.map(normalizeSocial);
    cacheSocials(list);
    pendingSocialsSync = list;
    return true;
  }

  function flush() {
    if (!API_MODE || !global.fetch) return Promise.resolve({ ok: true, mode: 'local' });
    if (!getToken()) return Promise.resolve({ ok: true, skipped: true });
    var projects = pendingSync;
    var socials = pendingSocialsSync;
    pendingSync = null;
    pendingSocialsSync = null;
    if (!projects && !socials) return Promise.resolve({ ok: true, skipped: true });

    var jobs = [];
    function push(route, key, list) {
      jobs.push(global.fetch(route, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify((function () { var body = {}; body[key] = list; return body; })())
      }).then(function (r) {
        if (!r.ok) throw new Error('Enregistrement serveur refusé.');
      }));
    }
    if (projects) push('/api/projects', 'projects', projects);
    if (socials) push('/api/socials', 'socials', socials);

    return Promise.all(jobs).then(function () {
      return { ok: true, mode: 'api' };
    }).catch(function (e) {
      if (projects) pendingSync = projects;
      if (socials) pendingSocialsSync = socials;
      return { ok: false, error: e.message };
    });
  }

  function getToken() {
    try { return global.sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function authHeaders() {
    var token = getToken();
    return token ? { 'x-fa-admin': token } : {};
  }

  function login(password) {
    if (API_MODE && global.fetch) {
      return global.fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password })
      }).then(function (r) {
        return r.json().then(function (body) {
          if (!r.ok || !body.token) return { ok: false, error: body.error || 'Connexion impossible.' };
          try { global.sessionStorage.setItem(TOKEN_KEY, body.token); } catch (e) {}
          setLoggedIn(true);
          return { ok: true, mode: 'api' };
        });
      }).catch(function () { return { ok: false, error: 'Serveur indisponible.' }; });
    }
    if (password === getPassword()) {
      setLoggedIn(true);
      return Promise.resolve({ ok: true, mode: 'local' });
    }
    return Promise.resolve({ ok: false, error: 'Mot de passe incorrect. Réessayez.' });
  }

  function changePassword(current, next) {
    if (API_MODE && global.fetch) {
      return global.fetch('/api/auth/password', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ current: current, next: next })
      }).then(function (r) {
        return r.json().then(function (body) {
          return r.ok ? { ok: true } : { ok: false, error: body.error || 'Mise à jour impossible.' };
        });
      }).catch(function () { return { ok: false, error: 'Serveur indisponible.' }; });
    }
    if (current !== getPassword()) return Promise.resolve({ ok: false, error: 'Mot de passe actuel incorrect.' });
    if (String(next).length < 4) return Promise.resolve({ ok: false, error: 'Le nouveau mot de passe doit contenir au moins 4 caractères.' });
    setPassword(next);
    return Promise.resolve({ ok: true });
  }

  function getAnalytics() {
    if (!API_MODE || !global.fetch || !getToken()) return Promise.resolve(null);
    return global.fetch('/api/analytics', { headers: authHeaders() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function resetProjects() {
    try { global.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    return clone(DEFAULT_PROJECTS);
  }

  function createId() {
    return 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function getPassword() {
    try { return global.localStorage.getItem(PASS_KEY) || DEFAULT_PASS; } catch (e) { return DEFAULT_PASS; }
  }
  function setPassword(value) {
    try { global.localStorage.setItem(PASS_KEY, value); return true; } catch (e) { return false; }
  }
  function isLoggedIn() {
    try { return global.sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { return false; }
  }
  function setLoggedIn(value) {
    try {
      if (value) global.sessionStorage.setItem(SESSION_KEY, '1');
      else {
        global.sessionStorage.removeItem(SESSION_KEY);
        global.sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (e) {}
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>'"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c];
    });
  }

  global.FAPortfolio = {
    STORAGE_KEY: STORAGE_KEY,
    API_MODE: API_MODE,
    DEFAULT_PROJECTS: DEFAULT_PROJECTS,
    DEFAULT_SOCIALS: DEFAULT_SOCIALS,
    DEFAULT_PASS: DEFAULT_PASS,
    init: init,
    loadProjects: loadProjects,
    saveProjects: saveProjects,
    loadSocials: loadSocials,
    saveSocials: saveSocials,
    normalizeSocial: normalizeSocial,
    flush: flush,
    resetProjects: resetProjects,
    createId: createId,
    getPassword: getPassword,
    setPassword: setPassword,
    login: login,
    changePassword: changePassword,
    getAnalytics: getAnalytics,
    isLoggedIn: isLoggedIn,
    setLoggedIn: setLoggedIn,
    escapeHtml: escapeHtml
  };
})(window);
