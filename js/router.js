/**
 * js/router.js — minimal hash-based SPA router.
 *
 * Each route maps to a module with a `mount(container)` function that
 * returns an optional `unmount()` cleanup function (used to clear
 * intervals/listeners, e.g. the home screen's live clock).
 *
 * Routes are registered explicitly in ROUTES below as each module is
 * built (Module 2 = rooms, Module 3 = bookings, etc.) — an unregistered
 * route renders a genuine "not built yet" state rather than fake data.
 */

import { renderSidebar } from './components/sidebar.js';
import { renderBottomNav } from './components/bottomNav.js';
import { renderHeader, mountHeaderClock, mountHeaderSearch } from './components/header.js';
import { store } from './state/store.js';

const ROUTES = Object.create(null);
let currentUnmount = null;

export function registerRoute(name, moduleController) {
  ROUTES[name] = moduleController;
}

function parseHash() {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return hash || 'home';
}

function renderShell(activeRoute) {
  const appRoot = document.getElementById('app-root');
  const settings = store.get('settings') || {};

  appRoot.innerHTML = `
    <div class="app-shell">
      ${renderSidebar(activeRoute)}
      ${renderHeader(settings.ownerName)}
      <main class="app-main" id="app-main" tabindex="-1"></main>
    </div>
    ${renderBottomNav(activeRoute)}
  `;

  const stopClock = mountHeaderClock();
  mountHeaderSearch((query) => {
    window.location.hash = `#/search?q=${encodeURIComponent(query)}`;
  });

  return stopClock;
}

function renderNotBuilt(routeName) {
  const main = document.getElementById('app-main');
  const label = routeName.charAt(0).toUpperCase() + routeName.slice(1);
  main.innerHTML = `
    <div class="state-panel card">
      <i class="bi bi-cone-striped"></i>
      <h3>${label} module is being built next</h3>
      <p>
        This module hasn't been implemented yet in the current build phase.
        Following the agreed build order, it will be added in an upcoming module —
        nothing here is a placeholder for functionality that should already work.
      </p>
      <a href="#/home" class="btn btn--primary" style="margin-top:16px;">Back to Home</a>
    </div>`;
}

async function handleRouteChange() {
  const routeName = parseHash().split('?')[0];

  if (currentUnmount) {
    try { currentUnmount(); } catch (e) { /* no-op cleanup guard */ }
    currentUnmount = null;
  }

  const stopClock = renderShell(routeName);
  const main = document.getElementById('app-main');

  const controller = ROUTES[routeName];
  if (!controller) {
    renderNotBuilt(routeName);
    currentUnmount = stopClock;
    return;
  }

  try {
    const unmount = await controller.mount(main, parseQuery());
    currentUnmount = () => {
      stopClock();
      if (typeof unmount === 'function') unmount();
    };
  } catch (err) {
    console.error(`Failed to mount route "${routeName}":`, err);
    main.innerHTML = `
      <div class="state-panel card">
        <i class="bi bi-exclamation-triangle"></i>
        <h3>This page couldn't load</h3>
        <p>${err.message || 'An unexpected error occurred.'}</p>
      </div>`;
    currentUnmount = stopClock;
  }
}

function parseQuery() {
  const hash = window.location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(hash));
}

export function startRouter() {
  window.addEventListener('hashchange', handleRouteChange);
  handleRouteChange();
}
