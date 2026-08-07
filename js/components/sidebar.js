/**
 * js/components/sidebar.js — desktop sidebar navigation
 */

export const NAV_ITEMS = [
  { route: 'home', label: 'Home', icon: 'bi-house-door' },
  { route: 'rooms', label: 'Rooms', icon: 'bi-door-closed' },
  { route: 'bookings', label: 'Bookings', icon: 'bi-journal-check' },
  { route: 'customers', label: 'Customers', icon: 'bi-people' },
  { route: 'partners', label: 'Partners', icon: 'bi-briefcase' },
  { route: 'reports', label: 'Reports', icon: 'bi-bar-chart-line' },
  { route: 'expenses', label: 'Expenses', icon: 'bi-cash-stack' },
  { route: 'invoices', label: 'Invoices', icon: 'bi-receipt' },
  { route: 'settings', label: 'Settings', icon: 'bi-gear' }
];

export function renderSidebar(activeRoute) {
  const items = NAV_ITEMS.map(
    (item) => `
      <a href="#/${item.route}" class="app-nav__item ${item.route === activeRoute ? 'is-active' : ''}" data-route="${item.route}">
        <i class="bi ${item.icon}"></i>
        <span>${item.label}</span>
      </a>`
  ).join('');

  return `
    <aside class="app-sidebar">
      <div class="app-sidebar__brand">
        <div class="app-sidebar__brand-mark">MC</div>
        <div>
          <div class="app-sidebar__brand-name">MMM Cottage</div>
          <div class="app-sidebar__brand-sub">Property Management</div>
        </div>
      </div>
      <nav class="app-nav" aria-label="Main navigation">
        ${items}
      </nav>
      <div class="app-sidebar__footer">v1.0 · Module 1</div>
    </aside>`;
}
