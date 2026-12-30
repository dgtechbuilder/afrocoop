/* feel.js: shared game feel for Kunta Content's web games.
   The same file is used in every game, next to pad.js. It has no dependencies and works in classic scripts and modules.

   - Effects setting (Full, Gentle, Off), saved on the device. A phone set to reduce motion starts on Gentle.
       shake = Feel.shake(12)         scale any screen shake
       alpha = Feel.flash(0.5)        scale any flash
       Feel.kick(dx, dy, px)          nudge the camera the way a hit went; add Feel.kx and Feel.ky to the camera
       Feel.update(dt)                once a frame: eases the nudge back
       Feel.cycle(), Feel.label       for a settings button
   - "So close" bar: true progress, the player's best and the goal.
       Feel.bar(ctx, { x, y, w, value, best, label })      canvas
       Feel.barHTML({ value, best, label })                pages
   - Best scores: Feel.best(key, value) saves and returns { best, before, isNew }. `lower` for times.
*/
(function (root) {
  'use strict';
  const KEY = 'kunta-effects', NAMES = ['Off', 'Gentle', 'Full'];
  const SHAKE = [0, 0.35, 1], FLASH = [0, 0.4, 1], KICK = [0, 0, 1];
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage is off: the choice lasts until the page closes */ } },
  };
  let level = 2;
  const saved = store.get(KEY);
  if (saved !== null && NAMES[+saved]) level = +saved;
  else try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) level = 1; } catch (e) { /* no matchMedia */ }
  const clamp = v => Math.max(0, Math.min(1, +v || 0));
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  const Feel = {
    kx: 0, ky: 0,
    get level() { return level; },
    get name() { return NAMES[level]; },
    get label() { return 'Screen effects: ' + NAMES[level]; },
    set(v) { level = Math.max(0, Math.min(2, v | 0)); store.set(KEY, String(level)); return level; },
    cycle() { return Feel.set((level + 2) % 3); }, // Full, Gentle, Off, Full
    shake: v => v * SHAKE[level],
    flash: v => v * FLASH[level],
    get slowmo() { return level > 0; },
    kick(dx, dy, px) {
      const d = Math.hypot(dx, dy), k = px * KICK[level];
      if (d && k) { Feel.kx = dx / d * k; Feel.ky = dy / d * k; }
    },
    update(dt) { const k = Math.exp(-dt * 11); Feel.kx *= k; Feel.ky *= k; if (Math.abs(Feel.kx) + Math.abs(Feel.ky) < 0.05) Feel.kx = Feel.ky = 0; },

    bar(c, o) {
      const { x, y, w, h = 16, color = '#ffd23f', ink = '#fff', back = 'rgba(255,255,255,0.18)', font = 'system-ui, sans-serif', size = 14 } = o;
      const v = clamp(o.value), r = h / 2;
      const pill = (px, pw) => { c.beginPath(); c.moveTo(px + r, y); c.lineTo(px + pw - r, y); c.arc(px + pw - r, y + r, r, -Math.PI / 2, Math.PI / 2); c.lineTo(px + r, y + h); c.arc(px + r, y + r, r, Math.PI / 2, Math.PI * 1.5); c.closePath(); c.fill(); };
      c.save(); c.globalAlpha = 1;
      c.fillStyle = back; pill(x, w);
      if (v > 0) { c.fillStyle = color; pill(x, Math.max(h, w * v)); }
      if (o.best !== undefined && o.best !== null) { const bx = x + w * clamp(o.best); c.fillStyle = ink; c.fillRect(bx - 1.5, y - 4, 3, h + 8); }
      if (o.label) { c.font = '700 ' + size + 'px ' + font; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = ink; c.fillText(o.label, x + w / 2, y + h + 7); }
      c.restore();
    },
    barHTML(o) {
      const p = v => (clamp(v) * 100).toFixed(1) + '%', color = o.color || '#ffd23f', ink = o.ink || 'currentColor';
      const best = o.best !== undefined && o.best !== null ? '<i style="position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1.5px;left:' + p(o.best) + ';background:' + ink + '"></i>' : '';
      return '<div class="feel-bar" role="img" aria-label="' + esc(o.label || '') + '" style="margin:10px auto;max-width:' + (o.width || 420) + 'px">' +
        '<div style="position:relative;height:14px;border-radius:7px;background:' + (o.back || 'rgba(128,128,128,.35)') + '"><b style="display:block;height:100%;border-radius:7px;min-width:14px;width:' + p(o.value) + ';background:' + color + '"></b>' + best + '</div>' +
        '<div style="margin-top:7px;font-weight:700;font-size:14px;text-align:center">' + esc(o.label || '') + '</div></div>';
    },

    best(key, value, lower) {
      const k = 'kunta-best:' + key, raw = store.get(k), before = raw === null || raw === '' || !isFinite(+raw) ? null : +raw;
      const isNew = before === null || (lower ? value < before : value > before);
      if (isNew) store.set(k, String(value));
      return { best: isNew ? value : before, before, isNew };
    },
  };
  root.Feel = Feel;
})(typeof window !== 'undefined' ? window : globalThis);
