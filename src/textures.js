// Procedural canvas textures: uniforms, walls, floors, posters and the chalkboard.
import * as THREE from "three";

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function toTexture(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}

// Blue and white gingham, the classic school dress check.
export function gingham(color = "#3d7fd1", repeat = 3) {
  const [c, g] = canvas(64, 64);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = color;
  g.globalAlpha = 0.55;
  g.fillRect(0, 0, 32, 64);
  g.fillRect(0, 0, 64, 32);
  g.globalAlpha = 0.45;
  g.fillRect(0, 0, 32, 32);
  return toTexture(c, repeat, repeat);
}

// Thin vertical stripes for some shirts and pinafores.
export function stripes(base, line, repeat = 4) {
  const [c, g] = canvas(32, 32);
  g.fillStyle = base;
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = line;
  g.fillRect(0, 0, 8, 32);
  return toTexture(c, repeat, 1);
}

// A bold wax-print style pattern for teachers' outfits.
export function waxPrint(bg, a, b) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const cx = 32 + x * 64;
      const cy = 32 + y * 64;
      for (let r = 28; r > 0; r -= 8) {
        g.fillStyle = (r / 8) % 2 ? a : b;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.fillStyle = a;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(i * 32 + 16, 64);
    g.lineTo(i * 32 + 24, 56);
    g.lineTo(i * 32 + 32, 64);
    g.lineTo(i * 32 + 24, 72);
    g.fill();
  }
  return toTexture(c, 2, 2);
}

// Polished red-oxide concrete floor, common in older schools.
export function redFloor() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#a8432f";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "70,20,10" : "210,120,90"},${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, Math.random() * 20 + 2, Math.random() * 6 + 1);
  }
  g.strokeStyle = "rgba(60,15,5,0.35)";
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  return toTexture(c, 9, 9);
}

export function dirt() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#c98a52";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const s = Math.random() * 3 + 1;
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "120,70,30" : "235,185,130"},${Math.random() * 0.35})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  return toTexture(c, 10, 10);
}

// Cream upper wall, blue painted lower band, a little worn paint.
export function wall(lower = "#3f8fc9") {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#f4e7c4";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = lower;
  g.fillRect(0, 256 * 0.728, 256, 256 * 0.272);
  g.fillStyle = "#1f4f7a";
  g.fillRect(0, 256 * 0.728 - 5, 256, 5);
  for (let i = 0; i < 18; i++) {
    g.fillStyle = `rgba(150,120,80,${Math.random() * 0.18})`;
    g.beginPath();
    g.ellipse(Math.random() * 256, Math.random() * 256, Math.random() * 14 + 3, Math.random() * 8 + 2, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = toTexture(c, 1, 1);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function corrugated() {
  const [c, g] = canvas(64, 64);
  for (let x = 0; x < 64; x++) {
    const v = 150 + Math.sin((x / 64) * Math.PI * 8) * 40;
    g.fillStyle = `rgb(${v + 20},${v * 0.75},${v * 0.55})`;
    g.fillRect(x, 0, 1, 64);
  }
  return toTexture(c, 12, 1);
}

function wrapText(g, text, x, y, maxW, lh) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, y);
      line = w;
      y += lh;
    } else {
      line = test;
    }
  }
  g.fillText(line, x, y);
}

// Funny classroom posters.
export function poster(title, body, bg, fg, icon = "") {
  const [c, g] = canvas(256, 340);
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 340);
  g.strokeStyle = fg;
  g.lineWidth = 8;
  g.strokeRect(8, 8, 240, 324);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.font = "bold 30px 'Trebuchet MS', sans-serif";
  wrapText(g, title, 128, 58, 220, 34);
  if (icon) {
    g.font = "80px serif";
    g.fillText(icon, 128, 210);
  }
  g.font = "bold 19px 'Trebuchet MS', sans-serif";
  wrapText(g, body, 128, icon ? 262 : 170, 220, 24);
  // Sellotape corners
  g.fillStyle = "rgba(255,255,230,0.7)";
  g.fillRect(0, 0, 40, 16);
  g.fillRect(216, 0, 40, 16);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function chalkboard(room) {
  const [c, g] = canvas(1024, 400);
  g.fillStyle = "#24402e";
  g.fillRect(0, 0, 1024, 400);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * 1024, Math.random() * 400, Math.random() * 200, Math.random() * 40);
  }
  g.fillStyle = "#f2f2e6";
  g.font = "28px 'Comic Sans MS', 'Segoe Print', cursive";
  g.fillText("Date: Thursday", 30, 50);
  g.fillText(room === "A" ? "Subject: Mathematics" : "Subject: Agriculture", 30, 92);
  g.font = "36px 'Comic Sans MS', 'Segoe Print', cursive";
  if (room === "A") {
    g.fillText("Topic: Fractions", 300, 160);
    g.fillText("1/2 + 1/4 = 3/4", 300, 220);
    g.fillText("2/3 of 9 = ?", 300, 275);
  } else {
    g.fillText("Topic: Soil Erosion", 300, 160);
    g.fillText("Causes: 1. Wind  2. Water", 300, 220);
    g.fillText("3. Students running!", 300, 275);
  }
  // Side column: the famous list
  g.strokeStyle = "#f2f2e6";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(820, 20);
  g.lineTo(820, 380);
  g.stroke();
  g.font = "bold 26px 'Comic Sans MS', cursive";
  g.fillStyle = "#ffd36b";
  g.fillText("NOISE MAKERS", 836, 54, 176);
  g.fillStyle = "#f2f2e6";
  g.font = "24px 'Comic Sans MS', cursive";
  g.fillText("1. ________", 840, 100);
  g.fillText("2. ________", 840, 140);
  g.fillText("3. ________", 840, 180);
  g.fillText("Duty: Grp 4", 836, 360);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function sign(lines, bg = "#1f4f7a", fg = "#ffffff") {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = "#f2c230";
  g.lineWidth = 12;
  g.strokeRect(10, 10, 1004, 236);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.font = "bold 84px 'Trebuchet MS', sans-serif";
  g.fillText(lines[0], 512, 120);
  g.font = "italic 44px 'Trebuchet MS', sans-serif";
  g.fillStyle = "#f2c230";
  g.fillText(lines[1], 512, 200);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function flag() {
  const [c, g] = canvas(128, 80);
  g.fillStyle = "#2f6fb5";
  g.fillRect(0, 0, 128, 80);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 30, 128, 20);
  g.fillStyle = "#f2c230";
  g.beginPath();
  g.arc(64, 40, 16, 0, Math.PI * 2);
  g.fill();
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}


// ---------------------------------------------------------------- the circular school
// Seeded, so the walls look the same every time (and match the Blender previews).
function seeded(n) {
  return () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
}

// Rammed earth: thin compacted layers in ochres and red-browns.
export function earth() {
  const [c, g] = canvas(256, 256);
  const r = seeded(7);
  const tones = ["#c98d5e", "#c2835a", "#b87650", "#cf9867", "#bd7d52", "#d3a072", "#b06d49"];
  for (let y = 0, i = 0; y < 256; i++) {
    const h = 12 + r() * 16;
    g.fillStyle = tones[Math.floor(r() * tones.length)];
    g.fillRect(0, y, 256, h + 1);
    g.fillStyle = "rgba(96,48,26,0.28)";
    g.fillRect(0, y, 256, 1.5);
    y += h;
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(255,226,186,${r() * 0.22})` : `rgba(80,38,20,${r() * 0.2})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 4, 1 + r() * 2);
  }
  return toTexture(c, 0.5, 0.5);
}

// Terracotta roof tiles in overlapping rows.
export function roofTiles() {
  const [c, g] = canvas(256, 256);
  const r = seeded(21);
  g.fillStyle = "#7c3a22";
  g.fillRect(0, 0, 256, 256);
  const tones = ["#b9603a", "#c46a41", "#ad5532", "#cb7549", "#a34e2e", "#bf6a45"];
  for (let row = 7; row >= 0; row--) {
    for (let i = -1; i < 9; i++) {
      const x = i * 32 + (row % 2 ? 16 : 0);
      g.fillStyle = tones[Math.floor(r() * tones.length)];
      g.beginPath();
      g.roundRect(x + 1, row * 32 - 6, 30, 36, [0, 0, 9, 9]);
      g.fill();
      g.fillStyle = "rgba(60,20,8,0.35)";
      g.fillRect(x + 1, row * 32 - 6, 30, 5);
    }
  }
  return toTexture(c, 1, 1);
}

// Oiled timber boards.
export function planks() {
  const [c, g] = canvas(256, 256);
  const r = seeded(5);
  const tones = ["#a06a3c", "#96603a", "#aa7444", "#8f5a33"];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = tones[Math.floor(r() * 4)];
    g.fillRect(i * 32, 0, 32, 256);
    for (let k = 0; k < 9; k++) {
      g.fillStyle = `rgba(70,36,14,${r() * 0.22})`;
      g.fillRect(i * 32 + r() * 30, 0, 1 + r() * 2, 256);
    }
    g.fillStyle = "rgba(50,24,8,0.6)";
    g.fillRect(i * 32, 0, 2, 256);
  }
  return toTexture(c, 1, 1);
}

// Quarried stone for the base of the building.
export function stonework() {
  const [c, g] = canvas(256, 256);
  const r = seeded(33);
  g.fillStyle = "#6f6257";
  g.fillRect(0, 0, 256, 256);
  const tones = ["#a39482", "#94867a", "#b0a08c", "#8a7c70", "#a88f78"];
  for (let row = 0; row < 6; row++) {
    let x = -r() * 30;
    while (x < 256) {
      const w = 34 + r() * 40;
      g.fillStyle = tones[Math.floor(r() * 5)];
      g.beginPath();
      g.roundRect(x + 2, row * 42.7 + 2, w - 4, 38, 9);
      g.fill();
      x += w;
    }
  }
  return toTexture(c, 1, 1);
}

// Imigongo: the bold zigzag relief art of eastern Rwanda, where the reference campus stands.
export function imigongo() {
  const [c, g] = canvas(256, 128);
  g.fillStyle = "#f3ead8";
  g.fillRect(0, 0, 256, 128);
  const zig = (y, h, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, y);
    for (let i = 0; i <= 8; i++) g.lineTo(i * 32, y + (i % 2 ? 34 : 0));
    for (let i = 8; i >= 0; i--) g.lineTo(i * 32, y + h + (i % 2 ? 34 : 0));
    g.fill();
  };
  zig(-14, 18, "#2d211b");
  zig(16, 18, "#a8472a");
  zig(46, 18, "#2d211b");
  zig(76, 18, "#a8472a");
  zig(106, 18, "#2d211b");
  return toTexture(c, 1, 1);
}

// Woven sitting mat. It is drawn in greys, so each mat can take its own colour.
export function mat() {
  const [c, g] = canvas(256, 160);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 160);
  for (let y = 0; y < 160; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      if ((x + y) % 16) { g.fillStyle = "rgba(60,40,20,0.14)"; g.fillRect(x, y, 8, 8); }
    }
  }
  g.fillStyle = "rgba(50,25,10,0.55)";
  for (const x of [18, 226]) g.fillRect(x, 0, 12, 160);
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(128, 8 + i * 30); g.lineTo(150, 22 + i * 30); g.lineTo(128, 36 + i * 30); g.lineTo(106, 22 + i * 30);
    g.fill();
  }
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Smooth brown floor for the classes, with fine joints.
export function brownFloor() {
  const [c, g] = canvas(256, 256);
  const r = seeded(9);
  g.fillStyle = "#9a6240";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(70,36,20,${r() * 0.12})` : `rgba(235,180,140,${r() * 0.1})`;
    g.fillRect(r() * 256, r() * 256, r() * 26 + 2, r() * 8 + 1);
  }
  g.strokeStyle = "rgba(60,30,16,0.35)";
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  return toTexture(c, 1, 1);
}

// Text boards: class names above the doors, teachers' names on them, and signs around the compound.
export function label(lines, { w = 512, h = 128, bg = "#5b3418", fg = "#fff6e4", accent = "#e8b64c", size = 58, small = 34 } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = accent;
  g.lineWidth = 6;
  g.strokeRect(7, 7, w - 14, h - 14);
  g.textAlign = "center";
  g.textBaseline = "middle";
  const total = lines.reduce((a, _, i) => a + (i ? small : size) * 1.15, 0);
  let y = h / 2 - total / 2;
  lines.forEach((t, i) => {
    const px = i ? small : size;
    g.font = `bold ${px}px 'Trebuchet MS', 'DejaVu Sans', sans-serif`;
    g.fillStyle = i ? accent : fg;
    g.fillText(t, w / 2, y + px * 0.6, w - 40);
    y += px * 1.15;
  });
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
