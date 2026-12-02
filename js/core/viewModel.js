/** Minimale ViewModel-Basis (MVVM): Views abonnieren Änderungen. */
export class ViewModel {
  #subs = new Set();
  subscribe(fn) {
    this.#subs.add(fn);
    return () => this.#subs.delete(fn);
  }
  /** @param {string} [type] Art der Änderung, damit Views gezielt neu rendern können */
  notify(type = 'change', payload) {
    for (const fn of this.#subs) fn(type, payload);
  }
}
