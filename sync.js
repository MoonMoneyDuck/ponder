// Ponder sync (Claude, 1 Dec 2026): keeps progress the same on phone and PC through the private repo
// MoonMoneyDuck/app-data, file ponder/state.json, using the GitHub contents API and a fine-grained token
// that the user pastes into Settings (stored only in this browser's localStorage, never in the code).
// Merge rule: per card the newer change (t) wins; per day the higher count wins; settings: newer t wins;
// collections: union.
(function () {
  'use strict';
  const REPO = 'MoonMoneyDuck/app-data', PATH = 'ponder/state.json', CFG = 'ponder.sync';
  const API = `https://api.github.com/repos/${REPO}/contents/${PATH}`;
  let host = null, running = null, timer = null;
  const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG)) || {}; } catch (e) { return {}; } };
  const setCfg = p => localStorage.setItem(CFG, JSON.stringify(Object.assign(cfg(), p)));

  function merge(a, b) {
    if (!b) return a;
    const out = JSON.parse(JSON.stringify(a));
    for (const [id, c] of Object.entries(b.cards || {})) {
      const mine = out.cards[id];
      if (!mine || (c.t || 0) > (mine.t || 0)) out.cards[id] = c;
    }
    for (const [d, n] of Object.entries(b.days || {})) out.days[d] = Math.max(out.days[d] || 0, n);
    if (b.settings && (b.settings.t || 0) > (out.settings.t || 0)) out.settings = b.settings;
    out.colls = [...new Set([...(out.colls || []), ...(b.colls || [])])];
    return out;
  }
  function canon(v) {   // JSON with sorted keys, so key order never counts as a change
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function b64(str) {   // UTF-8 safe, chunked so big states don't blow the call stack
    const bytes = new TextEncoder().encode(str); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function unb64(s) { const bin = atob(s.replace(/\n/g, '')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }

  async function once() {
    const {tok} = cfg(); if (!tok) return;
    const h = {Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'};
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(API + '?t=' + Date.now(), {headers: h, cache: 'no-store'});
      let remote = null, sha;
      if (r.status === 200) { const j = await r.json(); sha = j.sha; remote = JSON.parse(unb64(j.content)); }
      else if (r.status !== 404) throw new Error(r.status === 401 ? 'Token rejected (401) — check it or make a new one' : 'GitHub said ' + r.status);
      const merged = merge(host.get(), remote);
      host.set(merged);
      const body = JSON.stringify(merged);
      if (remote && canon(remote) === canon(merged)) return;   // nothing new to upload
      const put = await fetch(API, {method: 'PUT', headers: h, body: JSON.stringify({message: 'ponder sync', content: b64(body), ...(sha ? {sha} : {})})});
      if (put.ok) return;
      if (put.status !== 409 && put.status !== 422) throw new Error('GitHub said ' + put.status + ' on save');
      // someone else saved in between: fetch again and merge
    }
    throw new Error('Could not save after 3 tries');
  }
  function now() {
    if (!cfg().tok || !navigator.onLine) return Promise.resolve();
    if (running) return running;
    running = once().then(() => setCfg({last: Date.now(), err: ''}), e => setCfg({err: String(e.message || e)}))
      .finally(() => { running = null; });
    return running;
  }
  window.PonderSync = {
    init(h) { host = h; },
    merge, now,
    soon() { clearTimeout(timer); timer = setTimeout(now, 8000); },
    status() { const c = cfg(); return {on: !!c.tok, last: c.last, err: c.err}; },
    pairLink() { const t = cfg().tok; return t ? location.origin + location.pathname + '#sync=' + encodeURIComponent(t) : ''; },
    enable(tok) { setCfg({tok, err: ''}); return now(); },
    disable() { localStorage.removeItem(CFG); },
  };
})();
