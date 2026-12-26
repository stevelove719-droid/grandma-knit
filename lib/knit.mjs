// Turns Grandma's choices into a stitch chart, and the chart into an SVG that knits itself.
import { MOTIFS, SIZE, YARN, glyph } from './motifs.mjs';

const W = 58; // stitches across the body
const SW = 17; // stitches across a sleeve
const CW = 8; // one stitch, in SVG units
const CH = 7;

const grid = (w, h, colour) => Array.from({ length: h }, () => Array(w).fill(colour));

function stamp(rows, x, y, picture) {
  picture.forEach((line, dy) => [...line].forEach((c, dx) => {
    if (c !== '.' && rows[y + dy]?.[x + dx] !== undefined) rows[y + dy][x + dx] = c;
  }));
}

/** Knits text three stitches wide, centred. Returns false when it doesn't fit. */
function write(rows, y, words, colour) {
  const width = words.length * 4 - 1;
  if (width > rows[0].length) return false;
  const left = Math.floor((rows[0].length - width) / 2);
  [...words].forEach((ch, i) => [...glyph(ch)].forEach((bit, n) => {
    if (bit === '1') rows[y + Math.floor(n / 3)][left + i * 4 + (n % 3)] = colour;
  }));
  return true;
}

const light = new Set(['W', 'Y', 'P', 'O', 'T', 'S']);
const onTop = (yarn) => (light.has(yarn) ? 'K' : 'W');

const BANDS = [
  (x, y, { bands, trim }) => ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0 ? trim : bands), // diamonds
  (x, y, { bands, trim }) => ((Math.floor(x / 3) + y) % 2 ? bands : trim), // checks
  (x, y, { bands, trim }) => ((x + (y % 2 ? 2 : 0)) % 4 < 2 ? trim : bands), // brickwork
];

const rgb = (yarn) => [1, 3, 5].map((i) => parseInt(YARN[yarn].slice(i, i + 2), 16));
const tooClose = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 95;

/** A yarn for the patch behind a picture that would get lost on the body, or null when it shows up well. */
export function patchFor(motif, { body, bands, trim }) {
  const stitches = MOTIFS[motif].join('').replaceAll('.', '');
  const lost = (yarn) => [...stitches].filter((c) => tooClose(c, yarn)).length / stitches.length;
  if (lost(body) < 0.3) return null;
  return ['W', trim, bands, 'K'].filter((c) => !tooClose(c, body)).sort((a, b) => lost(a) - lost(b))[0];
}

/** The stitch charts for the body and one sleeve. */
export function chart({ yarn, motifs, words }, login) {
  const rows = [];
  const add = (h, paint) => {
    const from = rows.length;
    for (let y = 0; y < h; y++) rows.push(Array.from({ length: W }, (_, x) => paint(x, y)));
    return from;
  };
  const plain = () => yarn.body;
  const band = (n) => (x, y) => BANDS[n % BANDS.length](x, y, yarn);
  // Two rows of three, filled from the chest down. A short list repeats, as Grandma does.
  const slots = Array.from({ length: 6 }, (_, i) => motifs[i % motifs.length]);
  const pictures = (y, three) => three.forEach((m, i) => {
    const x = 3 + i * (SIZE + 6);
    const patch = patchFor(m.motif, yarn);
    if (patch) for (let dy = -1; dy <= SIZE; dy++) rows[y + dy].fill(patch, x - 1, x + SIZE + 1);
    stamp(rows, x, y, MOTIFS[m.motif]);
  });

  add(5, plain);
  add(3, band(0));
  pictures(add(SIZE + 2, plain) + 1, slots.slice(0, 3));
  const text = add(9, () => yarn.bands);
  rows[text].fill(yarn.trim);
  rows[text + 8].fill(yarn.trim);
  write(rows, text + 2, words, onTop(yarn.bands));
  pictures(add(SIZE + 2, plain) + 1, slots.slice(3));
  add(3, band(1));
  const name = add(7, plain);
  if (!write(rows, name + 1, login, onTop(yarn.body))) write(rows, name + 1, login.slice(0, 14), onTop(yarn.body));
  add(5, (x) => (x % 4 < 2 ? yarn.trim : yarn.bands)); // ribbing

  // A round neck.
  for (let y = 0; y < 6; y++) {
    const half = Math.round(Math.sqrt(1 - (y / 6) ** 2) * 9);
    for (let x = W / 2 - half; x < W / 2 + half; x++) rows[y][x] = null;
  }

  const sleeve = grid(SW, 50, yarn.body);
  sleeve.forEach((row, y) => {
    if (y % 10 > 6) row.forEach((_, x) => { row[x] = BANDS[Math.floor(y / 10) % 3](x, y, yarn); });
    if (y > 44) row.forEach((_, x) => { row[x] = x % 4 < 2 ? yarn.trim : yarn.bands; });
    // Column 0 is the outside of the arm: sloped at the shoulder, narrowing to the cuff.
    row.forEach((_, x) => {
      const out = SW - 1 - x;
      if (y < out * 0.4 + Math.max(0, out - 11) * 0.7 || x < Math.floor(y / 9)) row[x] = null;
    });
  });
  return { body: rows, sleeve };
}

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One path per colour and row. Each stitch is a little V, a touch larger than its cell so no gaps show. */
function knitRows(rows, total) {
  return rows.map((row, y) => {
    const runs = {};
    row.forEach((c, x) => { if (c) (runs[c] ??= []).push(x); });
    const paths = Object.entries(runs).map(([c, xs]) => {
      const d = xs.map((x) => `M${x * CW} ${y * CH}l4 4.6 4-4.6v5.2l-4 4.8-4-4.8z`).join('');
      return `<path fill="${YARN[c]}" d="${d}"/>`;
    }).join('');
    // Knitted from the hem up.
    return `<g class="row" style="--n:${total - y}">${paths}</g>`;
  }).join('');
}

function backing(rows, colour) {
  const d = rows.map((row, y) => {
    const spans = [];
    row.forEach((c, x) => {
      if (!c) return;
      const last = spans.at(-1);
      if (last && last[1] === x) last[1]++; else spans.push([x, x + 1]);
    });
    return spans.map(([a, b]) => `M${a * CW} ${y * CH}h${(b - a) * CW}v${CH + 0.5}h${(a - b) * CW}z`).join('');
  }).join('');
  return `<path class="backing" fill="${colour}" d="${d}"/>`;
}

const pompom = (x, y, colour, r = 13) => {
  const tufts = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return `<circle cx="${(x + Math.cos(a) * r * 0.75).toFixed(1)}" cy="${(y + Math.sin(a) * r * 0.75).toFixed(1)}" r="${(r * 0.36).toFixed(1)}"/>`;
  }).join('');
  return `<g class="extra pom" fill="${colour}"><circle cx="${x}" cy="${y}" r="${r * 0.8}"/>${tufts}</g>`;
};

/** The finished sweater. Safe to put in a page: all text is escaped and nothing in it runs. */
export function drawSweater(sweater, login, year) {
  const { body, sleeve } = chart(sweater, login);
  const { yarn, motifs } = sweater;
  const bw = W * CW;
  const bh = body.length * CH;
  const sw = SW * CW;
  const left = 208;
  const top = 46;
  const dark = 'rgba(0,0,0,.28)';
  const total = body.length;
  const arm = (side) => {
    const x = side < 0 ? left + 8 : left + bw - 8;
    const wrist = (Math.floor(sleeve.length / 9) * CW + sw) / 2;
    // The right sleeve is the left one, mirrored about the shoulder.
    return `<g transform="translate(${x} ${top + 2}) scale(${-side} 1) rotate(21)"><g transform="translate(${-sw} 0)">${backing(sleeve, YARN[yarn.body])}<g>${knitRows(sleeve, total)}</g>${backing(sleeve, dark).replace('class="backing"', 'class="backing shade" opacity=".45"')}${pompom(wrist, sleeve.length * CH + 8, YARN[yarn.trim], 15)}</g></g>`;
  };

  // A string of bulbs sags across the chest, over the first band.
  const bulbs = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10;
    return [left + 14 + t * (bw - 28), top + 34 + Math.sin(t * Math.PI) * 40 - 6];
  });
  const cord = `<path class="extra" d="M${bulbs.map(([x, y]) => `${x.toFixed(1)} ${(y - 5).toFixed(1)}`).join('L')}" fill="none" stroke="#123d22" stroke-width="3"/>`;
  const bulbColours = [YARN.R, YARN.Y, YARN.U, YARN.P, YARN.G];
  const lights = bulbs.map(([x, y], i) => `<g class="extra bulb" style="--i:${i % 4}"><rect x="${(x - 3).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="6" height="6" fill="#123d22"/><ellipse cx="${x.toFixed(1)}" cy="${(y + 6).toFixed(1)}" rx="6" ry="9" fill="${bulbColours[i % 5]}"/><ellipse cx="${(x - 2).toFixed(1)}" cy="${(y + 3).toFixed(1)}" rx="1.6" ry="3" fill="#fff" opacity=".8"/></g>`).join('');

  // The collar: ribbed, round, and a bit too tight.
  const cx = left + bw / 2;
  const ribs = Array.from({ length: 23 }, (_, i) => {
    const a = Math.PI * (i / 22);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return `<path d="M${(cx + c * 70).toFixed(1)} ${(top - 2 + s * 40).toFixed(1)}L${(cx + c * 86).toFixed(1)} ${(top - 2 + s * 55).toFixed(1)}"/>`;
  }).join('');
  const collar = `<g class="extra"><path d="M${cx - 78} ${top - 4}a78 48 0 0 0 156 0" fill="none" stroke="${YARN[yarn.trim]}" stroke-width="18" stroke-linecap="round"/><g stroke="${YARN[yarn.bands]}" stroke-width="4" stroke-linecap="round">${ribs}</g></g>`;

  const hem = Array.from({ length: 7 }, (_, i) => pompom(left + 30 + (i * (bw - 60)) / 6, top + bh + 10, [YARN[yarn.trim], YARN.W, YARN[yarn.bands]][i % 3], 12)).join('');
  const label = `An ugly sweater for ${login}, ${year}: ${motifs.map((m) => m.motif).join(', ')}. It says ${sweater.words}.`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bw + left * 2} ${bh + top + 40}" role="img" aria-label="${escape(label)}" class="sweater">`
    + arm(-1) + arm(1)
    + `<g transform="translate(${left} ${top})">${backing(body, YARN[yarn.body])}${knitRows(body, total)}</g>`
    + cord + lights + collar + hem + '</svg>';
}
