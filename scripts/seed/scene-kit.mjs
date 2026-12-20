// RR-484 · a small drawing kit: flat, original SVG scenes made in code. No photo, no outside file, no real person.
// A scene is 640 × 360. People stand on (x, y) = the point between their feet; s scales them (1 = about 150 high).
export const W = 640, H = 360;
export const C = { ink: "#2b2a33", line: "#5a5666", wall: "#f3ead9", wall2: "#e3ecef", floor: "#d9c3a0", floor2: "#c9d2d6", wood: "#b98553", wood2: "#8f6238", red: "#c8483b", orange: "#e58a35", yellow: "#f2c443", green: "#4f9a62", teal: "#3a8d8f", blue: "#3f6fb0", navy: "#2d3f66", purple: "#7a5a9b", pink: "#e3a0a6", grey: "#9aa1a8", light: "#e9edf0", white: "#ffffff", sky: "#bfe0f2", night: "#27304f", grass: "#93c47a", road: "#7f858c" };
const SKIN = ["#f1c9a5", "#d9a074", "#a86f45", "#7a4a2c", "#ecc19c"];
const HAIR = ["#3a2a20", "#1f1a1a", "#8a5a2c", "#d1a24a", "#b9b9bd", "#6b3a22"];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n = (v) => Math.round(v * 10) / 10;

export const rect = (x, y, w, h, fill, r = 0, extra = "") => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${fill}" ${extra}/>`;
export const circle = (x, y, r, fill, extra = "") => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
export const line = (x1, y1, x2, y2, stroke = C.line, w = 3) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
export const path = (d, fill = "none", stroke = "none", w = 3) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const text = (x, y, s, size = 14, fill = C.ink, anchor = "middle", weight = 600) => `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-family="Arial, Helvetica, sans-serif" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`;
export const at = (x, y, s, ...k) => `<g transform="translate(${n(x)} ${n(y)}) scale(${s})">${k.join("")}</g>`;

/* places */
export const room = (wall = C.wall, floor = C.floor, y = 250) => rect(0, 0, W, H, wall) + rect(0, y, W, H - y, floor) + rect(0, y - 5, W, 5, "#00000018");
export const outside = ({ sky = C.sky, ground = C.road, y = 240 } = {}) => rect(0, 0, W, H, sky) + rect(0, y, W, H - y, ground);
export const win = (x, y, w = 90, h = 70, sky = C.sky) => rect(x - 5, y - 5, w + 10, h + 10, C.white, 3) + rect(x, y, w, h, sky) + line(x + w / 2, y, x + w / 2, y + h, C.white, 4) + line(x, y + h / 2, x + w, y + h / 2, C.white, 4);
export const door = (x, y, w = 62, h = 130, fill = C.teal, open = false) => rect(x - 5, y - h - 5, w + 10, h + 5, C.white) + rect(x, y - h, w, h, open ? "#4a4350" : fill, 2) + (open ? "" : circle(x + w - 10, y - h / 2, 3.5, C.yellow));
export const sign = (x, y, s, { w, fill = C.white, ink = C.ink, size = 15 } = {}) => { const L = String(s).split("\n"), ww = w ?? Math.max(...L.map((l) => l.length)) * size * 0.6 + 18, h = L.length * (size + 4) + 10; return rect(x - ww / 2, y, ww, h, fill, 4, `stroke="${C.line}" stroke-width="2"`) + L.map((l, i) => text(x, y + size + 3 + i * (size + 4), l, size, ink)).join(""); };
export const wallClock = (x, y, h, m = 0, r = 20) => circle(x, y, r, C.white, `stroke="${C.ink}" stroke-width="3"`) + line(x, y, x + r * 0.5 * Math.sin(((h % 12) + m / 60) * Math.PI / 6), y - r * 0.5 * Math.cos(((h % 12) + m / 60) * Math.PI / 6), C.ink, 3.5) + line(x, y, x + r * 0.75 * Math.sin(m * Math.PI / 30), y - r * 0.75 * Math.cos(m * Math.PI / 30), C.ink, 2.5);
export const house = (x, y, w, h, fill = "#b96a4c", roof = "#7b3f35") => rect(x, y - h, w, h, fill) + path(`M${x - 8} ${y - h} L${x + w / 2} ${y - h - w * 0.45} L${x + w + 8} ${y - h} Z`, roof) + rect(x + w * 0.12, y - h * 0.85, w * 0.28, h * 0.3, C.sky, 1, `stroke="#fff" stroke-width="3"`) + rect(x + w * 0.6, y - h * 0.85, w * 0.28, h * 0.3, C.sky, 1, `stroke="#fff" stroke-width="3"`) + rect(x + w * 0.4, y - h * 0.48, w * 0.22, h * 0.48, C.teal);
export const flats = (x, y, w, h, fill = "#c9b59b", cols = 4, rows = 6) => rect(x, y - h, w, h, fill) + Array.from({ length: cols * rows }, (_, i) => rect(x + (w / cols) * (i % cols) + w / cols * 0.2, y - h + (h / rows) * Math.floor(i / cols) + h / rows * 0.2, w / cols * 0.6, h / rows * 0.5, C.sky, 1)).join("");
export const tree = (x, y, s = 1) => at(x, y, s, rect(-5, -45, 10, 45, C.wood2), circle(0, -70, 30, C.green), circle(-20, -55, 20, "#5cab70"), circle(20, -55, 20, "#5cab70"));
export const bus = (x, y, label = "8") => rect(x, y - 92, 210, 78, C.yellow, 10) + [0, 1, 2, 3].map((i) => rect(x + 14 + i * 40, y - 80, 33, 30, C.sky, 3)).join("") + rect(x + 174, y - 80, 24, 60, C.sky, 3) + sign(x + 105, y - 46, label, { w: 60, size: 14, fill: C.ink, ink: C.yellow }) + circle(x + 45, y - 12, 14, C.ink) + circle(x + 165, y - 12, 14, C.ink) + circle(x + 45, y - 12, 6, C.grey) + circle(x + 165, y - 12, 6, C.grey);
export const car = (x, y, fill = C.blue, s = 1) => at(x, y, s, rect(0, -34, 110, 24, fill, 7), path("M18 -34 L34 -56 L78 -56 L94 -34 Z", fill), path("M30 -36 L40 -51 L54 -51 L54 -36 Z", C.sky), path("M59 -36 L59 -51 L74 -51 L84 -36 Z", C.sky), circle(26, -10, 11, C.ink), circle(84, -10, 11, C.ink), circle(26, -10, 5, C.grey), circle(84, -10, 5, C.grey));

/* things */
export const counter = (x, y, w, h = 62, fill = C.wood, top = C.wood2) => rect(x, y - h, w, h, fill) + rect(x - 6, y - h - 8, w + 12, 10, top, 3);
export const table = (x, y, w, h = 56, fill = C.wood) => rect(x, y - h, w, 8, fill, 2) + rect(x + 8, y - h + 8, 7, h - 8, C.wood2) + rect(x + w - 15, y - h + 8, 7, h - 8, C.wood2);
export const chair = (x, y, dir = 1, fill = C.navy) => rect(x - 18, y - 42, 36, 7, fill, 2) + rect(dir > 0 ? x - 20 : x + 14, y - 92, 6, 54, fill, 2) + line(x - 14, y - 36, x - 14, y, C.line, 4) + line(x + 14, y - 36, x + 14, y, C.line, 4);
export const sofa = (x, y, w = 200, fill = C.teal) => rect(x, y - 92, w, 62, fill, 12) + rect(x - 14, y - 66, 28, 58, fill, 9) + rect(x + w - 14, y - 66, 28, 58, fill, 9) + rect(x + 8, y - 46, w - 16, 36, "#57a3a5", 6);
export const shelf = (x, y, w, h, rows = 3, colours = [C.red, C.yellow, C.green, C.blue, C.orange, C.pink], kind = "box") => rect(x, y - h, w, h, "#f7f2e8", 2, `stroke="${C.wood2}" stroke-width="4"`) + Array.from({ length: rows }, (_, r) => { const yy = y - h + (h / rows) * (r + 1); const k = Math.floor((w - 12) / 18); return Array.from({ length: k }, (_, i) => kind === "book" ? rect(x + 8 + i * 18 + (i % 3), yy - 30 - (i % 4) * 2, 12, 28 + (i % 4) * 2, colours[(i + r * 2) % colours.length], 1) : kind === "bread" ? `<ellipse cx="${x + 16 + i * 18}" cy="${yy - 10}" rx="9" ry="7" fill="${["#c98a45", "#a8642c", "#dda85e"][(i + r) % 3]}"/>` : rect(x + 8 + i * 18, yy - 22, 14, 20, colours[(i + r * 2) % colours.length], 2)).join("") + rect(x, yy - 3, w, 4, C.wood2); }).join("");
export const plant = (x, y, s = 1) => at(x, y, s, path("M0 -20 Q-26 -50 -20 -70 M0 -20 Q0 -60 4 -82 M0 -20 Q24 -46 24 -66", "none", C.green, 9), path("M-14 -22 L14 -22 L10 0 L-10 0 Z", C.red));
export const board = (x, y, w, h, words = [], fill = "#2f5d50", ink = C.white) => rect(x, y, w, h, fill, 3, `stroke="${C.wood}" stroke-width="6"`) + words.map((s, i) => text(x + w / 2, y + 28 + i * 24, s, 17, ink)).join("");
export const screen = (x, y, w, h, inner = "", fill = "#22303c") => rect(x - 4, y - 4, w + 8, h + 8, C.ink, 5) + rect(x, y, w, h, fill, 2) + inner;
export const laptop = (x, y, s = 1) => at(x, y, s, path("M-24 -2 L24 -2 L30 4 L-30 4 Z", C.grey), rect(-22, -32, 44, 30, C.ink, 3), rect(-19, -29, 38, 24, C.sky, 1));
export const phone = (x, y, s = 1, inner = C.sky) => at(x, y, s, rect(-6, -11, 12, 22, C.ink, 3), rect(-4.5, -8, 9, 15, inner, 1));
export const paper = (x, y, s = 1, fill = C.white) => at(x, y, s, rect(-9, -12, 18, 24, fill, 1, `stroke="${C.line}" stroke-width="1.5"`), line(-5, -6, 5, -6, C.grey, 1.5), line(-5, -1, 5, -1, C.grey, 1.5), line(-5, 4, 3, 4, C.grey, 1.5));
export const flowers = (x, y, s = 1) => at(x, y, s, path("M0 4 L-8 -12 M0 4 L0 -16 M0 4 L8 -12", "none", C.green, 3), circle(-9, -16, 6, C.red), circle(0, -21, 6, C.yellow), circle(9, -16, 6, C.pink), path("M-7 0 L7 0 L3 14 L-3 14 Z", "#d8c8ee"));
export const bag = (x, y, fill = C.orange, s = 1) => at(x, y, s, path("M-6 -22 Q0 -34 6 -22", "none", C.ink, 2.5), path("M-13 -22 L13 -22 L11 0 L-11 0 Z", fill));
export const box = (x, y, w = 30, h = 22, fill = "#c99a62") => rect(x - w / 2, y - h, w, h, fill, 2) + rect(x - 3, y - h, 6, h, "#e5cfa6");
export const bin = (x, y, fill = C.green, label = "") => rect(x - 24, y - 72, 48, 72, fill, 5) + rect(x - 28, y - 80, 56, 11, fill, 4, `stroke="#00000030" stroke-width="2"`) + (label ? text(x, y - 34, label, 12, C.white) : "");
export const bike = (x, y, { s = 1, fill = C.red, flat = false } = {}) => at(x, y, s, [-30, 30].map((cx, i) => circle(cx, flat && i ? -16 : -19, 19, "none", `stroke="${C.ink}" stroke-width="4"`)).join(""), flat ? rect(14, -4, 32, 5, C.ink, 2) : "", path("M-30 -19 L-8 -50 L20 -50 L2 -19 L-30 -19 M-8 -50 L2 -19 M20 -50 L30 -19 M20 -50 L18 -64 L30 -66 M-8 -50 L-11 -60", "none", fill, 4.5), rect(-20, -64, 18, 5, C.ink, 2));
export const pot = (x, y, s = 1, fill = C.grey) => at(x, y, s, rect(-22, -24, 44, 24, fill, 4), rect(-26, -27, 52, 5, C.ink, 2), path("M-8 -34 Q-13 -42 -8 -50 M4 -34 Q-1 -42 4 -50", "none", "#ffffffaa", 3));
export const cup = (x, y, s = 1) => at(x, y, s, rect(-6, -12, 12, 12, C.white, 2, `stroke="${C.line}" stroke-width="1.5"`), path("M6 -10 Q12 -6 6 -3", "none", C.line, 2));
export const ball = (x, y, r = 10) => circle(x, y - r, r, C.white, `stroke="${C.ink}" stroke-width="2"`) + path(`M${x - r * 0.4} ${y - r * 1.3} L${x + r * 0.4} ${y - r * 1.3} L${x} ${y - r * 0.6} Z`, C.ink);
export const dog = (x, y, s = 1) => at(x, y, s, rect(-24, -32, 40, 17, "#a8703f", 8), circle(20, -36, 10, "#a8703f"), path("M14 -45 L12 -32", "none", "#7a4d28", 6), circle(23, -38, 1.8, C.ink), path("M-24 -28 Q-34 -38 -30 -44", "none", "#a8703f", 5), line(-18, -18, -18, 0, "#a8703f", 5), line(10, -18, 10, 0, "#a8703f", 5));
export const stall = (x, y, w, awn = C.red, goods = [C.orange, C.green, C.red]) => Array.from({ length: Math.round(w / 20) }, (_, i) => rect(x + i * 20, y - 138, 20, 22, i % 2 ? C.white : awn)).join("") + line(x + 4, y - 116, x + 4, y, C.wood2, 5) + line(x + w - 4, y - 116, x + w - 4, y, C.wood2, 5) + rect(x, y - 52, w, 52, C.wood) + Array.from({ length: Math.floor(w / 15) }, (_, i) => circle(x + 9 + i * 15, y - 57, 8, goods[Math.floor((i * 15) / (w / goods.length))] ?? goods[0])).join("");
export const photo = (x, y, w, h, inner) => `<g><clipPath id="p${n(x)}-${n(y)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath><g clip-path="url(#p${n(x)}-${n(y)})"><g transform="translate(${x} ${y}) scale(${n(w) / W * 1} ${n(h) / H * 1})">${inner}</g></g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="none" stroke="${C.white}" stroke-width="7"/><rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="8" fill="none" stroke="${C.line}" stroke-width="1.5"/></g>`;
/** a part of a full scene, cropped to fit a photo frame: inner is drawn for 640 × 360, the crop starts at cx */
export const crop = (x, y, w, h, inner, cx = 0, cy = 0, zoom = h / H) => { const id = `c${n(x)}-${n(y)}`; return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath><g clip-path="url(#${id})"><g transform="translate(${n(x - cx * zoom)} ${n(y - cy * zoom)}) scale(${n(zoom * 1000) / 1000})">${inner}</g></g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="none" stroke="${C.white}" stroke-width="6"/><rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="8" fill="none" stroke="${C.line}" stroke-width="1.5"/>`; };

/* people. l / r = where the left and right hand are: a name or [x, y] from the feet */
const HANDS = { down: [25, -54], front: [13, -74], point: [60, -104], up: [30, -158], wave: [40, -150], phone: [17, -124], throat: [5, -106], hip: [17, -62], reach: [46, -80], give: [54, -84] };
export function person(x, y, o = {}) {
  const { s = 1, skin = 0, hair = 0, cut = "short", top = C.blue, legs = C.navy, l = "down", r = "down", sit = 0, skirt = false, apron, vest, hat, tie, badge, smile = true, look = 0, glasses = false, beard = false, dress, hold = "", uniform = false } = o;
  const sk = SKIN[skin], hc = HAIR[hair], seat = sit ? 26 : 0, g = [];
  const pick = (v) => (Array.isArray(v) ? v : HANDS[v] ?? HANDS.down);
  const hand = (v, side) => { const p = pick(v); return Array.isArray(v) ? p : [p[0] * side, p[1]]; };
  const arm = (v, side) => { const [hx, hy] = hand(v, side), sx = 19 * side, sy = -101, mx = (sx + hx) / 2 + (Math.abs(hx - sx) < 22 ? 9 * side : 0), my = (sy + hy) / 2 + 7; return path(`M${sx} ${sy} Q${n(mx)} ${n(my)} ${hx} ${hy}`, "none", top, 11) + circle(hx, hy, 6, sk); };
  if (cut === "long") g.push(path("M-19 -134 Q-23 -100 -17 -94 L17 -94 Q23 -100 19 -134 Z", hc));
  if (sit) g.push(path(`M${-10} -52 L${-10 + 30 * sit} -50 L${-10 + 30 * sit} -24`, "none", legs, 14), path(`M10 -52 L${10 + 30 * sit} -50 L${10 + 30 * sit} -24`, "none", legs, 14), rect(-14 + 30 * sit + (sit > 0 ? 0 : -8), -28, 18, 8, C.ink, 3), rect(6 + 30 * sit + (sit > 0 ? 0 : -8), -28, 18, 8, C.ink, 3));
  else if (skirt) g.push(line(-8, -40, -8, -6, sk, 8), line(8, -40, 8, -6, sk, 8), path("M-18 -58 L18 -58 L25 -26 L-25 -26 Z", legs), rect(-16, -7, 15, 7, C.ink, 3), rect(2, -7, 15, 7, C.ink, 3));
  else g.push(line(-9, -52, -10, -6, legs, 14), line(9, -52, 10, -6, legs, 14), rect(-20, -8, 18, 8, C.ink, 3), rect(2, -8, 18, 8, C.ink, 3));
  g.push(rect(-6, -114, 12, 12, sk), path("M-22 -98 Q-22 -108 -12 -108 L12 -108 Q22 -108 22 -98 L20 -50 L-20 -50 Z", dress ?? top));
  if (uniform) g.push(line(0, -106, 0, -52, "#ffffff66", 2), circle(-10, -90, 3, C.yellow));
  if (tie) g.push(path("M0 -107 L4 -96 L0 -78 L-4 -96 Z", tie));
  if (vest) g.push(path("M-22 -98 Q-22 -108 -12 -108 L-4 -108 L-4 -50 L-20 -50 Z M22 -98 Q22 -108 12 -108 L4 -108 L4 -50 L20 -50 Z", vest), line(-20, -74, 20, -74, "#f5f5f5", 4));
  if (apron) g.push(path("M-12 -96 L12 -96 L17 -40 L-17 -40 Z", apron), line(-12, -96, -8, -108, apron, 3), line(12, -96, 8, -108, apron, 3));
  if (badge) g.push(rect(6, -94, 11, 8, C.white, 1, `stroke="${C.line}"`));
  g.push(arm(l, -1), arm(r, 1));
  g.push(circle(0, -129, 17, sk));
  if (cut === "short") g.push(path("M-17.5 -128 Q-19 -149 0 -149 Q19 -149 17.5 -128 Q12 -139 0 -139 Q-12 -139 -17.5 -128 Z", hc));
  if (cut === "long" || cut === "bun") g.push(path("M-18 -124 Q-20 -149 0 -149 Q20 -149 18 -124 Q14 -138 0 -139 Q-14 -138 -18 -124 Z", hc));
  if (cut === "bun") g.push(circle(0, -152, 8, hc));
  if (cut === "bald") g.push(path("M-17 -126 Q-19 -136 -14 -140 M17 -126 Q19 -136 14 -140", "none", hc, 4));
  if (cut === "scarf") g.push(path("M-19 -122 Q-22 -151 0 -151 Q22 -151 19 -122 Q17 -102 0 -101 Q-17 -102 -19 -122 M-12 -126 Q-12 -116 0 -114 Q12 -116 12 -126 Q12 -140 0 -140 Q-12 -140 -12 -126 Z", o.scarf ?? C.purple).replace("<path", `<path fill-rule="evenodd"`));
  if (hat === "cap") g.push(path("M-18 -136 Q-16 -152 0 -152 Q16 -152 18 -136 Z", o.hatFill ?? C.navy), rect(look >= 0 ? -2 : -26, -138, 28, 5, o.hatFill ?? C.navy, 2));
  if (hat === "helmet") g.push(path("M-20 -134 Q-18 -156 0 -156 Q18 -156 20 -134 Z", o.hatFill ?? C.yellow), rect(-23, -136, 46, 5, o.hatFill ?? C.yellow, 2));
  if (hat === "chef") g.push(rect(-14, -158, 28, 16, C.white, 2), circle(-9, -160, 9, C.white), circle(9, -160, 9, C.white), circle(0, -164, 10, C.white));
  if (beard) g.push(path("M-15 -124 Q-12 -110 0 -110 Q12 -110 15 -124 Q8 -118 0 -118 Q-8 -118 -15 -124 Z", hc));
  const e = look * 4;
  g.push(circle(-6 + e, -130, 2, C.ink), circle(6 + e, -130, 2, C.ink), smile ? path(`M${-5 + e} -121 Q${e} -117 ${5 + e} -121`, "none", C.ink, 1.8) : path(`M${-5 + e} -119 Q${e} -122 ${5 + e} -119`, "none", C.ink, 1.8));
  if (glasses) g.push(circle(-6 + e, -130, 5, "none", `stroke="${C.ink}" stroke-width="1.5"`), circle(6 + e, -130, 5, "none", `stroke="${C.ink}" stroke-width="1.5"`));
  if (typeof hold === "function") g.push(hold(hand(l, -1), hand(r, 1))); else g.push(hold);
  return at(x, y + seat * s, s, ...g);
}
export const svg = (label, ...parts) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>\n`;

/* charts with invented data, labelled */
export const barChart = (title, rows, unit, note) => { const max = Math.max(...rows.map((r) => r[1])) * 1.15, bw = 420 / rows.length; return rect(0, 0, W, H, C.white) + text(320, 34, title, 19) + [0, 1, 2, 3, 4].map((i) => line(110, 290 - i * 55, 570, 290 - i * 55, "#dde2e6", 1.5)).join("") + rows.map(([l, v], i) => rect(130 + i * bw + bw * 0.16, 290 - (v / max) * 230, bw * 0.62, (v / max) * 230, C.blue, 3) + text(130 + i * bw + bw * 0.47, 290 - (v / max) * 230 - 7, `${v}${unit}`, 15) + text(130 + i * bw + bw * 0.47, 310, l, 14, C.ink, "middle", 400)).join("") + line(110, 290, 570, 290, C.ink, 2) + text(320, 345, note, 13, C.line, "middle", 400); };
export const lineChart = (title, rows, note) => { const max = Math.max(...rows.map((r) => r[1])) * 1.15, px = (i) => 110 + (450 / (rows.length - 1)) * i, py = (v) => 290 - (v / max) * 225; return rect(0, 0, W, H, C.white) + text(320, 34, title, 19) + [0, 1, 2, 3, 4].map((i) => line(90, 290 - i * 55, 580, 290 - i * 55, "#dde2e6", 1.5)).join("") + path(rows.map((r, i) => `${i ? "L" : "M"}${n(px(i))} ${n(py(r[1]))}`).join(" "), "none", C.blue, 4) + rows.map(([l, v], i) => circle(px(i), py(v), 5, C.blue) + text(px(i), py(v) - 11, v, 13) + text(px(i), 310, l, 14, C.ink, "middle", 400)).join("") + line(90, 290, 580, 290, C.ink, 2) + text(320, 345, note, 13, C.line, "middle", 400); };
