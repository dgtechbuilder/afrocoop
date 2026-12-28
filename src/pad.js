// Kunta Content shared controller support. The same file ships with every game.
// Reads Xbox, PlayStation, Nintendo Switch, 8BitDo / generic USB and clip-on phone controllers through the
// browser's Gamepad API, and hands each game one tidy state: sticks, 16 buttons, "just pressed" edges, and the
// right button names for whichever controller is in the player's hands.
// Button numbers follow the W3C standard layout: 0 bottom, 1 right, 2 left, 3 top, 4/5 bumpers, 6/7 triggers,
// 8 select, 9 start, 10/11 stick clicks, 12-15 d-pad up / down / left / right.
(function () {
  'use strict';
  const NAMES = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'],
    ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
    switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS'],
    generic: ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3'],
  };
  // [test on the id string, label family, friendly name]; first match wins
  const FAMILIES = [
    [/2dc8|8bitdo/i, 'generic', '8BitDo controller'],
    [/358a|backbone/i, 'xbox', 'Backbone controller'],
    [/1532|razer|kishi/i, 'xbox', 'Razer controller'],
    [/3537|gamesir/i, 'xbox', 'GameSir controller'],
    [/054c|dualsense|dualshock|playstation|ps[345]\b/i, 'ps', 'PlayStation controller'],
    [/057e|joy-?con|pro controller|nintendo|switch/i, 'switch', 'Nintendo Switch controller'],
    [/045e|xbox|xinput/i, 'xbox', 'Xbox controller'],
  ];
  const DEAD = 0.18, KEY = 'kunta-pad-maps.v1';
  const b = (i) => ({ b: i }), a = (i, s) => ({ a: i, s });
  // Layouts for pads the browser does not recognise. `ax` lists the four stick axes, `hat` a one-axis d-pad.
  const SONY_RAW = { btn: [b(1), b(2), b(0), b(3), b(4), b(5), b(6), b(7), b(8), b(9), b(10), b(11)], ax: [0, 1, 2, 5], hat: 9 };
  const DINPUT = { btn: [b(1), b(2), b(0), b(3), b(4), b(5), b(6), b(7), b(8), b(9), b(10), b(11)], ax: [0, 1, 2, 5], hat: 9 };
  const LINUX_X = { btn: [b(0), b(1), b(2), b(3), b(4), b(5), a(2, 1), a(5, 1), b(6), b(7), b(9), b(10)], ax: [0, 1, 3, 4], dpad: [6, 7] };

  let maps = {};
  try { maps = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { /* storage unavailable */ }
  const saveMaps = () => { try { localStorage.setItem(KEY, JSON.stringify(maps)); } catch (e) { /* ignore */ } };

  const slots = new Map();   // gamepad.index -> state, kept in the order controllers joined
  let opts = {}, panel = null, wizard = null, keysUi = null, neutral = 0, lastT = performance.now();
  const Pad = window.Pad = {
    active: false,           // true while a controller is the last thing the player touched
    blocked: false,          // true if the browser or viewer refuses controller access
    list: [],                // connected controllers, player 1 first
    get busy() { return !!(panel || wizard || keysUi); },
    // Name of a button on player i's controller, e.g. name(0) is A, ✕ or B
    name(n, i = 0) { const p = Pad.list[i] || Pad.list[0]; return NAMES[p ? p.fam : 'xbox'][n]; },
    // Nintendo players confirm with the right-hand button and go back with the bottom one
    ok(p) { return p.fam === 'switch' ? 1 : 0; },
    back(p) { return p.fam === 'switch' ? 0 : 1; },
    okName() { const p = Pad.list[0]; return p ? NAMES[p.fam][Pad.ok(p)] : 'A'; },
    backName() { const p = Pad.list[0]; return p ? NAMES[p.fam][Pad.back(p)] : 'B'; },
    init(o) { opts = o; },
    openPanel, closePanel, poll, type: openKeys,
  };

  // Change a field the way a player would, so frameworks such as React hear it
  function put(el, v) {
    const P = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function identify(id) {
    for (const [re, fam, name] of FAMILIES) if (re.test(id)) return { fam, label: name };
    return { fam: 'generic', label: 'USB controller' };
  }
  function layoutFor(gp) {
    if (maps[gp.id]) return maps[gp.id];
    if (gp.mapping === 'standard') return null;
    if (/054c/i.test(gp.id)) return SONY_RAW;
    if (/045e|xbox/i.test(gp.id)) return LINUX_X;
    return DINPUT;
  }
  const btnVal = (gp, i) => { const x = gp.buttons[i]; return x ? (typeof x === 'object' ? Math.max(x.value || 0, x.pressed ? 1 : 0) : x) : 0; };
  function bound(gp, m) {
    if (!m) return 0;
    if (m.b !== undefined) return btnVal(gp, m.b);
    const v = (gp.axes[m.a] || 0) * m.s; return v > 0.4 ? v : 0;
  }
  function stick(x, y) {
    x = x || 0; y = y || 0;
    const m = Math.hypot(x, y); if (m < DEAD) return [0, 0];
    const k = Math.min(1, (m - DEAD) / (0.95 - DEAD)) / m; return [x * k, y * k];
  }
  function read(gp, st) {
    const L = layoutFor(gp), now = new Array(16).fill(false);
    let ax;
    if (!L) {
      for (let i = 0; i < 16; i++) now[i] = btnVal(gp, i) > 0.4;
      ax = [gp.axes[0], gp.axes[1], gp.axes[2], gp.axes[3]];
    } else {
      L.btn.forEach((m, i) => { now[i] = bound(gp, m) > 0.4; });
      const q = (e) => (typeof e === 'object' && e ? (gp.axes[e.a] || 0) * e.s : gp.axes[e] || 0);
      ax = L.ax.map(q);
      if (L.dbtn) for (let i = 12; i < 16; i++) now[i] = btnVal(gp, i) > 0.4;   // recognised pad with a custom map: its d-pad is still 12-15
      if (L.dpad) { const x = gp.axes[L.dpad[0]] || 0, y = gp.axes[L.dpad[1]] || 0; now[14] = x < -0.5; now[15] = x > 0.5; now[12] = y < -0.5; now[13] = y > 0.5; }
      const h = L.hat === undefined ? undefined : gp.axes[L.hat];
      if (h !== undefined && h >= -1.01 && h <= 1.01 && gp.axes.length > L.hat && st.hatSeen) {
        const d = Math.round((h + 1) * 3.5);          // 0 up, 1 up-right ... 7 up-left
        now[12] = d === 7 || d <= 1; now[15] = d >= 1 && d <= 3; now[13] = d >= 3 && d <= 5; now[14] = d >= 5 && d <= 7;
      } else if (h !== undefined && Math.abs(h) > 1.01) st.hatSeen = true;   // only trust a hat that rests out of range
    }
    [st.lx, st.ly] = stick(ax[0], ax[1]); [st.rx, st.ry] = stick(ax[2], ax[3]);
    st.hit = now.map((v, i) => v && !st.held[i]);
    st.held = now;
    // movement: left stick plus d-pad
    let x = st.lx + (now[15] ? 1 : 0) - (now[14] ? 1 : 0), y = st.ly + (now[13] ? 1 : 0) - (now[12] ? 1 : 0);
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    st.x = x; st.y = y;
  }
  // Menu direction with auto-repeat, from the stick or d-pad
  function menuDir(st, dt) {
    const ax = Math.abs(st.x), ay = Math.abs(st.y);
    let d = Math.max(ax, ay) < 0.55 ? null : ax > ay ? (st.x > 0 ? 'right' : 'left') : (st.y > 0 ? 'down' : 'up');
    if (d && opts.turned && opts.turned()) d = { right: 'down', down: 'left', left: 'up', up: 'right' }[d];   // the game is drawn sideways
    if (d !== st.dir) { st.dir = d; st.rep = 0.38; return d; }
    if (!d) return null;
    st.rep -= dt; if (st.rep > 0) return null;
    st.rep = 0.12; return d;
  }
  function setMode(on, why) {
    if (Pad.active === on) return;
    Pad.active = on; document.body.classList.toggle('pad', on);
    if (!on && why !== 'keydown') nav.clear();
    if (opts.onmode) opts.onmode(on);
  }
  for (const ev of ['keydown', 'pointerdown', 'mousedown', 'touchstart']) window.addEventListener(ev, (e) => { if (e.isTrusted) setMode(false, ev); }, { capture: true, passive: true });

  function poll(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
    let raw = [];
    try { raw = opts.source ? Array.from(opts.source()) : navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; Pad.blocked = !navigator.getGamepads; }
    catch (e) { Pad.blocked = true; }
    const seen = new Set();
    for (const gp of raw) {
      if (!gp || gp.connected === false) continue;
      seen.add(gp.index);
      let st = slots.get(gp.index);
      if (!st || st.id !== gp.id) {
        const who = identify(gp.id);
        st = { id: gp.id, index: gp.index, fam: who.fam, label: who.label, held: new Array(16).fill(false), hit: [], lx: 0, ly: 0, rx: 0, ry: 0, x: 0, y: 0, dir: null, rep: 0, hatSeen: false };
        slots.set(gp.index, st); read(gp, st); st.hit = new Array(16).fill(false); st.raw = gp;
        Pad.list = [...slots.values()];
        const odd = gp.mapping !== 'standard' && !maps[gp.id];
        chip(`${who.label} connected${Pad.list.length > 1 ? ' · Player ' + Pad.list.length : ''}`, odd ? 'Buttons mixed up? Set it up' : `${NAMES[who.fam][8]} shows the controls`, odd ? () => startWizard(st) : openPanel, odd ? 12 : 4);
        continue;
      }
      st.raw = gp; read(gp, st);
      if (st.hit.some(Boolean) || Math.hypot(st.lx, st.ly) > 0.4 || Math.hypot(st.rx, st.ry) > 0.4) setMode(true);
    }
    for (const [i, st] of slots) if (!seen.has(i)) {
      slots.delete(i); Pad.list = [...slots.values()];
      chip(`${st.label} disconnected`, 'Turn it back on, or use touch or keys', null, 5);
      if (wizard && wizard.st === st) endWizard();
      if (!Pad.list.length) setMode(false);
      if (opts.onlost) opts.onlost();
    }
    for (const st of Pad.list) st.nav = menuDir(st, dt);
    if (wizard) { stepWizard(); return; }
    if (keysUi) {
      for (const st of Pad.list) {
        if (st.nav) nav.move(st.nav, keysUi.o);
        if (st.hit[Pad.ok(st)]) nav.go(keysUi.o); else if (st.hit[Pad.back(st)] || st.hit[2]) keysUi.rub(); else if (st.hit[9]) keysUi.done();
        if (!keysUi) return;
      }
      nav.keep(keysUi.o); return;
    }
    if (panel) {
      for (const st of Pad.list) { if (st.nav) nav.move(st.nav, panel); if (st.hit[Pad.ok(st)]) nav.go(panel); if (st.hit[Pad.back(st)] || st.hit[8] || st.hit[9]) { closePanel(); break; } }
      if (panel) nav.keep(panel);
      return;
    }
    if (Pad.list.some((st) => st.hit[8])) { openPanel(); return; }
    // after an overlay closes, wait for every button to come up so nothing leaks into the game
    if (neutral) { if (Pad.list.some((st) => st.held.some(Boolean))) { for (const st of Pad.list) { st.hit.fill(false); st.held = st.held.slice(); st.nav = null; } if (++neutral < 90) return; } neutral = 0; }
    const root = opts.menu ? opts.menu() : null;
    if (root) {
      for (const st of Pad.list) {
        if (st.nav) nav.move(st.nav, root);
        if (Math.abs(st.ry) > 0.3) nav.scroll(root, st.ry * 900 * dt);
        if (st.hit[Pad.ok(st)]) { nav.go(root); break; }
        if (st.hit[Pad.back(st)] && opts.onback) { opts.onback(root); break; }
        if (st.hit[9] && opts.onstart) { opts.onstart(root); break; }
      }
      const r2 = opts.menu(); if (r2 && Pad.active) nav.keep(r2);
    } else { nav.clear(); }
    if (opts.frame) opts.frame(Pad.list, dt, root);
  }

  // ---------------------------------------------------------------- moving around on-page menus
  // Also used for arrow keys, so menus work with a TV remote or a keyboard with no mouse.
  const nav = Pad.nav = {
    el: null, root: null, at: null, box: null,
    // the scrolling box an element sits in, if any (the page itself counts when it scrolls)
    scroller(e) {
      for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const s = getComputedStyle(p);
        if ((/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2) || (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 2)) return p;
        if (s.position === 'fixed') return null;
      }
      const d = document.documentElement;
      return d.scrollHeight > innerHeight + 4 && !/hidden|clip/.test(getComputedStyle(document.body).overflowY + getComputedStyle(d).overflowY) ? d : null;
    },
    items(root) {
      return [...root.querySelectorAll('button, a[href], input, select, summary, [tabindex="0"]')].filter((e) => {
        if (e.disabled || e.type === 'file' || e.type === 'hidden' || e.closest('[hidden]')) return false;
        if (e.closest('[aria-hidden="true"], [inert]')) return false;
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        if (r.width <= 3 || r.height <= 3 || s.visibility === 'hidden' || s.pointerEvents === 'none') return false;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) return !opts.covered || !nav.covered(e, x, y);
        const box = nav.scroller(e); if (!box) return false;
        return !opts.covered || !nav.covered(box, ...nav.mid(box)); // a list still under a closing screen can wait
      });
    },
    // games that draw panels over live buttons set `covered: true`, so hidden buttons are skipped
    covered(e, x, y) { const h = document.elementFromPoint(x, y); return !!h && !h.closest('.pad-chip') && !(h === e || e.contains(h) || h.contains(e)); },
    mid(e) { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
    set(e, root) {
      if (nav.el && nav.el !== e) nav.el.classList.remove('pad-focus');
      nav.el = e; nav.root = root;
      if (!e) return;
      e.classList.add('pad-focus');
      if (nav.scroller(e)) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });   // never shift a fixed game stage
      if (e.tagName !== 'INPUT' || e.type === 'range') e.focus({ preventScroll: true });
      nav.at = nav.mid(e);
    },
    clear() { if (nav.el) nav.el.classList.remove('pad-focus'); nav.el = null; nav.root = null; },
    // Keep something sensible highlighted, even when the game redraws the menu under us
    keep(root) {
      if (nav.root === root && nav.el && nav.el.isConnected && !nav.el.disabled && nav.el.getClientRects().length && !(opts.covered && nav.covered(nav.el, ...nav.mid(nav.el)) && !nav.scroller(nav.el))) { if (!nav.el.classList.contains('pad-focus')) nav.el.classList.add('pad-focus'); return nav.el; }
      const items = nav.items(root); if (!items.length) { nav.clear(); return null; }
      let e = null;
      if (nav.root === root && nav.at) { let bd = 1e9; for (const it of items) { const [x, y] = nav.mid(it), d = Math.hypot(x - nav.at[0], y - nav.at[1]); if (d < bd) { bd = d; e = it; } } }
      else { for (const s of opts.first || []) if ((e = items.find((it) => it.matches(s)))) break; e = e || items[0]; }
      nav.set(e, root); return e;
    },
    move(dir, root) {
      const had = nav.root === root && nav.el && nav.el.isConnected;
      const cur = nav.keep(root); if (!cur) return;
      if (!had) return;                                   // first press only shows where you are
      if (cur.type === 'range' && (dir === 'left' || dir === 'right')) {
        const min = +cur.min || 0, max = cur.max === '' ? 100 : +cur.max, step = cur.step === 'any' || !+cur.step ? 1 : +cur.step;
        const jump = Math.max(step, Math.round((max - min) / 25 / step) * step);
        put(cur, Math.min(max, Math.max(min, +cur.value + (dir === 'right' ? jump : -jump)))); return;
      }
      const c = cur.getBoundingClientRect(), v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
      let best = null, bs = 1e9;
      for (const it of nav.items(root)) {
        if (it === cur) continue;
        const r = it.getBoundingClientRect();
        const main = v[0] ? (v[0] > 0 ? r.left - c.right : c.left - r.right) : (v[1] > 0 ? r.top - c.bottom : c.top - r.bottom);
        const fwd = ((r.left + r.right - c.left - c.right) * v[0] + (r.top + r.bottom - c.top - c.bottom) * v[1]) / 2;
        if (fwd <= 4 || main < -Math.min(v[0] ? c.width : c.height, v[0] ? r.width : r.height) * 0.6) continue;
        const gap = v[0] ? Math.max(0, r.top - c.bottom, c.top - r.bottom) : Math.max(0, r.left - c.right, c.left - r.right);
        const off = v[0] ? Math.abs(r.top + r.bottom - c.top - c.bottom) / 2 : Math.abs(r.left + r.right - c.left - c.right) / 2;
        const s = Math.max(0, main) + gap * 3 + off * 0.3;
        if (s < bs) { bs = s; best = it; }
      }
      if (best) nav.set(best, root);
    },
    go(root) { const e = nav.keep(root); if (!e) return; if (e.tagName === 'SELECT') put(e, e.options[(e.selectedIndex + 1) % e.options.length].value); else if (e.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit|color)$/.test(e.type)) { if (Pad.active) openKeys(e); else e.focus(); } else if (e.type !== 'range') e.click(); },
    scroll(root, dy) { let e = nav.el || root; while (e && e !== document.body) { if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollTop += dy; return; } e = e.parentElement; } window.scrollBy(0, dy); },
  };
  window.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
    if (e.code === 'F2') { e.preventDefault(); panel ? closePanel() : openPanel(); return; }
    if (keysUi) { if (e.key === 'Escape' || e.key === 'Enter' && !(e.target.closest && e.target.closest('.pad-keys'))) { e.preventDefault(); keysUi.done(); } e.stopImmediatePropagation(); return; }
    if (panel || wizard) { if (e.key === 'Escape' || e.key === 'GoBack') { e.preventDefault(); e.stopImmediatePropagation(); wizard ? endWizard() : closePanel(); return; } if (!e.key.startsWith('Arrow')) { e.stopImmediatePropagation(); return; } }
    const root = panel || (wizard ? null : opts.menu ? opts.menu() : null);
    // Enter or Space on a highlighted button presses only that button, never a game action behind it
    if (root && /^(Enter|Space|NumpadEnter)$/.test(e.code) && e.target.closest && e.target.closest('button, summary') && root.contains(e.target)) { if (!(opts.ownKeys && e.target.closest(opts.ownKeys))) e.stopImmediatePropagation(); return; }
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (!root || !dir || (typing && (dir === 'left' || dir === 'right'))) return;
    if (e.target.type === 'range' && (dir === 'left' || dir === 'right')) return;
    e.preventDefault(); e.stopImmediatePropagation(); nav.move(dir, root);
  }, true);

  // ---------------------------------------------------------------- small on-screen notes, controls panel, button set-up
  const css = document.createElement('style');
  css.textContent = `
.pad-focus{outline:4px solid #ffb300!important;outline-offset:3px!important;box-shadow:0 0 0 3px #201305,0 0 0 9px #ffb30066!important;scroll-margin:70px}
.pad-chip{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:9998;display:flex;flex-wrap:wrap;gap:2px 12px;align-items:center;justify-content:center;max-width:calc(100vw - 24px);padding:10px 16px;border:0;border-radius:14px;background:#201305;color:#fff;font:600 15px/1.3 system-ui,sans-serif;text-align:center;box-shadow:0 6px 24px #0006;letter-spacing:0;text-transform:none}
.pad-chip small{font:500 13px/1.3 system-ui,sans-serif;color:#ffd48a}
.pad-over{position:fixed;inset:0;z-index:9999;display:flex;padding:12px;background:#0d0803cc;overflow:auto;touch-action:auto;color:#201305;font:400 15px/1.4 system-ui,sans-serif;text-align:left}
.pad-box{margin:auto;width:min(620px,100%);background:#fff8ea;border-radius:16px;padding:18px 20px;box-sizing:border-box}
.pad-box h2{margin:0 0 4px;font:700 22px/1.2 system-ui,sans-serif;color:#201305;letter-spacing:0;text-shadow:none}
.pad-box p{margin:0 0 12px;color:#5d4a33;font:400 14px/1.4 system-ui,sans-serif}
.pad-box table{width:100%;border-collapse:collapse;font:400 14px/1.35 system-ui,sans-serif}
.pad-box th{text-align:left;font-weight:600;font-size:13px;color:#5d4a33;padding:4px 8px 4px 0}
.pad-box td{padding:6px 8px 6px 0;border-top:1px solid #e6d8bd;vertical-align:top}.pad-box td:nth-child(2){font-weight:700}
.pad-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.pad-row button{all:unset;box-sizing:border-box;cursor:pointer;min-height:44px;padding:10px 18px;border-radius:10px;background:#201305;color:#fff;font:600 15px/1.4 system-ui,sans-serif}
.pad-row button.alt{background:#eadbc0;color:#201305}
.pad-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:8px}.pad-grid button{all:unset;box-sizing:border-box;cursor:pointer;min-height:44px;border-radius:10px;background:#eadbc0;color:#201305;font:600 19px/44px system-ui,sans-serif;text-align:center}.pad-keys>p:last-child{margin:12px 0 0}
.pad-big{margin:14px 0!important;font:700 26px/1.2 system-ui,sans-serif!important;color:#b04a00!important}`;
  document.head.appendChild(css);
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  let chipEl = null, chipT = 0;
  function chip(text, sub, fn, secs) {
    if (chipEl) chipEl.remove();
    clearTimeout(chipT);
    chipEl = make(fn ? 'button' : 'div', 'pad-chip', text); if (sub) chipEl.appendChild(make('small', '', sub));
    chipEl.setAttribute('role', 'status');
    for (const ev of ['pointerdown', 'mousedown', 'touchstart']) chipEl.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    if (!fn) chipEl.style.pointerEvents = 'none';
    if (fn) chipEl.addEventListener('click', (e) => { e.stopPropagation(); chipEl.remove(); fn(); });
    document.body.appendChild(chipEl); chipT = setTimeout(() => chipEl && chipEl.remove(), secs * 1000);
  }
  function overlay() {
    const o = make('div', 'pad-over'), box = make('div', 'pad-box'); o.appendChild(box);
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'click', 'wheel']) o.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    document.body.appendChild(o); return [o, box];
  }
  function button(row, text, fn, alt) { const x = make('button', alt ? 'alt' : '', text); x.type = 'button'; x.addEventListener('click', fn); row.appendChild(x); return x; }
  function openPanel() {
    if (panel || wizard || keysUi) return;
    if (chipEl) chipEl.remove();
    if (document.exitPointerLock) try { document.exitPointerLock(); } catch (e) { /* ignore */ }
    if (opts.onpanel) opts.onpanel(true);
    const [o, box] = overlay(); panel = o;
    const p = Pad.list[0];
    box.appendChild(make('h2', '', 'Controls'));
    box.appendChild(make('p', '', Pad.blocked ? 'This browser or viewer does not let the page use controllers. Open the game in its own tab in Chrome, Edge or Safari. Touch and keyboard work here.'
      : p ? Pad.list.map((q, i) => `Player ${i + 1}: ${q.label}`).join(' · ')
        : 'No controller yet. Connect one by Bluetooth or USB, then press any button on it. Xbox, PlayStation, Switch, 8BitDo and clip-on phone controllers all work.'));
    const t = make('table'), h = make('tr'); [ 'Action', p ? p.label.replace(' controller', '') : 'Controller', 'Keyboard'].forEach((s) => h.appendChild(make('th', '', s))); t.appendChild(h);
    const say = (s) => String(s).replace(/\{(\d+)\}/g, (_, n) => Pad.name(+n)).replace('{ok}', Pad.okName()).replace('{back}', Pad.backName());
    for (const r of (typeof opts.rows === 'function' ? opts.rows() : opts.rows) || []) { const tr = make('tr'); [r[0], say(r[1]), r[2]].forEach((s) => tr.appendChild(make('td', '', s))); t.appendChild(tr); }
    box.appendChild(t);
    const row = make('div', 'pad-row'); box.appendChild(row);
    button(row, 'Back to the game', closePanel);
    if (p) button(row, 'Buttons mixed up? Set it up', () => { const st = Pad.list[0]; closePanel(); if (st) startWizard(st); }, true);
    if (p && maps[p.id]) button(row, 'Use the standard layout', () => { delete maps[p.id]; saveMaps(); closePanel(); chip('Standard layout restored', '', null, 3); }, true);
    nav.clear(); nav.root = panel; if (Pad.active) nav.keep(panel);
  }
  // An on-screen keyboard, so names and numbers can be typed with a controller
  function openKeys(input, onDone) {
    if (keysUi) return;
    const [o, box] = overlay(); box.classList.add('pad-keys');
    const num = /numeric|decimal|tel/.test(input.inputMode) || /number|tel/.test(input.type), lab = input.getAttribute('aria-label') || input.placeholder || 'Type here';
    box.appendChild(make('h2', '', lab)); const show = make('p', 'pad-big', ''); box.appendChild(show);
    let up = !input.value;
    const max = input.maxLength > 0 ? input.maxLength : 60, grid = make('div', 'pad-grid'), letters = [];
    const paint = () => { show.textContent = (input.value || '') + '▏'; for (const k of letters) k.textContent = up ? k.dataset.k.toUpperCase() : k.dataset.k; };
    const add = (c) => { if (input.value.length < max) put(input, input.value + c); up = c === ' '; paint(); };
    for (const c of num ? '1234567890.' : 'abcdefghijklmnopqrstuvwxyz') { const k = button(grid, c, () => add(up ? c.toUpperCase() : c), true); k.dataset.k = c; if (!num) letters.push(k); }
    box.appendChild(grid);
    const row = make('div', 'pad-row'); box.appendChild(row);
    const rub = () => { put(input, input.value.slice(0, -1)); up = !input.value; paint(); };
    const done = () => { o.remove(); keysUi = null; nav.clear(); neutral = 1; const back = opts.menu && opts.menu(); if (back && back.contains(input)) nav.set(input, back); if (input.getAttribute('role') === 'combobox') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); if (onDone) onDone(); };
    button(row, 'Done', done); if (!num) { button(row, 'Space', () => add(' '), true); button(row, 'Aa', () => { up = !up; paint(); }, true); }
    button(row, 'Delete', rub, true);
    box.appendChild(make('p', '', `${Pad.okName()} types, ${Pad.backName()} deletes, ${Pad.name(9)} finishes`));
    keysUi = { o, rub, done }; paint(); nav.clear(); nav.root = o;
  }
  function closePanel() { if (!panel) return; panel.remove(); panel = null; nav.clear(); neutral = 1; if (opts.onpanel) opts.onpanel(false); }

  const STEPS = [['the bottom face button', 'btn', 0], ['the right face button', 'btn', 1], ['the left face button', 'btn', 2], ['the top face button', 'btn', 3],
    ['the left bumper', 'btn', 4], ['the right bumper', 'btn', 5], ['the left trigger', 'btn', 6], ['the right trigger', 'btn', 7], ['Select, View or minus', 'btn', 8], ['Start, Menu or plus', 'btn', 9],
    ['the left stick to the right', 'ax', 0], ['the left stick down', 'ax', 1], ['the right stick to the right', 'ax', 2], ['the right stick down', 'ax', 3]];
  function startWizard(st) {
    const [o, box] = overlay();
    if (opts.onpanel) opts.onpanel(true);
    wizard = { st, o, i: 0, wait: true, rest: null, map: { btn: new Array(12).fill(null), ax: [9999, 9999, 9999, 9999], hat: 9 } };
    box.appendChild(make('h2', '', 'Set up this controller')); wizard.count = make('p', '', ''); box.appendChild(wizard.count);
    wizard.big = make('p', 'pad-big', ''); box.appendChild(wizard.big);
    const row = make('div', 'pad-row'); box.appendChild(row);
    button(row, 'Skip, it has none', () => next(null)); button(row, 'Cancel', endWizard, true);
    show();
  }
  function show() { const s = STEPS[wizard.i]; wizard.count.textContent = `Step ${wizard.i + 1} of ${STEPS.length}. Let go of everything between steps.`; wizard.big.textContent = (s[1] === 'ax' ? 'Push ' : 'Press ') + s[0]; }
  function next(m) {
    const [, kind, n] = STEPS[wizard.i]; if (m) wizard.map[kind][n] = m;
    wizard.wait = true; wizard.i++;
    if (wizard.i < STEPS.length) { show(); return; }
    // a pad the browser already knows keeps its own d-pad numbers
    maps[wizard.st.id] = Object.assign(wizard.map, wizard.st.raw.mapping === 'standard' ? { hat: undefined, dbtn: true } : {}); saveMaps(); endWizard(); chip('Controller saved', 'It will be remembered on this device', null, 4);
  }
  function endWizard() { if (!wizard) return; wizard.o.remove(); wizard = null; neutral = 1; if (opts.onpanel) opts.onpanel(false); }
  function stepWizard() {
    const gp = wizard.st.raw, W = wizard, isAx = STEPS[W.i][1] === 'ax';
    if (!W.rest) W.rest = gp.axes.slice();
    const down = gp.buttons.findIndex((x, i) => btnVal(gp, i) > 0.5);
    let ax = -1; for (let i = 0; i < gp.axes.length; i++) if (Math.abs(gp.axes[i] - W.rest[i]) > 0.6 && Math.abs(W.rest[i]) <= 1.01 && Math.abs(gp.axes[i]) > 0.5) { ax = i; break; }
    if (W.wait) { if (down < 0 && ax < 0) W.wait = false; return; }
    if (isAx) { if (ax >= 0) next({ a: ax, s: Math.sign(gp.axes[ax] - W.rest[ax]) }); return; }
    if (down >= 0) next({ b: down }); else if (ax >= 0) next({ a: ax, s: Math.sign(gp.axes[ax] - W.rest[ax]) });
  }
  requestAnimationFrame(function loop(now) { requestAnimationFrame(loop); try { poll(now); } catch (e) { if (!loop.warned) { loop.warned = true; console.error('controller', e); } } });
})();
