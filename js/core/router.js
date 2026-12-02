/** Hash-Router: '#/play/abc' → View(el, 'abc'). Views dürfen eine Cleanup-Funktion zurückgeben. */
export class Router {
  constructor(root, routes) {
    this.root = root;
    this.routes = routes;
    this.cleanup = null;
    this.token = 0;
  }

  start() {
    window.addEventListener('hashchange', () => this.resolve());
    this.resolve();
  }

  async resolve() {
    const hash = location.hash.replace(/^#/, '') || '/';
    const token = ++this.token;
    try { this.cleanup?.(); } catch (e) { console.error(e); }
    this.cleanup = null;
    document.querySelectorAll('.sheet-backdrop').forEach((s) => s.remove());

    for (const [re, view] of this.routes) {
      const m = hash.match(re);
      if (!m) continue;
      const screen = document.createElement('section');
      screen.className = 'screen';
      this.root.replaceChildren(screen);
      window.scrollTo(0, 0);
      let cleanup;
      try {
        cleanup = await view(screen, ...m.slice(1).map(decodeURIComponent));
      } catch (e) {
        console.error(e);
        screen.innerHTML = `<div class="card center"><h2>Hoppla 🙈</h2><p>Da ist etwas schiefgelaufen.</p><a class="btn-primary" href="#/">Zum Start</a></div>`;
      }
      if (token !== this.token) cleanup?.();
      else this.cleanup = cleanup ?? null;
      return;
    }
    navigate('/', true);
  }
}

export function navigate(path, replace = false) {
  const url = '#' + path;
  if (replace) {
    history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = path;
  }
}
