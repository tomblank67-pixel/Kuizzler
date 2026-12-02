/**
 * Hält die aktive Online-Sitzung (Host oder Mitspieler) über Bildschirmwechsel hinweg.
 */
import { OnlineHost } from './onlineHost.js';
import { OnlineClient } from './onlineClient.js';

let current = null;

function clearSaved() {
  localStorage.removeItem('kuizzler.online.host');
  localStorage.removeItem('kuizzler.online.client');
}

export const onlineSession = {
  get() { return current && !current.closed ? current : null; },

  async host(opts) {
    this.end();
    clearSaved();
    current = OnlineHost.create(opts);
    await current.start();
    return current;
  },

  async join(code, profile) {
    this.end();
    clearSaved();
    current = new OnlineClient({ code, profile });
    await current.start();
    return current;
  },

  /** Nach Reload: gespeicherten Raum wiederherstellen */
  async restore(profile) {
    if (this.get()) return current;
    const h = OnlineHost.restore();
    if (h) { current = h; await h.start(); return h; }
    const c = OnlineClient.restore(profile);
    if (c) { current = c; await c.start(); return c; }
    return null;
  },

  savedRoom() {
    const hc = OnlineHost.savedCode();
    if (hc) return { code: hc, isHost: true };
    const cc = OnlineClient.savedCode();
    if (cc) return { code: cc, isHost: false };
    return null;
  },

  end() {
    if (!current || current.closed) { current = null; clearSaved(); return; }
    if (current.isHost) current.close(); else current.leave();
    current = null;
  },
};
