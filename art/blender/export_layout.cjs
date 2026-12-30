// Writes layout.json, the sign pictures and the generated textures from the game, for showcase.py.
//   python3 -m http.server 8000 &   then   node art/blender/export_layout.cjs [http://localhost:8000]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const url = process.argv[2] || "http://localhost:8000";
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage();
  await p.addInitScript(() => { window.requestAnimationFrame = () => 0; let s = 5; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
  await p.route("**/src/main.js", async (r) => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()) + "\nwindow.__W = W;" }); });
  await p.goto(url + "/index.html");
  await p.waitForFunction(() => window.__W, null, { polling: 200 });
  const out = await p.evaluate(async () => {
    const TX = await import("./src/textures.js"), WM = await import("./src/world.js");
    const pictures = {}, tex = {};
    const pieces = window.__W.layout.map((q, i) => {
      if (!q.board) return q;
      const n = `sign${String(i).padStart(3, "0")}.png`;
      pictures[n] = q.board.toDataURL();
      return { ...q, board: n };
    });
    for (const [n, f] of Object.entries({ earth: "earth", tile: "roofTiles", plank: "planks", stone: "stonework", imigongo: "imigongo", mat: "mat", brownfloor: "brownFloor", dirt: "dirt" })) tex[n + ".png"] = TX[f]().image.toDataURL();
    const boards = {};
    for (const k in WM.ROOMS) boards[k] = { ...WM.ROOMS[k].board, yaw: WM.ROOMS[k].boardYaw };
    return { pictures, tex, layout: { pieces, boards, mats: window.__W.mats, seats: window.__W.seats.map(({ x, z, yaw, room }) => ({ x, z, yaw, room })) } };
  });
  await b.close();
  const save = (dir, all) => { fs.mkdirSync(dir, { recursive: true }); for (const n in all) fs.writeFileSync(path.join(dir, n), Buffer.from(all[n].split(",")[1], "base64")); };
  fs.rmSync(path.join(__dirname, "textures/signs"), { recursive: true, force: true });
  save(path.join(__dirname, "textures/signs"), out.pictures);
  save(path.join(__dirname, "textures"), out.tex);
  fs.writeFileSync(path.join(__dirname, "layout.json"), JSON.stringify(out.layout, (k, v) => (typeof v === "number" ? +v.toFixed(4) : v)));
  console.log(out.layout.pieces.length, "pieces,", Object.keys(out.pictures).length, "signs");
})();
