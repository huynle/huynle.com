// huynle.com site script. Loaded synchronously in <head> so the theme is set
// before first paint (no light flash). Kept as a same-origin file so the
// site works under a strict `script-src 'self'` CSP (no inline scripts).
(() => {
  const KEY = 'theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const stored = () => {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : null;
    } catch {
      return null;
    }
  };
  const apply = (theme) => {
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#14171f' : '#ffffff');
    const btn = document.querySelector('.theme-toggle');
    if (btn) {
      const next = theme === 'dark' ? 'light' : 'dark';
      btn.setAttribute('aria-label', `Switch to ${next} theme`);
      btn.setAttribute('title', `Switch to ${next} theme`);
    }
  };

  apply(stored() ?? (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', (e) => {
    if (!stored()) apply(e.matches ? 'dark' : 'light');
  });

  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme);

    const btn = document.querySelector('.theme-toggle');
    if (btn) {
      btn.hidden = false;
      btn.addEventListener('click', () => {
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try {
          localStorage.setItem(KEY, next);
        } catch {
          /* private mode: theme still switches for this page */
        }
        apply(next);
      });
    }

    // Header dropdowns: one open at a time; close on outside click or Escape.
    const menus = Array.from(document.querySelectorAll('details.nav-dropdown'));
    if (!menus.length) return;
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
      if (event.key === 'Escape') menus.forEach((menu) => (menu.open = false));
    });
  });
})();
