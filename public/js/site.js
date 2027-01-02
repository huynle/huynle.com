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

  let searchIndexPromise = null;
  const loadSearchIndex = () => {
    if (!searchIndexPromise) {
      searchIndexPromise = fetch('/search-index.json')
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => [])
        .then(prepareIndex);
    }
    return searchIndexPromise;
  };

  /* ---- Search: full text, small typos forgiven. Results are built from text nodes only (no innerHTML). ---- */
  const isWordChar = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

  // Where any of `words` occurs in `low` (lower case). Short words only count at the start of a word.
  const findWords = (low, words) => {
    const hits = [];
    for (const w of words) {
      for (let at = low.indexOf(w); at !== -1; at = low.indexOf(w, at + w.length)) {
        const starts = !isWordChar(low[at - 1]);
        if (starts || w.length > 3) hits.push({ at, end: at + w.length, starts });
      }
    }
    return hits;
  };

  // True when `a` turns into `b` with at most `max` single-letter slips (a swap of two neighbours counts as one).
  const slips = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let before = [];
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      if (Math.min(...row) > max) return max + 1;
      before = prev;
      prev = row;
    }
    return prev[b.length];
  };

  const prepareIndex = (items) => {
    const vocabulary = new Map();
    const docs = items.map((item) => {
      const fields = {
        title: (item.title || '').toLowerCase(),
        tags: (item.tags || []).join(' ').toLowerCase(),
        section: (item.section || '').toLowerCase(),
        summary: (item.summary || '').toLowerCase(),
        body: (item.body || '').toLowerCase(),
      };
      for (const w of new Set(Object.values(fields).join(' ').match(/\p{L}[\p{L}\p{N}]{3,}/gu) || [])) {
        vocabulary.set(w, (vocabulary.get(w) || 0) + 1);
      }
      return { item, fields };
    });
    return { docs, vocabulary };
  };

  // A word no page contains is replaced by the closest words that do occur.
  const widen = (word, index) => {
    const known = index.docs.some((d) => Object.values(d.fields).some((f) => findWords(f, [word]).length));
    if (known || word.length < 4) return [word];
    const max = word.length > 7 ? 2 : 1;
    let best = max + 1;
    let found = [];
    for (const [candidate, count] of index.vocabulary) {
      const n = slips(word, candidate, max);
      if (n > max || n > best) continue;
      if (n < best) found = [];
      best = n;
      found.push([candidate, count]);
    }
    found.sort((a, b) => b[1] - a[1]);
    return found.length ? found.slice(0, 3).map((f) => f[0]) : [word];
  };

  const WEIGHTS = { title: 12, tags: 8, section: 4, summary: 5, body: 2 };
  const scoreDoc = (doc, groups) => {
    let total = 0;
    for (const words of groups) {
      let s = 0;
      for (const [field, weight] of Object.entries(WEIGHTS)) {
        const hits = findWords(doc.fields[field], words);
        if (!hits.length) continue;
        s += hits.some((h) => h.starts) ? weight : weight / 2;
        if (field === 'body') s += Math.min(hits.length - 1, 6) / 2;
      }
      if (!s) return 0; // every word has to appear somewhere on the page
      total += s;
    }
    return total;
  };

  // The sentence that matches most of the search words, trimmed around the first match.
  const EXCERPT = 190;
  const bestExcerpt = (doc, groups) => {
    const { item } = doc;
    let best = { text: item.summary || (item.body || '').slice(0, EXCERPT), score: 0 };
    const consider = (sentence) => {
      const low = sentence.toLowerCase();
      const matched = groups.map((words) => findWords(low, words)).filter((h) => h.length);
      if (!matched.length) return;
      const score = matched.length * 2 + (matched.every((h) => h.some((x) => x.starts)) ? 1 : 0) + (sentence.length > 40 ? 1 : 0);
      if (score > best.score) best = { text: sentence, score, first: Math.min(...matched.map((h) => h[0].at)) };
    };
    for (const line of `${item.summary || ''}\n${item.body || ''}`.split('\n')) {
      if (line !== item.title) (line.match(/\S.*?(?:[.!?](?=\s)|$)/g) || []).forEach(consider);
    }
    let { text } = best;
    if (text.length > EXCERPT && best.first > EXCERPT - 50) {
      const cut = text.indexOf(' ', best.first - 70);
      text = `… ${text.slice(cut + 1)}`;
    }
    if (text.length > EXCERPT) text = `${text.slice(0, text.lastIndexOf(' ', EXCERPT))} …`;
    return text;
  };

  const appendHighlighted = (parent, text, groups) => {
    let at = 0;
    const hits = findWords((text || '').toLowerCase(), groups.flat()).sort((a, b) => a.at - b.at || b.end - a.end);
    for (const h of hits) {
      if (h.at < at) continue;
      const mark = document.createElement('mark');
      mark.textContent = text.slice(h.at, h.end);
      parent.append(text.slice(at, h.at), mark);
      at = h.end;
    }
    parent.append((text || '').slice(at));
  };

  const buildResultNode = (doc, groups) => {
    const { item } = doc;
    const make = (tag, cls) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      return el;
    };
    const li = make('li', 'search-result');
    const a = make('a');
    a.href = item.url;
    const meta = make('div', 'search-result__meta');
    const tags = (item.tags || []).slice(0, 3).map((t) => `#${t}`).join(' ');
    [item.section || 'Page', item.date, tags].filter(Boolean).forEach((t) => {
      const span = make('span');
      span.textContent = t;
      meta.append(span);
    });
    const title = make('div', 'search-result__title');
    appendHighlighted(title, item.title, groups);
    const excerpt = make('div', 'search-result__excerpt');
    appendHighlighted(excerpt, bestExcerpt(doc, groups), groups);
    a.append(meta, title, excerpt);
    li.append(a);
    return li;
  };

  const GROUP_ORDER = ['Projects', 'Writing', 'Workshop', 'Wiki', 'Adventures', 'Log', 'Pages'];

  // Wires one search box (the modal or the /search/ page) and returns a function that redraws it.
  const makeSearch = ({ input, status, list, filter, max, asOptions, onChange }) => {
    let group = '';
    const draw = async () => {
      const index = await loadSearchIndex();
      const query = input.value.trim();
      const words = query.toLowerCase().split(/[\s,;:"“”()]+/).filter(Boolean);
      const groups = words.map((w) => widen(w, index));
      const corrected = groups.map((g, i) => (g[0] === words[i] ? '' : g[0])).filter(Boolean);
      const all = words.length
        ? index.docs
            .map((doc) => ({ doc, score: scoreDoc(doc, groups) }))
            .filter((r) => r.score > 0)
            .sort((a, b) => b.score - a.score)
            .map((r) => r.doc)
        : index.docs;
      const shown = group ? all.filter((d) => d.item.group === group) : all;

      list.replaceChildren(
        ...shown.slice(0, max).map((doc) => {
          const li = buildResultNode(doc, groups);
          if (asOptions) li.setAttribute('role', 'option');
          return li;
        }),
      );
      const where = group ? ` in ${group}` : '';
      const count = `${shown.length} result${shown.length === 1 ? '' : 's'}`;
      if (!index.docs.length) status.textContent = 'Search could not be loaded. Please try again later.';
      else if (!words.length) status.textContent = `${shown.length} pages${where}. Start typing to search.`;
      else if (!shown.length) status.textContent = `No results for “${query}”${where}.`;
      else if (corrected.length) status.textContent = `No exact match for “${query}”. ${count} for “${corrected.join(', ')}”${where}.`;
      else status.textContent = `${count} for “${query}”${where}.`;

      if (!filter) return;
      const present = GROUP_ORDER.filter((g) => g === group || all.some((d) => d.item.group === g));
      const focused = filter.contains(document.activeElement) ? document.activeElement.dataset.group : null;
      filter.replaceChildren(
        ...['', ...present].map((g) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'search-filter__item';
          btn.dataset.group = g;
          btn.textContent = g || 'All';
          btn.setAttribute('aria-pressed', String(g === group));
          btn.addEventListener('click', () => {
            group = g;
            changed();
          });
          return btn;
        }),
      );
      if (focused !== null) Array.from(filter.children).find((b) => b.dataset.group === focused)?.focus();
    };
    const changed = () => {
      if (onChange) onChange(input.value.trim(), group);
      return draw();
    };
    input.addEventListener('input', changed);
    return {
      draw,
      setGroup: (g) => {
        group = GROUP_ORDER.includes(g) ? g : '';
      },
    };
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
        menus.forEach((menu) => {
          if (menu.open && menu.contains(document.activeElement)) menu.querySelector('summary').focus();
          menu.open = false;
        });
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
        { threshold: 0.1 },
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
    const articleImgs = Array.from(document.querySelectorAll('.cover img, .prose img'));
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
      lbImg.src = img.src; // the full-size file, also where a smaller copy is shown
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
    const modalSearch =
      modal && modalInput && modalStatus && modalResults
        ? makeSearch({
            input: modalInput,
            status: modalStatus,
            list: modalResults,
            filter: document.getElementById('search-modal-filter'),
            max: 20,
            asOptions: true,
            onChange: () => (selectedIdx = -1),
          })
        : null;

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

    const openSearchModal = () => {
      if (!modalSearch) return;
      if (!modal.open) modal.showModal();
      modalInput.focus();
      modalInput.select();
      modalStatus.textContent = 'Loading…';
      selectedIdx = -1;
      modalSearch.draw();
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

    if (modalSearch) {
      const closeBtn = modal.querySelector('[data-search-close]');
      if (closeBtn) closeBtn.addEventListener('click', () => modal.close());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.close();
      });
      modalInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          updateSelection(selectedIdx + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          updateSelection(selectedIdx - 1);
        } else if (e.key === 'Escape') {
          e.preventDefault(); // a search field would only clear its text on the first press
          modal.close();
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
      if (params.get('q')) pageInput.value = params.get('q');
      const pageSearch = makeSearch({
        input: pageInput,
        status: pageStatus,
        list: pageResults,
        filter: document.getElementById('search-page-filter'),
        max: 60,
        onChange: (query, group) => {
          const url = new URL(window.location.href);
          for (const [key, value] of [['q', query], ['in', group]]) {
            if (value) url.searchParams.set(key, value);
            else url.searchParams.delete(key);
          }
          window.history.replaceState(null, '', url);
        },
      });
      pageSearch.setGroup(params.get('in') || '');
      pageSearch.draw();
    }
  });
})();
