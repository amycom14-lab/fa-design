/* F&A Design — logique de l'espace admin */
(function () {
  'use strict';

  var store = window.FAPortfolio;
  if (!store) return;

  var esc = store.escapeHtml;
  var loginScreen = document.getElementById('login-screen');
  var adminApp = document.getElementById('admin-app');
  var loginForm = document.getElementById('login-form');
  var loginPassword = document.getElementById('login-password');
  var loginError = document.getElementById('login-error');

  var viewTitle = document.getElementById('view-title');
  var viewNames = {
    dashboard: 'Tableau de bord',
    projects: 'Projets',
    socials: 'Réseaux sociaux',
    stats: 'Statistiques de visite',
    editor: 'Éditeur de projet',
    settings: 'Paramètres'
  };

  var projects = store.loadProjects();
  var socials = store.loadSocials();
  var currentFilter = 'all';
  var editingId = null;
  var pendingImage = '';

  /* ---------- Auth ---------- */
  function showApp() {
    loginScreen.hidden = true;
    adminApp.hidden = false;
    renderAll();
    loadStats();
  }

  function showLogin(message) {
    adminApp.hidden = true;
    loginScreen.hidden = false;
    loginError.textContent = message || '';
    loginPassword.value = '';
    loginPassword.focus();
  }

  if (store.isLoggedIn()) {
    store.init().then(showApp);
  }

  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    loginError.textContent = '';
    var button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    store.login(loginPassword.value).then(function (result) {
      button.disabled = false;
      if (result.ok) {
        store.init().then(showApp);
      } else {
        loginError.textContent = result.error || 'Connexion impossible.';
      }
    });
  });

  document.getElementById('logout').addEventListener('click', function () {
    store.setLoggedIn(false);
    projects = store.loadProjects();
    socials = store.loadSocials();
    showLogin();
  });

  /* ---------- Navigation ---------- */
  var navItems = document.querySelectorAll('.admin-nav-item');
  var views = document.querySelectorAll('.admin-view');

  function goTo(view) {
    navItems.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === view);
    });
    views.forEach(function (section) {
      section.classList.toggle('active', section.id === 'view-' + view);
    });
    viewTitle.textContent = viewNames[view] || '';
    if (view === 'stats') loadStats();
    if (view === 'editor' && !editingId) resetEditor();
    if (view === 'socials') resetSocialForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navItems.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var view = btn.getAttribute('data-view');
      if (view === 'editor') openNewProject();
      goTo(view);
    });
  });

  document.getElementById('top-new').addEventListener('click', function () {
    openNewProject();
    goTo('editor');
  });
  document.getElementById('projects-new').addEventListener('click', function () {
    openNewProject();
    goTo('editor');
  });
  document.getElementById('editor-cancel').addEventListener('click', function () {
    goTo('projects');
  });
  document.querySelectorAll('[data-goto]').forEach(function (btn) {
    btn.addEventListener('click', function () { goTo(btn.getAttribute('data-goto')); });
  });

  /* ---------- Rendering ---------- */
  function renderAll() {
    projects = store.loadProjects();
    socials = store.loadSocials();
    renderStats();
    renderRecent();
    renderProjects();
    renderSocialLinks();
  }

  function setStatus(message) {
    var status = document.getElementById('save-status');
    status.textContent = message;
    if (message) {
      window.setTimeout(function () { status.textContent = ''; }, 3500);
    }
  }

  function thumb(project) {
    if (project.image) {
      return '<img src="' + esc(project.image) + '" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'grid\';" />' +
        '<span class="placeholder-icon" style="display:none">' + esc(project.icon) + '</span>';
    }
    return '<span class="placeholder-icon">' + esc(project.icon) + '</span>';
  }

  function renderStats() {
    var total = projects.length;
    var published = projects.filter(function (p) { return p.published; }).length;
    document.getElementById('stat-total').textContent = total;
    document.getElementById('stat-published').textContent = published;
    document.getElementById('stat-draft').textContent = total - published;
  }

  function renderRecent() {
    var list = document.getElementById('recent-list');
    var recent = projects.slice().reverse().slice(0, 4);
    if (!recent.length) {
      list.innerHTML = '<p class="muted">Aucun projet pour le moment.</p>';
      return;
    }
    list.innerHTML = recent.map(function (p) {
      return '<div class="recent-item">' +
        '<div class="recent-thumb">' + thumb(p) + '</div>' +
        '<div class="recent-info"><strong>' + esc(p.title) + '</strong><small>' + esc(p.category) + '</small></div>' +
        '<span class="badge ' + (p.published ? 'published' : 'draft') + '">' + (p.published ? 'Publié' : 'Brouillon') + '</span>' +
        '</div>';
    }).join('');
  }

  function renderProjects() {
    var grid = document.getElementById('projects-grid');
    var filtered = projects.filter(function (p) {
      if (currentFilter === 'published') return p.published;
      if (currentFilter === 'draft') return !p.published;
      return true;
    });
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state">Aucun projet dans cette catégorie. Ajoutez-en un avec « Ajouter un projet ».</div>';
      return;
    }
    grid.innerHTML = filtered.map(function (p) {
      return '<article class="admin-project-card">' +
        '<div class="admin-project-media">' + thumb(p) + '</div>' +
        '<div class="admin-project-body">' +
        '<span class="cat">' + esc(p.category) + '</span>' +
        '<h4>' + esc(p.title) + '</h4>' +
        '<p>' + esc(p.description || 'Aucune description.') + '</p>' +
        '<span class="badge ' + (p.published ? 'published' : 'draft') + '">' + (p.published ? 'Publié' : 'Brouillon') + '</span>' +
        '</div>' +
        '<div class="admin-project-actions">' +
        '<button type="button" class="mini-btn" data-action="edit" data-id="' + esc(p.id) + '">Modifier</button>' +
        '<button type="button" class="mini-btn" data-action="toggle" data-id="' + esc(p.id) + '">' + (p.published ? 'Dépublier' : 'Publier') + '</button>' +
        '<button type="button" class="mini-btn danger" data-action="delete" data-id="' + esc(p.id) + '">Supprimer</button>' +
        '</div>' +
        '</article>';
    }).join('');
  }

  document.querySelectorAll('.filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      renderProjects();
    });
  });

  document.getElementById('projects-grid').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var action = btn.getAttribute('data-action');
    var index = projects.findIndex(function (p) { return p.id === id; });
    if (index < 0) return;

    if (action === 'edit') {
      openEditor(projects[index]);
      goTo('editor');
    } else if (action === 'toggle') {
      projects[index].published = !projects[index].published;
      persist(projects, projects[index].published ? 'Projet publié.' : 'Projet passé en brouillon.');
    } else if (action === 'delete') {
      var name = projects[index].title;
      if (window.confirm('Supprimer le projet « ' + name + ' » ? Cette action est définitive.')) {
        projects.splice(index, 1);
        persist(projects, 'Projet supprimé.');
      }
    }
  });

  function persist(list, message) {
    if (!store.saveProjects(list)) {
      setStatus('Erreur : espace de stockage plein. Utilisez des images plus petites.');
      return;
    }
    projects = list;
    renderAll();
    setStatus(store.API_MODE ? 'Enregistrement sur le serveur…' : (message || 'Modifications enregistrées.'));
    store.flush().then(function (result) {
      if (!result.ok) {
        setStatus('Erreur serveur : ' + result.error);
      } else {
        setStatus(message || (result.mode === 'api' ? 'Enregistré et publié en ligne.' : 'Modifications enregistrées.'));
      }
    });
  }

  /* ---------- Editor ---------- */
  var form = document.getElementById('editor-form');
  var idField = document.getElementById('project-id');
  var titleField = document.getElementById('field-title');
  var categoryField = document.getElementById('field-category');
  var descriptionField = document.getElementById('field-description');
  var imageField = document.getElementById('field-image');
  var imageFile = document.getElementById('field-image-file');
  var iconField = document.getElementById('field-icon');
  var toneField = document.getElementById('field-tone');
  var publishedField = document.getElementById('field-published');
  var preview = document.getElementById('image-preview');

  function resetEditor() {
    editingId = null;
    pendingImage = '';
    form.reset();
    idField.value = '';
    publishedField.checked = true;
    iconField.value = '✦';
    toneField.value = 'media-alt-0';
    updatePreview();
  }

  function openNewProject() {
    resetEditor();
  }

  function openEditor(project) {
    editingId = project.id;
    idField.value = project.id;
    titleField.value = project.title;
    categoryField.value = project.category;
    descriptionField.value = project.description;
    imageField.value = project.image && project.image.indexOf('data:') !== 0 ? project.image : '';
    pendingImage = project.image || '';
    iconField.value = project.icon || '✦';
    toneField.value = project.tone || 'media-alt-0';
    publishedField.checked = project.published !== false;
    updatePreview();
  }

  function updatePreview() {
    var src = pendingImage || imageField.value.trim();
    if (!src) {
      preview.innerHTML = '<span>Aperçu de l’image</span>';
      return;
    }
    preview.innerHTML = '<img src="' + esc(src) + '" alt="Aperçu" onerror="this.parentNode.innerHTML=\'<span>Image indisponible</span>\';" />';
  }

  imageField.addEventListener('input', function () {
    if (imageFile.value) { imageFile.value = ''; pendingImage = ''; }
    updatePreview();
  });

  imageFile.addEventListener('change', function () {
    var file = imageFile.files && imageFile.files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setStatus('Format non supporté. Utilisez JPG, PNG ou WebP.');
      imageFile.value = '';
      return;
    }
    resizeImage(file, function (dataUrl) {
      pendingImage = dataUrl;
      imageField.value = '';
      updatePreview();
      setStatus('Image prête à être enregistrée.');
    });
  });

  document.getElementById('remove-image').addEventListener('click', function () {
    pendingImage = '';
    imageField.value = '';
    imageFile.value = '';
    updatePreview();
  });

  function resizeImage(file, done) {
    var reader = new FileReader();
    reader.onload = function (event) {
      var img = new Image();
      img.onload = function () {
        var max = 1200;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var w = Math.round(img.width * scale);
        var h = Math.round(img.height * scale);
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        done(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { done(String(event.target.result)); };
      img.src = String(event.target.result);
    };
    reader.onerror = function () { setStatus('Lecture de l’image impossible.'); };
    reader.readAsDataURL(file);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var image = pendingImage || imageField.value.trim();
    var entry = {
      id: editingId || store.createId(),
      title: titleField.value.trim(),
      category: categoryField.value.trim(),
      description: descriptionField.value.trim(),
      image: image,
      icon: iconField.value,
      tone: toneField.value,
      published: publishedField.checked,
      createdAt: new Date().toISOString()
    };

    var next = projects.slice();
    var index = next.findIndex(function (p) { return p.id === entry.id; });
    if (index >= 0) next[index] = entry;
    else next.push(entry);

    var ok = store.saveProjects(next);
    if (!ok) {
      setStatus('Erreur : stockage plein. Réduisez la taille de l’image.');
      return;
    }
    projects = next;
    editingId = null;
    renderAll();
    resetEditor();
    goTo('projects');
    setStatus(store.API_MODE ? 'Enregistrement sur le serveur…' : (entry.published ? 'Projet publié sur le site.' : 'Brouillon enregistré.'));
    store.flush().then(function (result) {
      if (!result.ok) return setStatus('Erreur serveur : ' + result.error);
      setStatus(result.mode === 'api'
        ? (entry.published ? 'Projet publié en ligne.' : 'Brouillon enregistré en ligne.')
        : (entry.published ? 'Projet publié sur le site.' : 'Brouillon enregistré.'));
    });
  });

  /* ---------- Social links ---------- */
  var socialForm = document.getElementById('social-form');
  var socialId = document.getElementById('social-id');
  var socialName = document.getElementById('social-name');
  var socialUrl = document.getElementById('social-url');
  var socialPublished = document.getElementById('social-published');
  var socialError = document.getElementById('social-error');
  var socialSubmit = document.getElementById('social-submit');
  var socialCancel = document.getElementById('social-cancel');

  function resetSocialForm() {
    socialForm.reset();
    socialId.value = '';
    socialPublished.checked = true;
    socialError.textContent = '';
    socialSubmit.textContent = 'Enregistrer le lien';
    socialCancel.hidden = true;
  }

  function renderSocialLinks() {
    var list = document.getElementById('socials-list');
    document.getElementById('social-count').textContent = socials.length + (socials.length > 1 ? ' liens' : ' lien');
    if (!socials.length) {
      list.innerHTML = '<p class="muted">Aucun lien pour le moment. Ajoutez votre premier réseau social.</p>';
      return;
    }
    list.innerHTML = socials.map(function (s) {
      return '<div class="social-item">' +
        '<div class="social-info"><strong>' + esc(s.name) + '</strong><small><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url) + '</a></small></div>' +
        '<span class="badge ' + (s.published ? 'published' : 'draft') + '">' + (s.published ? 'Visible' : 'Masqué') + '</span>' +
        '<div class="social-actions">' +
        '<button type="button" class="mini-btn" data-action="toggle" data-id="' + esc(s.id) + '">' + (s.published ? 'Masquer' : 'Afficher') + '</button>' +
        '<button type="button" class="mini-btn" data-action="edit" data-id="' + esc(s.id) + '">Modifier</button>' +
        '<button type="button" class="mini-btn danger" data-action="delete" data-id="' + esc(s.id) + '">Supprimer</button>' +
        '</div></div>';
    }).join('');
  }

  function persistSocials(list, message) {
    if (!store.saveSocials(list)) {
      setStatus('Erreur : espace de stockage plein.');
      return;
    }
    socials = list;
    renderSocialLinks();
    setStatus(store.API_MODE ? 'Enregistrement sur le serveur…' : (message || 'Modifications enregistrées.'));
    store.flush().then(function (result) {
      if (!result.ok) return setStatus('Erreur serveur : ' + result.error);
      setStatus(message || (result.mode === 'api' ? 'Liens mis à jour en ligne.' : 'Modifications enregistrées.'));
    });
  }

  socialForm.addEventListener('submit', function (e) {
    e.preventDefault();
    socialError.textContent = '';
    var entry = store.normalizeSocial({
      id: socialId.value || store.createId(),
      name: socialName.value,
      url: socialUrl.value,
      published: socialPublished.checked
    });
    if (!entry.url) {
      socialError.textContent = 'Lien invalide. Utilisez une adresse comme https://snapchat.com/...';
      return;
    }
    var next = socials.slice();
    var index = next.findIndex(function (s) { return s.id === entry.id; });
    if (index >= 0) next[index] = entry;
    else next.push(entry);
    resetSocialForm();
    persistSocials(next);
  });

  socialCancel.addEventListener('click', resetSocialForm);

  document.getElementById('socials-list').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var index = socials.findIndex(function (s) { return s.id === id; });
    if (index < 0) return;
    var action = btn.getAttribute('data-action');

    if (action === 'edit') {
      var s = socials[index];
      socialId.value = s.id;
      socialName.value = s.name;
      socialUrl.value = s.url;
      socialPublished.checked = s.published !== false;
      socialError.textContent = '';
      socialSubmit.textContent = 'Mettre à jour le lien';
      socialCancel.hidden = false;
      socialName.focus();
    } else if (action === 'toggle') {
      var next = socials.slice();
      next[index] = Object.assign({}, next[index], { published: !next[index].published });
      persistSocials(next, next[index].published ? 'Lien affiché sur le site.' : 'Lien masqué du site.');
    } else if (action === 'delete') {
      var name = socials[index].name;
      if (!window.confirm('Supprimer le lien « ' + name + ' » ?')) return;
      var remaining = socials.slice();
      remaining.splice(index, 1);
      persistSocials(remaining, 'Lien supprimé.');
    }
  });

  /* ---------- Settings ---------- */
  var passForm = document.getElementById('password-form');
  var passNote = document.getElementById('pass-note');

  passForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var current = document.getElementById('pass-current').value;
    var next = document.getElementById('pass-new').value;
    passNote.textContent = 'Mise à jour…';
    store.changePassword(current, next).then(function (result) {
      if (!result.ok) {
        passNote.textContent = result.error;
        return;
      }
      passForm.reset();
      passNote.textContent = 'Mot de passe mis à jour.';
    });
  });

  var settingsNote = document.getElementById('settings-note');

  document.getElementById('export-projects').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(store.loadProjects(), null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'fa-design-portfolio.json';
    a.click();
    URL.revokeObjectURL(url);
    settingsNote.textContent = 'Export terminé.';
  });

  document.getElementById('import-projects').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (event) {
      try {
        var data = JSON.parse(String(event.target.result));
        if (!Array.isArray(data)) throw new Error('Format invalide');
        if (!store.saveProjects(data)) throw new Error('Stockage plein');
        renderAll();
        store.flush().then(function (result) {
          settingsNote.textContent = result.ok
            ? data.length + ' projet(s) importé(s)' + (result.mode === 'api' ? ' et publiés en ligne.' : '.')
            : 'Erreur serveur : ' + result.error;
        });
      } catch (err) {
        settingsNote.textContent = 'Import impossible : ' + err.message;
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('reset-projects').addEventListener('click', function () {
    if (!window.confirm('Réinitialiser le portfolio aux projets d’exemple ? Vos projets seront remplacés.')) return;
    projects = store.resetProjects();
    store.saveProjects(projects);
    renderAll();
    store.flush().then(function (result) {
      settingsNote.textContent = result.ok
        ? 'Portfolio réinitialisé' + (result.mode === 'api' ? ' sur le serveur.' : '.')
        : 'Erreur serveur : ' + result.error;
    });
  });

  /* ---------- Statistics ---------- */
  function loadStats() {
    var mode = document.getElementById('stats-mode');
    if (!store.API_MODE) {
      mode.textContent = 'Mode local — statistiques disponibles après hébergement';
      ['stat-visitors', 'stat-views', 'stat-today', 'stat-week'].forEach(function (id) {
        document.getElementById(id).textContent = '—';
      });
      document.getElementById('visits-chart').innerHTML = '<p class="muted">Hébergez le site pour activer le suivi partagé des visites.</p>';
      document.getElementById('top-pages').innerHTML = '';
      document.getElementById('top-referrers').innerHTML = '';
      document.getElementById('latest-visits').innerHTML = '';
      return;
    }
    mode.textContent = 'Données en direct';
    store.getAnalytics().then(function (stats) {
      if (!stats) {
        mode.textContent = 'Statistiques indisponibles';
        return;
      }
      document.getElementById('stat-visitors').textContent = stats.uniqueVisitors;
      document.getElementById('stat-views').textContent = stats.totalViews;
      document.getElementById('stat-today').textContent = stats.todayViews;
      document.getElementById('stat-week').textContent = stats.last7Days.reduce(function (sum, d) { return sum + d.count; }, 0);

      var max = Math.max(1, ...stats.last7Days.map(function (d) { return d.count; }));
      document.getElementById('visits-chart').innerHTML = stats.last7Days.map(function (d) {
        var label = d.day.slice(8) + '/' + d.day.slice(5, 7);
        return '<div class="chart-col"><div class="chart-bar" style="height:' + Math.max(4, Math.round(d.count / max * 130)) + 'px" title="' + d.day + ' : ' + d.count + ' vue(s)"></div><span class="chart-value">' + d.count + '</span><span class="chart-label">' + label + '</span></div>';
      }).join('');

      var rank = function (rows) {
        if (!rows.length) return '<p class="muted">Aucune donnée.</p>';
        return rows.map(function (row) {
          return '<div class="rank-row"><span>' + esc(row.name) + '</span><strong>' + row.count + '</strong></div>';
        }).join('');
      };
      document.getElementById('top-pages').innerHTML = rank(stats.topPages);
      document.getElementById('top-referrers').innerHTML = rank(stats.topReferrers);
      document.getElementById('latest-visits').innerHTML = stats.latest.length
        ? stats.latest.map(function (v) {
            return '<div class="recent-item"><div class="recent-thumb">◔</div><div class="recent-info"><strong>' + esc(v.page) + '</strong><small>' + esc(v.referrer) + ' · ' + esc(v.visitor) + '</small></div><small>' + esc(v.time.slice(0, 16).replace('T', ' ')) + '</small></div>';
          }).join('')
        : '<p class="muted">Aucune visite enregistrée.</p>';
    });
  }

  document.getElementById('refresh-stats').addEventListener('click', loadStats);

  /* initial preview */
  updatePreview();
})();
