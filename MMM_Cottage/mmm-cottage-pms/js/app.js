/**
 * js/app.js — application bootstrap.
 * Registers every built module's route, primes the store with
 * Settings (needed by the header + home screen), then starts the router.
 */

import { registerRoute, startRouter } from './router.js';
import { homeController } from './modules/home/home.view.js';
import { settingsController } from './modules/settings/settings.view.js';
import { getSettings } from './modules/settings/settings.api.js';
import { roomsController } from './modules/rooms/rooms.view.js';
import { bookingsController } from './modules/bookings/bookings.view.js';
import { customersController } from './modules/customers/customers.view.js';
import { expensesController } from './modules/expenses/expenses.view.js';
import { reportsController } from './modules/reports/reports.view.js';
import { partnersController } from './modules/partners/partners.view.js';
import { invoicesController } from './modules/invoices/invoices.view.js';
import { store } from './state/store.js';
import { toast } from './components/toast.js';

// ---- Register routes as each module is built ----
registerRoute('home', homeController);
registerRoute('settings', settingsController);
registerRoute('rooms', roomsController);
registerRoute('bookings', bookingsController);
registerRoute('customers', customersController);
registerRoute('expenses', expensesController);
registerRoute('reports', reportsController);
registerRoute('partners', partnersController);
registerRoute('invoices', invoicesController);
// Dashboard: no dedicated page — Today's Check-ins/Check-outs live on Home.

async function bootstrap() {
  try {
    const settings = await getSettings();
    store.set('settings', settings);
  } catch (err) {
    // Non-fatal: header/home fall back to defaults, but we surface it
    // since it usually means the API_BASE_URL in index.html isn't configured yet.
    console.warn('Could not load settings on startup:', err.message);
    toast.error('Could not connect to the server. Check the API configuration in index.html.', 6000);
  }

  startRouter();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

bootstrap();
