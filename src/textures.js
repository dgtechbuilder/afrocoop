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
  g.fillText("NOISE MAKERS", 836, 54);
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
