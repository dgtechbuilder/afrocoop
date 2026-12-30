// Settings, and the choice of game version. Every version loads this same file, right after pad.js:
//   <script src="versions/list.js"></script>
//   <script src="versions/picker.js" data-version="latest"></script>
// First visit: "choose your version", then the usual menu to choose a side. Later visits open the version chosen last.
(function () {
  "use strict";
  const me = document.currentScript, KEY = "noise-makers-version";
  const here = me.dataset.version, list = window.GAME_VERSIONS;
  const folder = new URL("./", me.src).href, root = new URL("../", me.src).href;
  const load = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const save = (id) => { try { localStorage.setItem(KEY, id); } catch (e) { /* storage unavailable: the choice lasts for this visit */ } };
  const find = (id) => list.find((v) => v.id === id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (cls, text, fn) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return b; };

  const css = el("link"); css.rel = "stylesheet"; css.href = folder + "picker.css";
  document.head.appendChild(css);

  // "#chosen" follows a choice to the next page, so it holds even where the browser keeps nothing
  const justChose = location.hash === "#chosen";
  if (justChose) try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* keep the hash */ }
  const go = (v, hash) => location.replace(root + v.path + "index.html" + hash);
  const never = new Promise(() => {});

  // The version cards, used by both onboarding and settings. Returns the box and a way to read the pick.
  function cards(start, onpick) {
    let picked = start;
    const box = el("div", "versions");
    box.setAttribute("role", "group"); box.setAttribute("aria-label", "Game version");
    const all = list.map((v) => {
      const b = button("version", "", () => { picked = v.id; mark(); onpick(find(picked)); });
      b.dataset.id = v.id;
      const img = el("img"); img.src = folder + "images/" + v.image; img.alt = ""; img.width = 480; img.height = 270;
      const words = el("span", "version-words"), name = el("span", "version-name", v.name);
      if (v.tag) name.appendChild(el("span", "version-tag", v.tag));
      words.append(name, el("span", "version-text", v.text));
      b.append(img, words); box.appendChild(b);
      return b;
    });
    const mark = () => all.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === picked)));
    mark();
    return { box, get picked() { return find(picked); }, reset() { picked = start; mark(); onpick(find(start)); } };
  }
  function screen(id) {
    const s = el("div", "screen"), card = el("div", "card");
    s.id = id; s.setAttribute("role", "dialog"); s.setAttribute("aria-modal", "true");
    s.appendChild(card); card.appendChild(el("div", "kente"));
    return [s, card];
  }

  // ---------------------------------------------------------------- first visit
  function onboard() {
    return new Promise((done) => {
      const [s, card] = screen("onboarding");
      const title = el("h2", "", "Choose your game version"); title.id = "onboarding-title";
      s.setAttribute("aria-labelledby", title.id);
      const next = button("", "", () => {
        const v = pick.picked;
        save(v.id);
        if (v.id !== here) { waiting = false; go(v, "#chosen"); return; }
        waiting = false; s.remove(); sideStep(); done();
      });
      const label = (v) => { next.textContent = "Continue with " + v.name; };
      const pick = cards(here, label);
      label(pick.picked);
      const row = el("div", "version-row"); row.appendChild(next);
      card.append(el("p", "step", "Step 1 of 2"), title, el("p", "tag", "You can change this any time in Settings."), pick.box, row, el("div", "kente"));
      document.body.appendChild(s);
      // The game isn't running yet, so read controllers here until it is
      let waiting = true;
      window.Pad?.init({ menu: () => s, first: [".version[aria-pressed=true]"] });
      const tick = (t) => { if (!waiting) return; window.Pad?.poll(t); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
  }
  function sideStep() {
    const roles = document.querySelector("#menu .roles");
    if (!roles) return;
    const p = el("p", "step", "Step 2 of 2: choose your side");
    roles.before(p);
    roles.addEventListener("click", () => p.remove(), { once: true });
  }

  // ---------------------------------------------------------------- settings
  let open = false, from = null;
  const [panel, card] = screen("settings");
  panel.classList.add("hidden");
  {
    const title = el("h2", "", "Settings"); title.id = "settings-title";
    panel.setAttribute("aria-labelledby", title.id);
    const row = el("div", "version-row");
    const change = button("", "", () => { const v = pick.picked; save(v.id); go(v, "#chosen"); });
    const note = el("p", "version-note");
    const show = (v) => {
      row.classList.toggle("hidden", v.id === here);
      change.textContent = "Switch to " + v.name;
      note.textContent = v.id === here ? "You're playing " + v.name + "."
        : inLesson() ? "Switching ends the lesson you're in." : "The game reloads in " + v.name + ".";
    };
    const pick = cards(here, show);
    row.append(change);
    const last = el("div", "version-row last"); last.append(button("ghost", "Close", hide));
    const extra = el("div", "version-row");
    // main.js wires up every .sound-btn on the page, this one included
    const sound = el("button", "sound-btn ghost", "Sound: on"); sound.type = "button";
    extra.append(sound);
    if (window.Feel) { // versions from before feel.js don't have it
      const fx = button("ghost", Feel.label, () => { Feel.cycle(); fx.textContent = Feel.label; });
      extra.append(fx);
    }
    extra.append(button("ghost", "All controls", () => window.Pad?.openPanel()));
    card.append(title, el("h3", "", "Game version"), pick.box, note, row, el("h3", "", "Sound and controls"), extra, last, el("div", "kente"));
    panel.reset = pick.reset;
  }
  function inLesson() { const p = document.getElementById("pause"); return !!p && !p.classList.contains("hidden"); }
  function reveal() {
    from = document.activeElement;
    open = true; panel.reset(); panel.classList.remove("hidden"); panel.scrollTop = 0;
    panel.querySelector(".version[aria-pressed=true]").focus({ preventScroll: true });
  }
  function hide() { open = false; panel.classList.add("hidden"); from?.focus?.({ preventScroll: true }); }
  document.body.appendChild(panel);
  for (const id of ["menu", "pause"]) {
    const s = document.querySelector(`#${id} .sound-btn`);
    if (s) s.after(button("settings-btn ghost", "Settings", reveal));
  }
  window.addEventListener("keydown", (e) => {
    if (!open || window.Pad?.busy) return;
    if (e.key === "Escape") { e.preventDefault(); hide(); }
    // nothing typed here should reach the game behind; arrows still move between buttons (pad.js)
    if (!e.key.startsWith("Arrow")) e.stopImmediatePropagation();
  }, true);
  // Controllers and arrow keys use the settings screen while it's open
  if (window.Pad) {
    const init = Pad.init;
    Pad.init = (o) => init({
      ...o,
      menu: () => (open ? panel : o.menu ? o.menu() : null),
      first: [".version[aria-pressed=true]", ...(o.first || [])],
      onback: (r) => (open ? hide() : o.onback?.(r)),
      onstart: (r) => (open ? hide() : o.onstart?.(r)),
    });
  }

  // ---------------------------------------------------------------- which version to open
  // boot.js at the root waits for `ready`, so nobody downloads a school they didn't pick
  const chosen = justChose ? here : load();
  let ready = Promise.resolve();
  if (here !== "latest") save(here);               // opened by its own link: that is the choice
  else if (!chosen) ready = onboard();
  else if (chosen !== here && find(chosen)) { go(find(chosen), ""); ready = never; }
  if (justChose) sideStep();
  window.Versions = { ready, open: reveal };
})();
