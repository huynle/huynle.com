// huynle.com site script. Loaded synchronously in <head> so the theme and .js
// flag are set before first paint (no light flash, no mobile-nav flash). Kept as
// a single same-origin file for strict `script-src 'self'` CSP compliance.
(() => {
  const KEY = 'theme';
  const root = document.documentElement;
  root.classList.add('js');

  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const stored = () => {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : null;
    } catch {
      return null;
    }
  };

  const applyTheme = (theme) => {
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#14171f' : '#ffffff');
    const next = theme === 'dark' ? 'light' : 'dark';
    document.querySelectorAll('.theme-toggle').forEach((btn) => {
      btn.setAttribute('aria-label', `Switch to ${next} theme`);
      btn.setAttribute('title', `Switch to ${next} theme`);
    });
  };

  applyTheme(stored() ?? (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', (e) => {
    if (!stored()) applyTheme(e.matches ? 'dark' : 'light');
  });

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Theme switch: the new theme opens as a circle from the button that was pressed.
  const wipeTheme = (btn, theme) => {
    if (!document.startViewTransition || calm.matches) {
      applyTheme(theme);
      return;
    }
    const box = btn.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('theme-wipe');
    const transition = document.startViewTransition(() => applyTheme(theme));
    transition.ready
      .then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => {});
    transition.finished.finally(() => root.classList.remove('theme-wipe'));
  };

  // Page changes: a title clicked in a list glides into the heading of the page it opens, and back.
  const LIST_TITLES = '.post-row__title a, .project__title a, .log-item__title a';
  const pathOf = (url) => (url ? new URL(url, location.href).pathname : '');
  const nameTitle = (otherUrl, transition) => {
    const other = pathOf(otherUrl);
    if (!other || other === location.pathname) return;
    const link = Array.from(document.querySelectorAll(LIST_TITLES)).find((a) => {
      const box = a.getBoundingClientRect();
      return a.pathname === other && box.bottom > 0 && box.top < innerHeight;
    });
    const el = link || document.querySelector('.article h1');
    if (!el) return;
    el.style.viewTransitionName = 'page-title';
    transition.finished.finally(() => (el.style.viewTransitionName = ''));
  };
  window.addEventListener('pageswap', (e) => {
    if (e.viewTransition && e.activation) nameTitle(e.activation.entry.url, e.viewTransition);
  });
  window.addEventListener('pagereveal', (e) => {
    const from = window.navigation && navigation.activation && navigation.activation.from;
    if (e.viewTransition && from) nameTitle(from.url, e.viewTransition);
  });

  // Safe DOM highlighter for search snippets (zero innerHTML)
  const appendHighlighted = (parent, text, tokens) => {
    if (!text) return;
    if (!tokens.length) {
      parent.textContent = text;
      return;
    }
    const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(re);
    parts.forEach((part, idx) => {
      if (!part) return;
      if (idx % 2 === 1) {
        const mark = document.createElement('mark');
        mark.textContent = part;
        parent.appendChild(mark);
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  };

  let searchIndexPromise = null;
  const loadSearchIndex = () => {
    if (!searchIndexPromise) {
      searchIndexPromise = fetch('/search-index.json')
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
    }
    return searchIndexPromise;
  };

  const scoreItem = (item, tokens) => {
    const title = (item.title || '').toLowerCase();
    const summary = (item.summary || '').toLowerCase();
    const body = (item.body || '').toLowerCase();
    const tags = (item.tags || []).join(' ').toLowerCase();
    const section = (item.section || '').toLowerCase();
    let total = 0;

    for (const tok of tokens) {
      let s = 0;
      if (title.includes(tok)) s += title.startsWith(tok) ? 14 : 10;
      if (tags.includes(tok)) s += 7;
      if (section.includes(tok)) s += 4;
      if (summary.includes(tok)) s += 5;
      if (body.includes(tok)) s += 2;
      if (s === 0) return 0; // require all tokens to match somewhere
      total += s;
    }
    return total;
  };

  const renderSearchResults = (listEl, statusEl, items, query, maxCount) => {
    listEl.replaceChildren();
    const trimmed = query.trim();
    const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);

    if (!tokens.length) {
      const recent = items.slice(0, maxCount);
      statusEl.textContent = `${items.length} pages indexed — start typing to filter`;
      recent.forEach((item) => listEl.appendChild(buildResultNode(item, [])));
      return;
    }

    const matches = items
      .map((item) => ({ item, score: scoreItem(item, tokens) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || (b.item.date || '').localeCompare(a.item.date || ''))
      .slice(0, maxCount);

    statusEl.textContent = matches.length
      ? `${matches.length} result${matches.length === 1 ? '' : 's'} for “${trimmed}”`
      : `No results for “${trimmed}”`;

    matches.forEach(({ item }) => listEl.appendChild(buildResultNode(item, tokens)));
  };

  const buildResultNode = (item, tokens) => {
    const li = document.createElement('li');
    li.className = 'search-result';
    li.setAttribute('role', 'option');

    const a = document.createElement('a');
    a.href = item.url;

    const meta = document.createElement('div');
    meta.className = 'search-result__meta';
    const sec = document.createElement('span');
    sec.textContent = item.section || 'Page';
    meta.appendChild(sec);
    if (item.date) {
      const dt = document.createElement('span');
      dt.textContent = item.date;
      meta.appendChild(dt);
    }
    if (item.tags && item.tags.length) {
      const tg = document.createElement('span');
      tg.textContent = item.tags.slice(0, 3).map((t) => `#${t}`).join(' ');
      meta.appendChild(tg);
    }

    const title = document.createElement('div');
    title.className = 'search-result__title';
    appendHighlighted(title, item.title, tokens);

    const excerpt = document.createElement('div');
    excerpt.className = 'search-result__excerpt';
    const text = item.summary || item.body || '';
    appendHighlighted(excerpt, text.slice(0, 160), tokens);

    a.append(meta, title, excerpt);
    li.appendChild(a);
    return li;
  };

  document.addEventListener('DOMContentLoaded', () => {
    // 1. Theme toggle buttons (header + footer)
    applyTheme(root.dataset.theme);
    document.querySelectorAll('.theme-toggle').forEach((btn) => {
      btn.hidden = false;
      btn.addEventListener('click', () => {
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try {
          localStorage.setItem(KEY, next);
        } catch {
          /* private mode */
        }
        wipeTheme(btn, next);
      });
    });

    // 2. Mobile menu drawer toggle
    const navToggle = document.querySelector('.nav-toggle');
    const primaryNav = document.getElementById('primary-nav');
    if (navToggle && primaryNav) {
      navToggle.addEventListener('click', () => {
        const open = navToggle.getAttribute('aria-expanded') === 'true';
        navToggle.setAttribute('aria-expanded', String(!open));
        primaryNav.classList.toggle('is-open', !open);
      });
    }

    // 3. Header dropdowns: one open at a time; close on outside click or Escape
    const menus = Array.from(document.querySelectorAll('details.nav-dropdown'));
    menus.forEach((menu) => {
      menu.addEventListener('toggle', () => {
        if (!menu.open) return;
        menus.forEach((other) => {
          if (other !== menu) other.open = false;
        });
      });
    });
    document.addEventListener('click', (event) => {
      menus.forEach((menu) => {
        if (menu.open && !menu.contains(event.target)) menu.open = false;
      });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        menus.forEach((menu) => (menu.open = false));
        if (navToggle && primaryNav && primaryNav.classList.contains('is-open')) {
          navToggle.setAttribute('aria-expanded', 'false');
          primaryNav.classList.remove('is-open');
        }
      }
    });

    // 4. Heading # anchor links
    document.querySelectorAll('.prose :is(h2, h3, h4)[id]').forEach((heading) => {
      if (heading.querySelector('.heading-anchor')) return;
      const a = document.createElement('a');
      a.className = 'heading-anchor';
      a.href = `#${heading.id}`;
      a.setAttribute('aria-label', `Link to section: ${heading.textContent.trim()}`);
      a.textContent = '#';
      heading.appendChild(a);
    });

    // 5. Code block Copy buttons
    document.querySelectorAll('.prose pre').forEach((pre) => {
      if (pre.parentElement && pre.parentElement.classList.contains('code-block')) return;
      const wrap = document.createElement('div');
      wrap.className = 'code-block';
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(pre);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy code to clipboard');
      let timer = null;
      btn.addEventListener('click', async () => {
        const text = pre.innerText || pre.textContent || '';
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = 'Copied ✓';
          btn.classList.add('is-copied');
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            btn.textContent = 'Copy';
            btn.classList.remove('is-copied');
          }, 1800);
        } catch {
          btn.textContent = 'Failed';
        }
      });
      wrap.appendChild(btn);
    });

    // 6. Sticky ToC scroll-spy
    const tocLinks = Array.from(document.querySelectorAll('[data-toc-link]'));
    if (tocLinks.length && 'IntersectionObserver' in window) {
      const byId = new Map(tocLinks.map((l) => [l.getAttribute('data-toc-link'), l]));
      const headings = Array.from(byId.keys())
        .map((id) => document.getElementById(id))
        .filter(Boolean);
      const setActive = (id) => {
        tocLinks.forEach((l) => l.classList.toggle('is-active', l.getAttribute('data-toc-link') === id));
      };
      const obs = new IntersectionObserver(
        (entries) => {
          const visible = entries.filter((e) => e.isIntersecting);
          if (visible.length) setActive(visible[0].target.id);
        },
        { rootMargin: '-10% 0px -75% 0px', threshold: 0 },
      );
      headings.forEach((h) => obs.observe(h));
    }

    // Reading progress: a small paper plane flies along the top edge of long articles
    const article = document.querySelector('.article');
    if (article) {
      const flight = document.createElement('div');
      flight.className = 'flight';
      flight.setAttribute('aria-hidden', 'true');
      flight.append(document.createElement('i'), document.createElement('b'));
      document.body.append(flight);
      let queued = false;
      const fly = () => {
        queued = false;
        const length = article.offsetTop + article.offsetHeight - innerHeight;
        const done = Math.min(Math.max(scrollY / Math.max(length, 1), 0), 1);
        flight.style.setProperty('--done', done.toFixed(4));
        flight.classList.toggle('is-flying', length > innerHeight * 0.6 && scrollY > 40);
      };
      const queue = () => {
        if (!queued) requestAnimationFrame(fly);
        queued = true;
      };
      window.addEventListener('scroll', queue, { passive: true });
      window.addEventListener('resize', queue);
      fly();
    }

    // Step diagrams draw themselves once, when they scroll into view
    const flows = document.querySelectorAll('.flow');
    if (flows.length && 'IntersectionObserver' in window && !calm.matches) {
      const seen = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            e.target.classList.add('is-drawn');
            seen.unobserve(e.target);
          }),
        { threshold: 0.35 },
      );
      flows.forEach((flow) => {
        flow.classList.add('will-draw');
        seen.observe(flow);
      });
    }

    // List rows: a faint light follows the mouse
    document.addEventListener(
      'pointermove',
      (e) => {
        const row = e.pointerType === 'mouse' && e.target.closest('.project, .post-row');
        if (!row) return;
        const box = row.getBoundingClientRect();
        row.style.setProperty('--x', `${e.clientX - box.left}px`);
        row.style.setProperty('--y', `${e.clientY - box.top}px`);
      },
      { passive: true },
    );

    // 7. Image lightbox for article photography & diagrams
    const lightbox = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbCap = document.getElementById('lightbox-caption');
    const lbPrev = lightbox && lightbox.querySelector('[data-lightbox-prev]');
    const lbNext = lightbox && lightbox.querySelector('[data-lightbox-next]');
    const lbClose = lightbox && lightbox.querySelector('[data-lightbox-close]');
    const articleImgs = Array.from(document.querySelectorAll('.prose img'));
    let lbIndex = 0;

    const cleanCaption = (img) => {
      const alt = (img.getAttribute('alt') || '').trim();
      if (alt && !/^(img|pxl|dsc|screenshot)[-_ ]?\d+/i.test(alt)) return alt;
      const fig = img.closest('figure');
      if (fig) {
        const fc = fig.querySelector('figcaption');
        if (fc) return fc.textContent.trim();
      }
      const p = img.closest('p');
      const next = p && p.nextElementSibling;
      if (next && next.tagName === 'P' && next.children.length === 1 && next.firstElementChild.tagName === 'EM') {
        return next.textContent.trim();
      }
      return '';
    };

    const showLightboxAt = (idx) => {
      if (!lightbox || !lbImg || !articleImgs.length) return;
      lbIndex = (idx + articleImgs.length) % articleImgs.length;
      const img = articleImgs[lbIndex];
      lbImg.src = img.currentSrc || img.src;
      lbImg.alt = img.alt || '';
      const cap = cleanCaption(img);
      const counter = articleImgs.length > 1 ? `(${lbIndex + 1} / ${articleImgs.length})` : '';
      lbCap.textContent = [cap, counter].filter(Boolean).join('  ');
      if (lbPrev) lbPrev.hidden = articleImgs.length < 2;
      if (lbNext) lbNext.hidden = articleImgs.length < 2;
      if (!lightbox.open) lightbox.showModal();
    };

    if (lightbox && articleImgs.length) {
      articleImgs.forEach((img, i) => {
        img.setAttribute('data-zoomable', '');
        img.setAttribute('tabindex', '0');
        img.setAttribute('role', 'button');
        img.setAttribute('aria-label', img.alt ? `Enlarge image: ${img.alt}` : 'Enlarge image');
        img.addEventListener('click', () => showLightboxAt(i));
        img.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            showLightboxAt(i);
          }
        });
      });

      if (lbClose) lbClose.addEventListener('click', () => lightbox.close());
      if (lbPrev) lbPrev.addEventListener('click', () => showLightboxAt(lbIndex - 1));
      if (lbNext) lbNext.addEventListener('click', () => showLightboxAt(lbIndex + 1));
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox || e.target.classList.contains('lightbox__stage')) lightbox.close();
      });
      lightbox.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' && articleImgs.length > 1) showLightboxAt(lbIndex - 1);
        if (e.key === 'ArrowRight' && articleImgs.length > 1) showLightboxAt(lbIndex + 1);
      });
    }

    // 8. Quick-search modal (⌘K / Ctrl+K / /) + dedicated /search/ page
    const modal = document.getElementById('search-modal');
    const modalInput = document.getElementById('search-modal-input');
    const modalStatus = document.getElementById('search-modal-status');
    const modalResults = document.getElementById('search-modal-results');
    let selectedIdx = -1;

    const updateSelection = (nextIdx) => {
      if (!modalResults) return;
      const rows = Array.from(modalResults.querySelectorAll('.search-result'));
      if (!rows.length) {
        selectedIdx = -1;
        return;
      }
      selectedIdx = Math.max(0, Math.min(nextIdx, rows.length - 1));
      rows.forEach((r, i) => r.classList.toggle('is-selected', i === selectedIdx));
      rows[selectedIdx].scrollIntoView({ block: 'nearest' });
    };

    const openSearchModal = async () => {
      if (!modal || !modalInput || !modalStatus || !modalResults) return;
      if (!modal.open) modal.showModal();
      modalInput.focus();
      modalInput.select();
      modalStatus.textContent = 'Loading index…';
      const items = await loadSearchIndex();
      renderSearchResults(modalResults, modalStatus, items, modalInput.value, 12);
      selectedIdx = -1;
    };

    document.querySelectorAll('[data-search-open]').forEach((trigger) => {
      trigger.addEventListener('click', (e) => {
        // On /search/ itself, just focus the page input instead of opening modal
        const pageInput = document.getElementById('search-page-input');
        if (pageInput) {
          e.preventDefault();
          pageInput.focus();
          return;
        }
        e.preventDefault();
        openSearchModal();
      });
    });

    if (modal && modalInput && modalStatus && modalResults) {
      const closeBtn = modal.querySelector('[data-search-close]');
      if (closeBtn) closeBtn.addEventListener('click', () => modal.close());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.close();
      });
      modalInput.addEventListener('input', async () => {
        const items = await loadSearchIndex();
        renderSearchResults(modalResults, modalStatus, items, modalInput.value, 12);
        selectedIdx = -1;
      });
      modalInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          updateSelection(selectedIdx + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          updateSelection(selectedIdx - 1);
        } else if (e.key === 'Enter') {
          const rows = modalResults.querySelectorAll('.search-result a');
          const target = rows[selectedIdx >= 0 ? selectedIdx : 0];
          if (target) {
            e.preventDefault();
            window.location.href = target.href;
          }
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (modal && modal.open) modal.close();
        else openSearchModal();
      } else if (e.key === '/' && !editable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (modal && !modal.open) {
          e.preventDefault();
          openSearchModal();
        }
      }
    });

    // Dedicated /search/ page wiring
    const pageInput = document.getElementById('search-page-input');
    const pageStatus = document.getElementById('search-page-status');
    const pageResults = document.getElementById('search-page-results');
    if (pageInput && pageStatus && pageResults) {
      const params = new URLSearchParams(window.location.search);
      const initial = params.get('q') || '';
      if (initial) pageInput.value = initial;
      loadSearchIndex().then((items) => {
        renderSearchResults(pageResults, pageStatus, items, pageInput.value, 50);
        pageInput.addEventListener('input', () => {
          renderSearchResults(pageResults, pageStatus, items, pageInput.value, 50);
          const url = new URL(window.location.href);
          if (pageInput.value.trim()) url.searchParams.set('q', pageInput.value.trim());
          else url.searchParams.delete('q');
          window.history.replaceState(null, '', url);
        });
      });
    }
  });
})();
