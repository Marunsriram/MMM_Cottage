/**
 * js/state/store.js
 *
 * Minimal pub-sub store. We deliberately avoid a framework: the app is
 * small enough that a plain observable object keeps every module's data
 * flow explicit and easy to trace by reading the code.
 *
 * Usage:
 *   import { store } from '../state/store.js';
 *   store.set('settings', data);
 *   const unsubscribe = store.subscribe('settings', (value) => { ... });
 */

class Store {
  constructor() {
    this._state = Object.create(null);
    this._listeners = Object.create(null);
  }

  get(key) {
    return this._state[key];
  }

  set(key, value) {
    this._state[key] = value;
    (this._listeners[key] || []).forEach((fn) => fn(value));
  }

  patch(key, partial) {
    const current = this._state[key] || {};
    this.set(key, { ...current, ...partial });
  }

  subscribe(key, fn) {
    if (!this._listeners[key]) this._listeners[key] = [];
    this._listeners[key].push(fn);
    return () => {
      this._listeners[key] = this._listeners[key].filter((f) => f !== fn);
    };
  }
}

export const store = new Store();
