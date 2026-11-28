// Mobile navigation
const toggle = document.querySelector('.nav-toggle');
const nav = document.querySelector('.site-nav');

if (toggle && nav) {
  const closeNav = () => {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Ouvrir le menu');
  };

  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeNav);
  });

  document.addEventListener('click', (e) => {
    if (nav.classList.contains('open') && !nav.contains(e.target) && !toggle.contains(e.target)) {
      closeNav();
    }
  });
}

// Reveal on scroll
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealEls = document.querySelectorAll('.reveal');

if (prefersReduced) {
  revealEls.forEach((el) => el.classList.add('is-visible'));
} else if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );
  revealEls.forEach((el) => observer.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add('is-visible'));
}

// Portfolio rendering (published projects from the admin panel / API)
const portfolioShowcase = document.getElementById('portfolio-showcase');

function renderPortfolio() {
  if (portfolioShowcase && window.FAPortfolio) {
  const store = window.FAPortfolio;
  const esc = store.escapeHtml;
  const projects = store.loadProjects().filter((p) => p.published);

  if (!projects.length) {
    portfolioShowcase.innerHTML =
      '<p class="portfolio-empty">Aucun projet publié pour le moment. Ajoutez-en un depuis l’<a href="admin.html">espace admin</a>.</p>';
  } else {
    portfolioShowcase.innerHTML = projects
      .map((p, i) => {
        const delay = i % 3 === 1 ? ' delay-1' : i % 3 === 2 ? ' delay-2' : '';
        const image = p.image
          ? `<img src="${esc(p.image)}" alt="Aperçu du projet ${esc(p.title)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />`
          : '';
        const placeholder =
          `<div class="media-placeholder ${esc(p.tone)}" aria-hidden="true">` +
          `<span class="placeholder-icon">${esc(p.icon)}</span>` +
          `<span class="placeholder-title">${esc(p.title)}</span>` +
          `<span class="placeholder-path">${p.image ? esc(p.image) : 'Aucune image'}</span>` +
          `</div>`;
        return (
          `<article class="portfolio-card reveal${delay}">` +
          `<div class="portfolio-media">${image}${placeholder}</div>` +
          `<div class="portfolio-body">` +
          `<span class="project-type">${esc(p.category)}</span>` +
          `<h3>${esc(p.title)}</h3>` +
          `<p>${esc(p.description)}</p>` +
          `</div>` +
          `</article>`
        );
      })
      .join('');
  }

  // Re-observe cards injected after the initial reveal setup
  const newReveals = portfolioShowcase.querySelectorAll('.reveal');
  if (!prefersReduced && 'IntersectionObserver' in window) {
    const cardObserver = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    newReveals.forEach((el) => cardObserver.observe(el));
  } else {
    newReveals.forEach((el) => el.classList.add('is-visible'));
  }
  }
}

// Social links published from the admin panel
function renderSocials() {
  if (!window.FAPortfolio) return;
  const store = window.FAPortfolio;
  const esc = store.escapeHtml;
  const links = store.loadSocials().filter((s) => s.published !== false && s.url);

  document.querySelectorAll('[data-social-links]').forEach((container) => {
    container.innerHTML = links
      .map((s) =>
        `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.name)} (nouvel onglet)">${esc(s.name)}</a>`
      )
      .join('');
    container.hidden = links.length === 0;
  });
}

function renderSiteData() {
  renderPortfolio();
  renderSocials();
}

if (window.FAPortfolio && window.FAPortfolio.init) {
  window.FAPortfolio.init().then(renderSiteData);
} else {
  renderSiteData();
}

// Footer year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// Contact form (front-end confirmation)
const form = document.getElementById('contact-form');
const note = document.getElementById('form-note');

if (form && note) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const project = String(data.get('project') || '').trim();

    note.textContent = name
      ? `Merci ${name}. Votre demande${project ? ` (${project})` : ''} a bien été enregistrée sur cette page. Nous vous répondrons dès que possible.`
      : 'Merci. Votre demande a bien été enregistrée sur cette page. Nous vous répondrons dès que possible.';

    form.reset();
  });
}
