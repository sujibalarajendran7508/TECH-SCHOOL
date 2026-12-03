// Lightweight History API SPA Router with graceful file:// hash fallback

const routes = [];
let notFoundHandler = null;
let afterNavigateHook = null;

export function isFileProtocol() {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

export function getCurrentPath() {
  if (isFileProtocol()) {
    const hash = window.location.hash.replace(/^#/, '');
    return hash || '/';
  }
  return window.location.pathname || '/';
}

export function addRoute(pattern, handler) {
  const segments = pattern === '/' ? [] : pattern.replace(/^\/+|\/+$/g, '').split('/');
  const staticCount = segments.filter((s) => !s.startsWith(':')).length;
  routes.push({ pattern, segments, staticCount, handler });
  // Ensure static routes always beat parameterized routes of the same depth
  routes.sort((a, b) => {
    if (a.segments.length !== b.segments.length) return a.segments.length - b.segments.length;
    return b.staticCount - a.staticCount;
  });
}

export function setNotFound(handler) {
  notFoundHandler = handler;
}

export function setAfterNavigate(fn) {
  afterNavigateHook = fn;
}

function matchRoute(pathname) {
  const clean = pathname === '/' ? '/' : '/' + pathname.replace(/^\/+|\/+$/g, '');
  const parts = clean === '/' ? [] : clean.slice(1).split('/');

  for (const route of routes) {
    if (route.segments.length !== parts.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i];
      if (seg.startsWith(':')) {
        params[seg.slice(1)] = decodeURIComponent(parts[i]);
      } else if (seg !== parts[i]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return { handler: route.handler, params, path: clean };
    }
  }
  return { handler: notFoundHandler, params: {}, path: clean };
}

export function navigate(to, options = {}) {
  const { replace = false, state = null } = options;
  const targetPath = to.startsWith('/') ? to : '/' + to;
  const current = getCurrentPath();

  if (isFileProtocol()) {
    if (replace) {
      window.location.replace('#' + targetPath);
    } else if (current !== targetPath) {
      window.location.hash = '#' + targetPath;
    } else {
      renderCurrentRoute();
    }
    return;
  }

  if (current !== targetPath) {
    if (replace) {
      window.history.replaceState(state, '', targetPath);
    } else {
      window.history.pushState(state, '', targetPath);
    }
  }
  renderCurrentRoute();
}

export function renderCurrentRoute() {
  const currentPath = getCurrentPath();
  const { handler, params, path } = matchRoute(currentPath);
  if (typeof handler === 'function') {
    handler({ path, params });
  }
  if (typeof afterNavigateHook === 'function') {
    afterNavigateHook(path);
  }
}

export function initRouter() {
  window.addEventListener('popstate', () => renderCurrentRoute());
  if (isFileProtocol()) {
    window.addEventListener('hashchange', () => renderCurrentRoute());
  }

  // Intercept internal link clicks for zero-reload SPA navigation
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const anchor = event.target.closest('a[href]');
    if (!anchor) return;

    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:') || anchor.hasAttribute('download') || anchor.getAttribute('target') === '_blank') {
      return;
    }

    if (href.startsWith('#')) {
      const targetId = href.slice(1);
      const el = document.getElementById(targetId);
      if (el) {
        event.preventDefault();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    if (href.startsWith('/')) {
      event.preventDefault();
      navigate(href);
    }
  });

  renderCurrentRoute();
}
