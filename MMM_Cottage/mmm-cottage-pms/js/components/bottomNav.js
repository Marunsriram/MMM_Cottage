/**
 * js/components/bottomNav.js — mobile bottom navigation.
 * Shows the 5 highest-frequency actions for reception staff on a phone;
 * the rest remain reachable via the header search / hash routes.
 */

const MOBILE_PRIMARY_ROUTES = ['home', 'bookings', 'rooms', 'customers', 'settings'];

const ICONS = {
  home: 'bi-house-door',
  bookings: 'bi-journal-check',
  rooms: 'bi-door-closed',
  customers: 'bi-people',
  settings: 'bi-gear'
};

const LABELS = {
  home: 'Home',
  bookings: 'Bookings',
  rooms: 'Rooms',
  customers: 'Guests',
  settings: 'Settings'
};

export function renderBottomNav(activeRoute) {
  const items = MOBILE_PRIMARY_ROUTES.map(
    (route) => `
      <a href="#/${route}" class="app-bottom-nav__item ${route === activeRoute ? 'is-active' : ''}" data-route="${route}">
        <i class="bi ${ICONS[route]}"></i>
        <span>${LABELS[route]}</span>
      </a>`
  ).join('');

  return `<nav class="app-bottom-nav" aria-label="Mobile navigation">${items}</nav>`;
}
