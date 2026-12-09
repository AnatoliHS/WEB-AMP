// Draws the redesign's grainy images (the heroes, the home hero's halftone circle, the six posters, the four card faces, the footer, the Solutions ribbon and the Approach panels) into src/assets/rd/art/.
// Needs sharp:  npm i --no-save sharp && node utils/redesign-hero-art.mjs
// (or point SHARP at an installed copy: SHARP=/path/to/node_modules/sharp/lib/index.js)
import { unlink, writeFile } from 'node:fs/promises';
const sharp = (await import(process.env.SHARP || 'sharp')).default;

sharp.cache(false); // files are written and read again in one run

const OUT = 'src/assets/rd/art/';
const RED = '#af2014', ORANGE = '#cb6602', AMBER = '#ed9c00', SAND = '#ead7a6';

// The grain: one cell is CELL image pixels. Each speck is a dash 1 to 3 cells wide, cream or black, at varying strength.
const CELL = 3, DENSITY = 0.034;
const CREAM = [255, 244, 214], INK = [13, 10, 10];
function grain(px, seed, py = px, density = DENSITY) {
  const rnd = () => { // mulberry32: the same grain every run
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = Math.ceil(Math.max(px, py) / CELL), buf = Buffer.alloc(n * n * 4);
  for (const color of [INK, CREAM]) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (rnd() > density) continue;
      const len = 1 + (rnd() < 0.45) + (rnd() < 0.15), alpha = 70 + rnd() * 90;
      for (let i = 0; i < len && x + i < n; i++) buf.set([...color, alpha], (y * n + x + i) * 4);
    }
  }
  return sharp(buf, { raw: { width: n, height: n, channels: 4 } })
    .resize(n * CELL, n * CELL, { kernel: 'nearest' }).png().toBuffer()
    .then(b => sharp(b).extract({ left: 0, top: 0, width: px, height: py }).png().toBuffer());
}

// Grain over the art, only where the art is ("atop" keeps the art's own edges)
async function bake(name, art, px, seed, py = px, density = DENSITY) {
  const base = await sharp(art, { density: 144 }).resize(px, py).ensureAlpha().png().toBuffer();
  await sharp(base).composite([{ input: await grain(px, seed, py, density), blend: 'atop' }]).webp({ lossless: true }).toFile(OUT + name + '.webp');
}
// Makes every pixel that is NIGHT in the art see-through again, grain and all
async function cutOut(name, art, w, h) {
  const base = await sharp(art, { density: 144 }).resize(w, h).ensureAlpha().raw().toBuffer();
  const out = await sharp(OUT + name + '.webp').ensureAlpha().raw().toBuffer();
  for (let i = 0; i < base.length; i += 4) if (base[i] < 20 && base[i + 1] < 16 && base[i + 2] < 16) out.fill(0, i, i + 4);
  const webp = await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ lossless: true }).toBuffer();
  await writeFile(OUT + name + '.webp', webp);
}
const svg = (vb, body, ratio = 1) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="${2000 * ratio}" viewBox="${vb}">${body}</svg>`);

// Work: the field of dots, growing along the diagonal, each inside a faint ring showing the size it can grow to
let dots = '';
for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
  const k = c + 5 - r, color = k < 4 ? RED : k < 6 ? ORANGE : k < 8 ? AMBER : SAND;
  const at = `cx="${73.5 + c * 170.6}" cy="${73.5 + r * 170.6}"`, size = 73.3 * (0.3 + k * 0.05);
  dots += `<circle ${at} r="${size}" fill="${color}"/><circle ${at} r="69" fill="none" stroke="${color}" stroke-width="7" stroke-opacity=".5"/>`;
  // The smallest dots have room for a second ring
  if (k < 4) dots += `<circle ${at} r="${(size + 69) / 2}" fill="none" stroke="${color}" stroke-width="5" stroke-opacity=".3"/>`;
}
await bake('dots', svg('0 0 1000 1000', dots), 1000, 11);

// Solutions: the three bars, each with signal arcs rising off its top
const bars = [[RED, 44], [ORANGE, 63], [AMBER, 82]].map(([f, h], i) => {
  const x = i * 35.5, top = 100 - h;
  const arcs = [[6, 2.2, .85], [11, 1.7, .6], [15.5, 1.2, .35]].map(([up, w, o]) => {
    const y = top - up + 14.5, r = 14.5 - w / 2, a = Math.PI / 180 * 38; // the cap's own curve, stopping short of its sides
    const dx = r * Math.cos(a), dy = r * Math.sin(a);
    return `<path d="M${x + 14.5 - dx} ${y - dy}A${r} ${r} 0 0 1 ${x + 14.5 + dx} ${y - dy}" fill="none" stroke="${f}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round"/>`;
  }).join('');
  return `<rect x="${x}" y="${top}" width="29" height="${h}" rx="14.5" fill="${f}"/>${arcs}`;
}).join('');
await bake('bars', svg('0 0 100 100', bars), 1000, 22);

// Contact: the two speech bubbles, each with its outline echoing outwards. The echoes need room, so the image reaches
// 8% past the bubbles on every side (rd.css scales it up by 1.16 to match).
const bubble = 'M26 0H74A26 26 0 0 1 100 26V46A26 26 0 0 1 74 72H44L17.5 92Q14 94.5 14 90V69.07A26 26 0 0 1 0 46V26A26 26 0 0 1 26 0Z';
const voices = [
  { id: 'a', color: AMBER, at: 'translate(0 41.72) scale(.62)', z: .62 },
  { id: 'b', color: RED, at: 'translate(100 0) scale(-.5 .5)', z: .5 }
];
const shape = (v, attrs) => `<path d="${bubble}" transform="${v.at}" stroke-linejoin="round" ${attrs}/>`;
let defs = '', echoes = '', bodies = '';
voices.forEach((v, i) => {
  const other = voices[1 - i];
  [[3, 1.3, .8], [6.3, .9, .45]].forEach(([off, w, o], j) => {
    // An outline: a wide stroke with a narrower one cut out of it, kept clear of the other bubble (amber's also stop at red's echoes, so the two never cross)
    defs += `<mask id="${v.id}${j}" maskUnits="userSpaceOnUse" x="-8" y="-8" width="116" height="116"><g>` +
      shape(v, `fill="#fff" stroke="#fff" stroke-width="${2 * (off + w) / v.z}"`) + shape(v, `fill="#000" stroke="#000" stroke-width="${2 * off / v.z}"`) +
      shape(other, `fill="#000" stroke="#000" stroke-width="${2 * (i ? 2.4 : 9) / other.z}"`) + `</g></mask>`;
    echoes += `<rect x="-8" y="-8" width="116" height="116" fill="${v.color}" fill-opacity="${o}" mask="url(#${v.id}${j})"/>`;
  });
  bodies += shape(v, `fill="${v.color}"`);
});
// Amber has said something (two lines); red is about to answer (three dots)
bodies += `<g fill="none" stroke="${ORANGE}" stroke-width="3" stroke-linecap="round"><path d="M16 58.5H46M16 68H36"/></g>`;
bodies += [65, 75, 85].map(x => `<circle cx="${x}" cy="18" r="2.6" fill="${SAND}"/>`).join('');
await bake('voices', svg('-8 -8 116 116', `<defs>${defs}</defs>${echoes}${bodies}`), 1160, 33);

// Approach: a sunrise. The system is the sun and its arches, the six stages of The AMP Deck are the rays,
// and the stripes under the horizon are its reflection.
const polar = (r, deg) => { const a = deg * Math.PI / 180; return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`; };
let sun = `<path d="M-9 0A9 9 0 0 1 9 0Z" fill="${SAND}"/>`;
[[13, AMBER], [19.4, ORANGE], [25.8, RED], [32.2, '#7d1a12']].forEach(([r, color]) => {
  sun += `<path d="M${-r} 0A${r} ${r} 0 0 1 ${r} 0" fill="none" stroke="${color}" stroke-width="5"/>`;
});
[RED, ORANGE, AMBER, AMBER, ORANGE, RED].forEach((color, i) => {
  const deg = -75 + i * 30;
  sun += `<path d="M${polar(39.2, deg)}L${polar(45.5, deg)}" stroke="${color}" stroke-width="3.4" stroke-linecap="round"/>`;
  // An echo of the arch between this ray and the next
  if (i < 5) sun += `<path d="M${polar(39.2, deg + 6)}A39.2 39.2 0 0 1 ${polar(39.2, deg + 24)}" fill="none" stroke="${color}" stroke-width=".9" stroke-opacity=".5" stroke-linecap="round"/>`;
});
let y = 2.2;
[[4.6, AMBER, .85], [3.9, ORANGE, .75], [3.2, RED, .7], [2.4, RED, .5], [1.6, RED, .35]].forEach(([h, color, o]) => {
  const half = Math.sqrt(34.7 ** 2 - ((y + h / 2) * 1.35) ** 2); // the reflection narrows as it falls away
  sun += `<rect x="${-half}" y="${y}" width="${2 * half}" height="${h}" rx="${h / 2}" fill="${color}" fill-opacity="${o}"/>`;
  y += h + 1.5;
});
await bake('sunrise', svg('-48 -48 96 74', sun, 1480 / 1920), 1000, 66, 771);

// Home: the logo's diagonal stripes (black, red, orange, amber, sand) printed as halftone dots on a 45° screen, with
// no lettering. Full dots in the middle, shrinking away past the rim. The circle's radius is 1; the box runs to 1.2 so
// the fading dots have room (in rd.css the image overhangs the logo's spot by 10% on each side).
{
  const S2 = Math.SQRT1_2, sp = 1 / 17;
  const bands = [['#2c2424', -9, -.59], [RED, -.59, -.19], [ORANGE, -.19, .21], [AMBER, .21, .61], [SAND, .61, 9]];
  let dots = '';
  for (let u = -24; u <= 24; u++) for (let v = -24; v <= 24; v++) {
    const x = (u - v) * sp * S2, y = (u + v) * sp * S2, d = Math.hypot(x, y);
    const f = Math.min(1, Math.max(0, (1.18 - d) / .42)) ** .8;
    if (d > 1.18 || f < .05) continue;
    const t = (x + y) * S2, color = bands.find(([, a, b]) => t >= a && t < b)[0];
    dots += `<circle cx="${x.toFixed(4)}" cy="${y.toFixed(4)}" r="${(sp * .52 * f).toFixed(4)}" fill="${color}"/>`;
  }
  await bake('halftone', svg('-1.2 -1.2 2.4 2.4', dots), 2000, 14);
}

// The six posters (homepage, "What you get"). The same stripes run through all six at the same height, so a row reads as
// one picture; each poster's art sits on top of them. Drawn on a 100 x 100 square.
const BLACK = '#1c1717', DEEP = '#7d1a12';
const stripes = [RED, ORANGE, AMBER, SAND].map((c, i) => `<rect x="-1" y="${62 + i * 6}" width="102" height="6.05" fill="${c}"/>`).join('');
const echo = (body, n = 3) => Array.from({ length: n }, (_, i) => body(i, [.8, .5, .28][i])).join('');
// A little sunrise, for the pictures inside the posters
const scene = (x, y, w, h, id) => `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#${id})">
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${SAND}"/>${[[.46, RED], [.34, ORANGE], [.22, AMBER], [.11, '#fff4d6']].map(([r, c]) =>
  `<circle cx="${x + w / 2}" cy="${y + h * .66}" r="${Math.min(w, h * 1.5) * r}" fill="${c}"/>`).join('')}
  <rect x="${x}" y="${y + h * .66}" width="${w}" height="${h}" fill="${BLACK}"/>
  <rect x="${x}" y="${y + h * .76}" width="${w}" height="${h * .07}" fill="${DEEP}"/><rect x="${x}" y="${y + h * .88}" width="${w}" height="${h * .07}" fill="${DEEP}"/></g>`;

const posters = [
  // The Case Study: you and your customer, and the story where you meet
  [SAND, `<clipPath id="you"><circle cx="36" cy="42" r="25"/></clipPath>
    <circle cx="36" cy="42" r="25" fill="${BLACK}"/><circle cx="64" cy="42" r="25" fill="${ORANGE}"/>
    <circle cx="64" cy="42" r="25" fill="${RED}" clip-path="url(#you)"/>` +
    echo((i, o) => `<circle cx="36" cy="42" r="${20 - i * 5}" fill="none" stroke="${SAND}" stroke-width=".9" stroke-opacity="${o * .5}" clip-path="url(#you)"/>`)],
  // Hero Video: play, with its outline echoing out
  [RED, [[33, '#8f1a10'], [26, '#c9480a'], [19, AMBER]].map(([w, c]) => `<path d="M38 26L38 70L76 48Z" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`).join('') +
    `<path d="M38 26L38 70L76 48Z" fill="${SAND}" stroke="${SAND}" stroke-width="9" stroke-linejoin="round"/>`],
  // Cut-Downs & Ads: one wide film sliced into tall ones
  [ORANGE, [0, 1, 2, 3, 4].map(i => {
    const x = 10 + i * 16.4, dy = [4, -6, 1, -9, 6][i];
    return `<clipPath id="cut${i}"><rect x="${x}" y="24" width="14.4" height="46" rx="2.2"/></clipPath><g transform="translate(0 ${dy})"><rect x="${x - 1}" y="23" width="16.4" height="48" rx="3.2" fill="${BLACK}"/><g clip-path="url(#cut${i})">${scene(10, 24, 80, 46, 'film' + i)}</g></g>`;
  }).join('')],
  // Photo Library: a fan of prints
  [BLACK, [[-17, -13, 5], [14, 13, 4], [-2, 0, 0]].map(([deg, dx, dy], i) =>
    `<g transform="translate(${50 + dx} ${48 + dy}) rotate(${deg})"><rect x="-20" y="-25" width="40" height="50" rx="1.6" fill="${BLACK}"/><rect x="-19" y="-24" width="38" height="48" rx="1.2" fill="#fff4d6"/>${scene(-16, -21, 32, 35, 'print' + i)}</g>`).join('')],
  // The Landing Page: simple blocks and one button, sending out waves
  [AMBER, `<rect x="23" y="13" width="54" height="74" rx="4" fill="${BLACK}"/><rect x="25" y="20" width="50" height="65" rx="2" fill="#fff4d6"/>
    ${[RED, ORANGE, AMBER].map((c, i) => `<circle cx="${28 + i * 4}" cy="16.6" r="1.2" fill="${c}"/>`).join('')}
    ${scene(29, 24, 42, 24, 'page')}
    <rect x="29" y="52" width="34" height="3.4" rx="1.7" fill="${BLACK}"/><rect x="29" y="58" width="25" height="3.4" rx="1.7" fill="${BLACK}" fill-opacity=".45"/>` +
    echo((i, o) => `<rect x="${37 - (i + 1) * 2.4}" y="${70 - (i + 1) * 2.4}" width="${26 + (i + 1) * 4.8}" height="${8 + (i + 1) * 4.8}" rx="${4 + (i + 1) * 2.4}" fill="none" stroke="${RED}" stroke-width=".9" stroke-opacity="${[.7, .4, 0][i]}"/>`) +
    `<rect x="37" y="70" width="26" height="8" rx="4" fill="${RED}"/>`],
  // The Paid Funnel: wide at the top, down to one lead
  [DEEP, [[40, RED], [31, ORANGE], [22, AMBER], [13, SAND]].map(([r, c]) => `<path d="M${50 - r} 17A${r} ${r} 0 0 0 ${50 + r} 17Z" fill="${c}"/>`).join('') +
    `<circle cx="50" cy="75" r="13" fill="${DEEP}"/><circle cx="50" cy="75" r="10.2" fill="none" stroke="${SAND}" stroke-width="1" stroke-opacity=".6"/><circle cx="50" cy="75" r="7" fill="${SAND}"/>`]
];
const names = ['case-study', 'hero-video', 'cut-downs', 'photo-library', 'landing-page', 'paid-funnel'];
for (const [i, [ground, art]] of posters.entries()) {
  await bake('poster-' + names[i], svg('0 0 100 100', `<rect x="-1" y="-1" width="102" height="102" fill="${ground}"/>${stripes}${art}`), 1000, 100 + i);
}

// The four card faces ("How it works"): one scene, the sun higher on each card. The horizon and the stripes under it sit
// at the same height on all four. Drawn on 100 x 140; the corners (top left, bottom right) are kept clear for the numbers.
const HORIZON = 92, CREAM_HEX = '#fff4d6', BROWN = '#3a1b17';
const water = `<rect x="-1" y="${HORIZON}" width="102" height="50" fill="${BLACK}"/>` +
  [RED, ORANGE, AMBER, SAND].map((c, i) => `<rect x="-1" y="${HORIZON + i * 4}" width="102" height="4.05" fill="${c}"/>`).join('') +
  [113, 121, 129].map(y => `<rect x="-1" y="${y}" width="102" height="4" fill="${BROWN}"/>`).join('');
const sky = `<clipPath id="sky"><rect x="-1" y="-1" width="102" height="${HORIZON + 1}"/></clipPath>`;
const sea = `<clipPath id="sea"><rect x="-1" y="${HORIZON}" width="102" height="60"/></clipPath>`;
const discs = (cx, cy, list) => list.map(([r, c]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`).join('');
const on = (r, deg, cx = 50, cy = HORIZON) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];

const faces = [
  // Discovery: the sun a sliver, radar rings sweeping out from it, and the gap they find
  [SAND, (() => {
    const [ax, ay] = on(64, 14), [bx, by] = on(64, 44), [gx, gy] = on(52, 32);
    return `<g clip-path="url(#sky)"><path d="M50 ${HORIZON}L${ax} ${ay}A64 64 0 0 1 ${bx} ${by}Z" fill="${AMBER}" fill-opacity=".75"/>` +
      [28, 40, 52, 64].map((r, i) => `<circle cx="50" cy="${HORIZON}" r="${r}" fill="none" stroke="${BLACK}" stroke-width="${[2, 1.7, 1.4, 1.1][i]}" stroke-opacity="${[.95, .8, .65, .45][i]}"/>`).join('') +
      `<path d="M50 ${HORIZON}L${bx} ${by}" stroke="${BLACK}" stroke-width="1.6"/><circle cx="${gx}" cy="${gy}" r="5.6" fill="${SAND}"/><circle cx="${gx}" cy="${gy}" r="3.8" fill="${RED}"/>` +
      discs(50, HORIZON + 5, [[21, RED], [16, ORANGE], [11, CREAM_HEX]]) + '</g>';
  })()],
  // Media Day: half the sun, its arches a camera lens once the water reflects them
  [AMBER, `<g clip-path="url(#sky)">${discs(50, HORIZON, [[41, BLACK], [35, RED], [27, ORANGE], [19, SAND], [10, CREAM_HEX]])}</g>
    <g clip-path="url(#sea)">${discs(50, HORIZON, [[41, '#0d0a0a'], [35, '#341a17'], [27, '#52221a'], [19, '#73371b'], [10, '#9a5d22']])}</g>` +
    Array.from({ length: 36 }, (_, i) => {
      const [x1, y1] = on(36.8, i * 10 + 5), [x2, y2] = on(i % 3 === 1 ? 39.6 : 38.4, i * 10 + 5);
      return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${SAND}" stroke-width=".9" stroke-opacity="${y1 < HORIZON ? .9 : .35}"/>`;
    }).join('')],
  // Website: the sun clear of the horizon, seen through a browser window
  [ORANGE, `<rect x="13" y="27" width="74" height="87" rx="5" fill="${BLACK}"/>
    <clipPath id="win"><rect x="15.5" y="36" width="69" height="75.5" rx="2.5"/></clipPath>
    ${[RED, ORANGE, AMBER].map((c, i) => `<circle cx="${19.5 + i * 5}" cy="31.6" r="1.6" fill="${c}"/>`).join('')}
    <rect x="36" y="30" width="46" height="3.2" rx="1.6" fill="${SAND}" fill-opacity=".35"/>
    <g clip-path="url(#win)"><rect x="15" y="35" width="70" height="60" fill="${SAND}"/>${discs(50, 64, [[25, RED], [19, ORANGE], [13, AMBER], [7, CREAM_HEX]])}
    ${water}${[[30, 4], [22, 8], [14, 12]].map(([w, y]) => `<rect x="${50 - w / 2}" y="${HORIZON + y - 1}" width="${w}" height="2" rx="1" fill="${CREAM_HEX}"/>`).join('')}</g>`],
  // Ads: full sun, rays to every edge, and the leads coming in along them
  [RED, `<g clip-path="url(#sky)">` + Array.from({ length: 12 }, (_, i) => {
    const [x1, y1] = on(160, i * 30 - 7.5, 50, 52), [x2, y2] = on(160, i * 30 + 7.5, 50, 52);
    return `<path d="M50 52L${x1} ${y1}L${x2} ${y2}Z" fill="${DEEP}"/>`;
  }).join('') + discs(50, 52, [[28, DEEP], [25, ORANGE], [19, AMBER], [13, SAND], [7, CREAM_HEX]]) +
    [[34, 45, 2.4], [45, 15, 2], [40, 75, 2.1], [47, 105, 1.7], [36, 135, 2.2], [35, 225, 2], [43, 255, 2.4], [35, 285, 1.8], [36, 345, 2.1], [51, 45, 1.5], [49, 315, 1.6], [37, 315, 2.4]].map(([r, d, z]) => {
      const [x, y] = on(r, d, 50, 52);
      return `<circle cx="${x}" cy="${y}" r="${z}" fill="${SAND}"/>`;
    }).join('') + '</g>']
];
for (const [i, [ground, art]] of faces.entries()) {
  await bake('card-' + (i + 1), svg('0 0 100 140', `${sky}${sea}<rect x="-1" y="-1" width="102" height="142" fill="${ground}"/>${water}${art}`, 1.4), 1000, 200 + i, 1400);
}

// The footer: the sun setting on the horizon (its dark half is the reflection), over a strip of the four stripes and the
// water that repeats across the page. rd.css lines the two up: the sun's horizon is 60/84 of the way down its image, and
// the strip starts there.
const half = (y, h, id, list) => `<clipPath id="${id}"><rect x="-60" y="${y}" width="120" height="${h}"/></clipPath><g clip-path="url(#${id})">${discs(0, 0, list)}</g>`;
await bake('footer-sun', svg('-60 -60 120 84',
  [[52.5, 1, .6], [57, .7, .35]].map(([r, w, o]) => `<path d="M${-r} 0A${r} ${r} 0 0 1 ${r} 0" fill="none" stroke="${RED}" stroke-width="${w}" stroke-opacity="${o}"/>`).join('') +
  half(-60, 60, 'up', [[48, DEEP], [40, RED], [32, ORANGE], [24, AMBER], [16, SAND], [8, CREAM_HEX]]) +
  half(0, 60, 'down', [[48, '#0d0a0a'], [40, '#2b1512'], [32, '#431c16'], [24, '#5e2a18'], [16, '#7d4320'], [8, '#9a5d22']]), .7), 1600, 300, 1120);
await bake('footer-strip', svg('0 0 2000 400', `<rect width="2000" height="400" fill="${BLACK}"/>` +
  [RED, ORANGE, AMBER, SAND].map((c, i) => `<rect y="${i * 42}" width="2000" height="42.5" fill="${c}"/>`).join('') +
  [204, 276, 348].map(y => `<rect y="${y}" width="2000" height="36" fill="${BROWN}"/>`).join(''), .2), 2000, 301, 400);

// Solutions, "How we work": one ribbon of the four stripes, 4000 x 900, cut into four, one per principle. It runs in from
// the left, folds into a house, loops into a seal, drives three pulleys, then climbs the steps past the sun.
// The path is a list of moves, as for a turtle: ['f', length], ['l' or 'r', degrees, radius].
const NIGHT = '#0d0a0a'; // gaps: cut out of the finished image
const STRIPE = 30, EDGE = STRIPE * 2;
function ribbon(x, y, heading, moves, stripe = STRIPE) {
  let out = '';
  const rad = d => d * Math.PI / 180;
  const at = (px, py, h, off) => [px + off * Math.sin(rad(h)), py + off * Math.cos(rad(h))]; // off > 0 is to the right
  for (const [kind, n, r] of moves) {
    const start = [x, y, heading];
    const over = 2; // the stripes of each piece overlap its neighbours a hair, so no seams show
    let path;
    if (kind === 'f') {
      const dx = Math.cos(rad(heading)), dy = -Math.sin(rad(heading));
      x += n * dx; y += n * dy;
      path = (off, o = over) => { const [ax, ay] = at(...start, off), [bx, by] = at(x, y, heading, off); return `M${ax - dx * o} ${ay - dy * o}L${bx + dx * o} ${by + dy * o}`; };
    } else {
      const side = kind === 'l' ? -1 : 1;
      const [cx, cy] = at(x, y, heading, side * r);
      const h2 = heading - side * n;
      [x, y] = at(cx, cy, h2, -side * r);
      heading = h2;
      path = (off, o = over) => {
        const rr = r - side * off, extra = side * o * 57.3 / rr, half = start[2] - side * n / 2;
        const p = h => at(cx, cy, h, -side * rr).join(' ');
        return `M${p(start[2] + extra)}A${rr} ${rr} 0 0 ${side > 0 ? 1 : 0} ${p(half)}A${rr} ${rr} 0 0 ${side > 0 ? 1 : 0} ${p(h2 - extra)}`;
      };
    }
    out += `<path d="${path(0, -4)}" fill="none" stroke="${NIGHT}" stroke-width="${stripe * 4 + 22}"/>`;
    out += [SAND, AMBER, ORANGE, RED].map((c, i) => `<path d="${path((i - 1.5) * stripe)}" fill="none" stroke="${c}" stroke-width="${stripe + .6}"/>`).join('');
  }
  return out;
}
const G = 880, ground = G + EDGE; // the ribbon's centre line on the ground, and its lower edge
const pulley = (x, y, r, c) => discs(x, y, [[r, c], [r * .8, NIGHT], [r * .68, c], [r * .26, SAND]]) +
  Array.from({ length: 6 }, (_, i) => discs(...on(r * .47, i * 60 + 30, x, y), [[r * .1, NIGHT]])).join('');

// One team, one roof: four people under the gable
const team = [[361, RED, 100], [467, SAND, 150], [573, AMBER, 128], [679, ORANGE, 100]].map(([x, c, h]) =>
  `<path d="M${x - 46} ${ground}V${ground - h}A46 46 0 0 1 ${x + 46} ${ground - h}V${ground}Z" fill="${c}"/>` + discs(x, ground - h - 88, [[32, c]])).join('');

// Proof over promises: the loop is the rim of a seal
const [LX, LR] = [1430, 345], LY = G - LR;
const seal = discs(LX, LY, [[268, DEEP], [226, RED], [184, SAND]]) +
  Array.from({ length: 36 }, (_, i) => discs(...on(247, i * 10, LX, LY), [[6.5, SAND]])).join('') +
  `<path d="M${LX - 92} ${LY + 4}L${LX - 26} ${LY + 70}L${LX + 98} ${LY - 68}" fill="none" stroke="${RED}" stroke-width="46" stroke-linecap="round" stroke-linejoin="round"/>` +
  Array.from({ length: 30 }, (_, i) => i * 12 + 6).filter(d => d < 112 || d > 248).map((d, i) =>
    `<path d="M${on(LR + EDGE + 22, d, LX, LY).join(' ')}L${on(LR + EDGE + (i % 2 ? 40 : 54), d, LX, LY).join(' ')}" stroke="${i % 2 ? ORANGE : AMBER}" stroke-width="11" stroke-linecap="round"/>`).join('');

// Every piece has a job: the ribbon is the belt on three pulleys
const P = 145, PX = 2050; // turn radius, and where the belt first runs up
const pulleys = [[PX + P, 400, RED], [PX + P * 3, 660, AMBER], [PX + P * 5, 400, ORANGE]].map(([x, y, c]) => pulley(x, y, P - EDGE - 12, c)).join('');

// You see the numbers: the steps, the bars they climb over, and the sun
const [SX, SY] = [3235, 300];
const climb = [[3222, 3372, 700, '#3a1b17'], [3462, 3612, 520, '#52221a'], [3702, 3852, 340, DEEP], [3868, 4010, 340, '#52221a']].map(([x1, x2, y, c]) =>
  `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="${ground - y}" fill="${c}"/>`).join('') +
  [[200, 6, .4], [174, 9, .7]].map(([r, w, o]) => `<circle cx="${SX}" cy="${SY}" r="${r}" fill="none" stroke="${RED}" stroke-width="${w}" stroke-opacity="${o}"/>`).join('') +
  discs(SX, SY, [[150, DEEP], [124, RED], [97, ORANGE], [69, AMBER], [40, CREAM_HEX]]);

const path = [
  ['f', 150], ['l', 90, 110], ['f', 320], ['r', 45, 110], ['f', 240], ['r', 90, 110], ['f', 240], ['r', 45, 110], ['f', 320], ['l', 90, 110], // the house, ending at x = 910
  ['f', LX - 910], ['l', 180, LR], ['l', 180, LR], // the loop
  ['f', PX - 100 - LX], ['l', 90, 100], ['f', 380], ['r', 180, P], ['f', 260], ['l', 180, P], ['f', 260], ['r', 180, P], ['f', 380], ['l', 90, 100], // the belt, ending at x = 3020
  ['f', 40], ['l', 90, 90], ['r', 90, 90], ['f', 60], ['l', 90, 90], ['r', 90, 90], ['f', 60], ['l', 90, 90], ['r', 90, 90], ['f', 320] // the steps
];
const mural = svg('0 60 4000 900', team + seal + pulleys + climb + ribbon(-20, G, 0, path), .225);
// Cut from one image, so the grain runs across the cuts too
await bake('work-mural', mural, 4000, 400, 900);
await cutOut('work-mural', mural, 4000, 900);
for (let i = 0; i < 4; i++) await sharp(OUT + 'work-mural.webp').extract({ left: i * 1000, top: 0, width: 1000, height: 900 }).webp({ lossless: true }).toFile(OUT + `work-${i + 1}.webp`);
await unlink(OUT + 'work-mural.webp');

// Approach, the three parts: full-colour square panels, 1200 x 1200
const BAND4 = [RED, ORANGE, AMBER, SAND];
const ring = (cx, cy, r, w, c, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
// The AMP Deck: a hand of six cards, one per stage, the sun a little higher on each
const FX = 600, FY = 1330;
const hand = Array.from({ length: 14 }, (_, i) => {
  const a = -91 + i * 14, [x1, y1] = on(1900, a, FX, FY), [x2, y2] = on(1900, a + 7, FX, FY);
  return `<path d="M${FX} ${FY}L${x1} ${y1}L${x2} ${y2}Z" fill="${DEEP}"/>`;
}).join('') + [BLACK, DEEP, RED, ORANGE, AMBER, SAND].map((c, i) => {
  const sunY = 350 - i * 46, dark = i < 2, id = 'hand' + i;
  return `<g transform="rotate(${-45 + i * 18} ${FX} ${FY}) translate(${FX - 190} ${FY - 1090})">
    <rect x="-8" y="-8" width="396" height="556" rx="40" fill="${BLACK}"/><rect width="380" height="540" rx="34" fill="${CREAM_HEX}"/>
    <clipPath id="${id}"><rect x="18" y="18" width="344" height="504" rx="20"/></clipPath><g clip-path="url(#${id})"><rect x="18" y="18" width="344" height="504" fill="${c}"/>
    <clipPath id="${id}s"><rect x="0" y="0" width="380" height="372"/></clipPath><g clip-path="url(#${id}s)">${discs(190, sunY, [[128, i === 2 ? DEEP : RED], [100, i === 3 ? SAND : ORANGE], [70, i === 4 ? SAND : AMBER], [40, CREAM_HEX]])}</g>
    <rect x="0" y="372" width="380" height="160" fill="${BLACK}"/>${BAND4.map((b, j) => `<rect x="0" y="${372 + j * 24}" width="380" height="24.5" fill="${b}"/>`).join('')}</g></g>`;
}).join('');
// The Blueprint: the sun half made. On the left the rings and the horizon are filled in; on the right they are still
// construction lines, and a drafting compass is drawing the outer ring.
const PC = [560, 760], PRINGS = [[500, BLACK], [420, DEEP], [340, RED], [260, ORANGE], [180, AMBER], [100, CREAM_HEX]];
const pBands = [RED, ORANGE, AMBER, BLACK].map((c, i) => [1000 + i * 52, c]);
const made = `<clipPath id="pmade"><rect x="-10" y="-10" width="${PC[0] + 10}" height="1220"/></clipPath><g clip-path="url(#pmade)">
  ${discs(PC[0], PC[1], PRINGS)}${pBands.map(([y, c]) => `<rect x="-10" y="${y}" width="${PC[0] + 10}" height="${c === BLACK ? 60 : 52.5}" fill="${c}"/>`).join('')}</g>`;
const drawn = `<clipPath id="pdrawn"><rect x="${PC[0]}" y="-10" width="700" height="1010"/></clipPath><g clip-path="url(#pdrawn)">
  ${PRINGS.map(([r]) => ring(PC[0], PC[1], r, 12, BLACK)).join('')}</g>
  ${pBands.map(([y]) => `<path d="M${PC[0]} ${y}H1210" stroke="${BLACK}" stroke-width="12"/>`).join('')}
  <path d="M${PC[0]} 1000H1210" stroke="${BLACK}" stroke-width="12"/>` +
  // protractor ticks round the outer ring, and dashed centre lines
  Array.from({ length: 5 }, (_, i) => {
    const a = 95 + i * 5, long = i % 3 === 0, [x1, y1] = on(512, a, ...PC), [x2, y2] = on(long ? 580 : 548, a, ...PC);
    return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${BLACK}" stroke-width="${long ? 12 : 8}"/>`;
  }).join('') +
  `<path d="M${PC[0]} 160V1000M${PC[0]} ${PC[1]}H1210" stroke="${BLACK}" stroke-width="7" stroke-dasharray="34 22"/>`;
// The stretch of the outer ring the pencil has just drawn, heavier and red
const traced = (() => { const [x1, y1] = on(500, 0, ...PC), [x2, y2] = on(500, 80, ...PC);
  return `<path d="M${x1} ${y1}A500 500 0 0 1 ${x2} ${y2}" fill="none" stroke="${RED}" stroke-width="22" stroke-linecap="round"/>`; })();
// The compass: two equal legs from a hinge, the needle in the centre, the pencil on the outer ring
const PP = on(500, 80, ...PC), PH = (() => { // the hinge sits where both legs are 640 long
  const mx = (PC[0] + PP[0]) / 2, my = (PC[1] + PP[1]) / 2, t = Math.sqrt(640 ** 2 - 250 ** 2);
  return [mx - (PC[1] - PP[1]) / 500 * t, my - (PP[0] - PC[0]) / 500 * t];
})();
// Each leg stops short of its point; the point is a tapered tip along the leg (a steel needle, a red pencil lead)
const leg = ([x, y], tipFill, tipLen) => {
  const L = Math.hypot(x - PH[0], y - PH[1]), ux = (x - PH[0]) / L, uy = (y - PH[1]) / L, [ex, ey] = [x - ux * tipLen, y - uy * tipLen];
  const w = 20; // half the tip's width where it meets the leg
  return `<path d="M${PH[0]} ${PH[1]}L${ex} ${ey}" stroke="${BLACK}" stroke-width="62" stroke-linecap="round"/>
  <path d="M${ex + uy * w} ${ey - ux * w}L${x} ${y}L${ex - uy * w} ${ey + ux * w}Z" fill="${tipFill}" stroke="${BLACK}" stroke-width="10" stroke-linejoin="round"/>
  <path d="M${PH[0]} ${PH[1]}L${ex} ${ey}" stroke="${CREAM_HEX}" stroke-width="34" stroke-linecap="round"/>`;
};
const compass = leg(PC, BLACK, 70) + leg(PP, RED, 80) +
  `<rect x="${PH[0] - 22}" y="${PH[1] - 150}" width="44" height="120" rx="22" fill="${CREAM_HEX}" stroke="${BLACK}" stroke-width="14"/>` +
  discs(PH[0], PH[1], [[64, BLACK], [46, RED], [26, CREAM_HEX]]);
const blueprint = made + drawn + traced + compass;
// The Growth System: the bands come in together and turn as one round the sun
const system = [DEEP, RED, ORANGE, AMBER, SAND].map((c, i) => {
  const r = 655 - i * 88;
  return `<path d="M-10 ${810 - r}H800A${r} ${r} 0 0 1 ${800 + r} 810V1210" fill="none" stroke="${c}" stroke-width="88.6"/>`;
}).join('') + [[214, 8, .9], [186, 5, .5]].map(([r, w, o]) => ring(800, 810, r, w, SAND, `stroke-opacity="${o}"`)).join('') +
  discs(800, 810, [[160, RED], [126, ORANGE], [88, AMBER], [48, CREAM_HEX]]);
for (const [i, [name, ground, art]] of [['deck', RED, hand], ['plan', SAND, blueprint], ['system', BLACK, system]].entries())
  await bake('part-' + name, svg('0 0 1200 1200', `<rect x="-5" y="-5" width="1210" height="1210" fill="${ground}"/>${art}`), 1200, 700 + i);

// Approach, the six stages: an eclipse clearing, from a sliver to the full sun
for (let i = 0; i < 6; i++) {
  const id = 'ecl' + i, shift = [52, 108, 164, 222, 286, 480][i];
  await bake('stage-' + (i + 1), svg('0 0 400 400', (i === 5 ? ring(200, 200, 192, 4, RED, 'stroke-opacity=".8"') : '') +
    `<clipPath id="${id}"><circle cx="200" cy="200" r="178"/></clipPath><g clip-path="url(#${id})">${discs(200, 200, [[178, RED], [140, ORANGE], [100, AMBER], [58, CREAM_HEX]])}${discs(200 - shift, 200, [[178, '#3a1b17']])}</g>` + ring(200, 200, 176, 4, DEEP)), 500, 710 + i);
}

// Approach, who sees what: one disc, cut three ways and pulled apart. The slices match the list's dots: a big sand
// slice (strangers), an amber one (the curious) and a small red one (the ready), pulled out furthest. A faint ring
// keeps the shape of the whole they were cut from. Angles run clockwise from the top.
const slice = (from, to, r, pull, color) => {
  const mid = (from + to) / 2 * Math.PI / 180, cx = 500 + pull * Math.sin(mid), cy = 500 - pull * Math.cos(mid);
  const at = deg => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)].map(v => v.toFixed(1)).join(' ');
  return `<path d="M${cx.toFixed(1)} ${cy.toFixed(1)}L${at(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}Z" fill="${color}" stroke="${color}" stroke-width="14" stroke-linejoin="round"/>`;
};
await bake('target', svg('0 0 1000 1000', ring(500, 500, 470, 4, SAND, 'stroke-opacity=".35"') +
  slice(196, 412, 392, 10, SAND) + slice(80, 196, 392, 22, AMBER) + slice(52, 80, 392, 52, RED)), 1200, 720);

// Solutions, the three service cards: a ground that repeats (its grain is thinner, as words sit on it) and the rings round
// the photo, in three shapes: a disc, an arch, and a disc with rays. rd.css sets each photo to match.
for (const [i, c] of [RED, ORANGE, AMBER].entries())
  await bake('service-ground-' + (i + 1), svg('0 0 1200 1200', `<rect x="-5" y="-5" width="1210" height="1210" fill="${c}"/>`), 1200, 800 + i, 1200, DENSITY * .4);
const archOf = list => list.map(([r, c]) => `<path d="M${500 - r} 1010V490A${r} ${r} 0 0 1 ${500 + r} 490V1010Z" fill="${c}"/>`).join('');
const frames = [
  discs(500, 500, [[474, SAND], [418, AMBER], [362, ORANGE], [312, BLACK]]),
  archOf([[454, SAND], [400, AMBER], [346, RED], [296, BLACK]]),
  Array.from({ length: 20 }, (_, i) => `<path d="M${on(444, i * 18, 500, 500).join(' ')}L${on(470, i * 18, 500, 500).join(' ')}" stroke="${RED}" stroke-width="30" stroke-linecap="round"/>`).join('') +
    discs(500, 500, [[412, RED], [366, ORANGE], [326, SAND], [290, BLACK]])
];
for (const [i, art] of frames.entries()) await bake('service-frame-' + (i + 1), svg('0 0 1000 1000', art), 1300, 810 + i);

// Service pages, the heroes: a fingerprint (brand identity), a click (websites), a loop closing (SEO & ads)
const print = [[440, RED, 560, 500], [374, ORANGE, 700, 640], [308, AMBER, 790, 860], [242, SAND, 900, 800], [176, AMBER, 830, 930], [110, ORANGE, 930, 760], [44, RED, 700, 880]].map(([r, c, l, rr], i) =>
  `<path d="M${500 - r} ${l}V${460}A${r} ${r} 0 0 1 ${500 + r} 460V${rr}" fill="none" stroke="${c}" stroke-width="42" stroke-linecap="round"${i % 2 ? ` stroke-dasharray="${[0, 620, 0, 560, 0, 330][i]} 84 2000"` : ''}/>`).join('') +
  [[-440, 690, 760, RED], [440, 630, 720, RED], [-374, 828, 850, ORANGE], [374, 770, 850, ORANGE], [242, 925, 935, SAND]].map(([x, y1, y2, c]) => `<path d="M${500 + x} ${y1}V${y2}" stroke="${c}" stroke-width="42" stroke-linecap="round"/>`).join('');
await bake('hero-brand', svg('-15 -15 1030 1030', print), 1100, 900);

const pointer = `<path d="M400 360V842L512 742L590 922L690 878L612 702H762Z" fill="${CREAM_HEX}" stroke="${NIGHT}" stroke-width="58" stroke-linejoin="round" paint-order="stroke"/><path d="M400 360V842L512 742L590 922L690 878L612 702H762Z" fill="${SAND}" stroke="${SAND}" stroke-width="22" stroke-linejoin="round"/>`;
const click = svg('-60 10 940 940', [[382, 6, .4], [344, 10, .75]].map(([r, w, o]) => ring(400, 400, r, w, RED, `stroke-opacity="${o}"`)).join('') +
  discs(400, 400, [[308, DEEP], [256, RED], [204, ORANGE], [150, AMBER], [94, CREAM_HEX]]) + pointer);
await bake('hero-web', click, 1100, 901); await cutOut('hero-web', click, 1100, 1100);

const poly = (pts, attrs) => `<path d="M${pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}Z" ${attrs}/>`;
const tipAt = (d, off) => { const a = 297 * Math.PI / 180, [x, y] = [178, 572]; return [x + d * Math.cos(a) + off * Math.sin(a), y - d * Math.sin(a) + off * Math.cos(a)]; };
const loop = svg('0 0 1000 1000', discs(500, 500, [[168, DEEP], [138, RED], [106, ORANGE], [74, AMBER], [42, CREAM_HEX]]) +
  ribbon(500, 830, 0, [['l', 282, 330]], 40) + poly([tipAt(-6, -136), tipAt(-6, 136), tipAt(250, 0)], `fill="${SAND}" stroke="${SAND}" stroke-width="24" stroke-linejoin="round"`));
await bake('hero-seo', loop, 1100, 902); await cutOut('hero-seo', loop, 1100, 1100);

// Service pages, the three cards: sand, amber and red, each with a picture that runs to its edges (1000 x 800). The words
// sit on a plain ground of the same colour.
await bake('service-ground-sand', svg('0 0 1200 1200', `<rect x="-5" y="-5" width="1210" height="1210" fill="${SAND}"/>`), 1200, 803, 1200, DENSITY * .4);
const tile = (x, y, c, k, bg) => { const t = 200; return `<rect x="${x}" y="${y}" width="${t + .5}" height="${t + .5}" fill="${bg}"/>` + [
  `<path d="M${x} ${y}A${t} ${t} 0 0 1 ${x + t} ${y + t}H${x}Z" fill="${c}"/>`, `<circle cx="${x + t / 2}" cy="${y + t / 2}" r="${t / 2}" fill="${c}"/>`,
  `<path d="M${x} ${y + t}A${t / 2} ${t / 2} 0 0 1 ${x + t} ${y + t}Z" fill="${c}"/>`, `<path d="M${x + t} ${y}A${t} ${t} 0 0 0 ${x} ${y + t}H${x + t}Z" fill="${c}"/>`,
  `<path d="M${x} ${y}H${x + t}L${x} ${y + t}Z" fill="${c}"/>`, [80, 56, 30].map((r, i) => `<circle cx="${x + t / 2}" cy="${y + t / 2}" r="${r}" fill="${i % 2 ? bg : c}"/>`).join(''),
  `<path d="M${x} ${y}A${t / 2} ${t / 2} 0 0 0 ${x + t} ${y}Z" fill="${c}"/>`][k]; };
const tiles = [[RED, 0, SAND], [BLACK, 5, ORANGE], [SAND, 3, RED], [ORANGE, 1, BLACK], [RED, 2, AMBER], [SAND, 4, BLACK], [AMBER, 1, RED], [BLACK, 2, SAND], [ORANGE, 6, CREAM_HEX], [RED, 3, ORANGE],
  [AMBER, 3, DEEP], [ORANGE, 0, CREAM_HEX], [BLACK, 1, SAND], [RED, 5, SAND], [SAND, 0, DEEP], [SAND, 1, RED], [AMBER, 4, RED], [CREAM_HEX, 2, ORANGE], [RED, 0, BLACK], [BLACK, 6, AMBER]];
const halfSun = (cx, y, R, cols) => cols.map((c, i) => { const r = R * (1 - i / cols.length); return `<path d="M${cx - r} ${y}A${r} ${r} 0 0 1 ${cx + r} ${y}Z" fill="${c}"/>`; }).join('');
const pane = (x, y, w, h, id, body) => `<rect x="${x - 10}" y="${y - 10}" width="${w + 20}" height="${h + 20}" rx="30" fill="${BLACK}"/><rect x="${x}" y="${y + 44}" width="${w}" height="${h - 44}" rx="14" fill="${CREAM_HEX}"/>${[RED, ORANGE, AMBER].map((c, i) => `<circle cx="${x + 28 + i * 34}" cy="${y + 20}" r="10" fill="${c}"/>`).join('')}${body}`;
const wave = [110, 190, 140, 240, 160, 120, 255, 180, 130, 250, 170, 215];
const cards = {
  brand: [
    // Customer insights: an eye
    Array.from({ length: 9 }, (_, i) => { const a = on(400, -60 + i * 15, 500, 470), b = on(462, -60 + i * 15, 500, 470); return `<path d="M${a.join(' ')}L${b.join(' ')}" stroke="${RED}" stroke-width="26" stroke-linecap="round"/>`; }).join('') +
      `<clipPath id="eye"><path d="M90 450Q500 60 910 450Q500 840 90 450Z"/></clipPath><path d="M90 450Q500 60 910 450Q500 840 90 450Z" fill="${CREAM_HEX}" stroke="${BLACK}" stroke-width="44" stroke-linejoin="round"/><g clip-path="url(#eye)">${discs(500, 440, [[214, RED], [172, ORANGE], [130, AMBER], [84, BLACK]])}</g>` + discs(535, 405, [[26, CREAM_HEX]]),
    // Strategic content: a system of parts that fit
    tiles.map(([c, k, bg], i) => tile(i % 5 * 200, Math.floor(i / 5) * 200, c, k, bg)).join(''),
    // Data-driven growth: three suns, each higher than the last
    `<rect y="640" width="1000" height="170" fill="${BLACK}"/>` + BAND4.map((c, i) => `<rect y="${640 + i * 22}" width="1000" height="22.5" fill="${c === RED ? DEEP : c}"/>`).join('') +
      halfSun(150, 640, 120, [AMBER, ORANGE, SAND]) + halfSun(400, 640, 190, [DEEP, AMBER, ORANGE, SAND]) + halfSun(740, 640, 380, [BLACK, DEEP, ORANGE, AMBER, SAND, CREAM_HEX])
  ],
  web: [
    // Customer insights: the journey, stop by stop
    ribbon(150, 190, 0, [['f', 560], ['r', 180, 130], ['f', 420], ['l', 180, 100], ['f', 560]], 36).replaceAll(`stroke="${SAND}"`, `stroke="${BLACK}"`).replaceAll(`stroke="${NIGHT}"`, 'stroke="none"') +
      [[150, 190], [570, 190], [480, 450], [860, 650]].map(([x, y], i) => discs(x, y, i === 3 ? [[128, BLACK], [112, RED], [84, ORANGE], [56, AMBER], [30, CREAM_HEX]] : [[70, BLACK], [56, CREAM_HEX], [28, RED]])).join(''),
    // Strategic content: pages stacked up
    pane(380, 90, 500, 400, 'p1', '') + pane(260, 190, 500, 420, 'p2', '') + pane(130, 290, 520, 600, 'p3', scene(158, 362, 464, 250, 'pane') + `<rect x="158" y="645" width="360" height="30" rx="15" fill="${BLACK}"/><rect x="158" y="700" width="250" height="30" rx="15" fill="${BLACK}" fill-opacity=".4"/>`) +
      `<circle cx="800" cy="640" r="128" fill="${BLACK}"/><circle cx="800" cy="640" r="112" fill="${RED}"/><path d="M768 585V695L862 640Z" fill="${CREAM_HEX}" stroke="${CREAM_HEX}" stroke-width="14" stroke-linejoin="round"/>`,
    // Data-driven growth: A/B, and again, until it's right
    [[130, 0, DEEP], [400, .5, ORANGE], [670, 1, AMBER]].map(([y, t, c], i) => `<rect x="170" y="${y - 105}" width="660" height="210" rx="105" fill="${BLACK}"/><rect x="186" y="${y - 89}" width="${178 + t * 450}" height="178" rx="89" fill="${c}"/>` + discs(275 + t * 450, y, i === 2 ? [[89, SAND], [66, RED], [44, AMBER], [22, CREAM_HEX]] : [[89, SAND], [60, i ? AMBER : RED]])).join('')
  ],
  seo: [
    // Customer insights: the one who is looking, in the crowd
    Array.from({ length: 48 }, (_, i) => { const x = 65 + i % 8 * 124, y = 70 + Math.floor(i / 8) * 132; return Math.hypot(x - 561, y - 400) < 210 ? '' : discs(x, y, [[42, [BLACK, DEEP, ORANGE, BLACK, RED][(i * 3 + Math.floor(i / 8)) % 5]]]); }).join('') +
      discs(561, 400, [[206, BLACK], [188, SAND], [168, RED], [130, ORANGE], [92, AMBER], [52, CREAM_HEX]]),
    // Strategic content: one clear line through the noise
    wave.concat(wave).map((h, i) => `<rect x="${12 + i * 41.5}" y="${400 - h * 1.45}" width="22" height="${h * 2.9}" rx="11" fill="${i % 3 ? ORANGE : DEEP}"/>`).join('') +
      `<rect x="-5" y="316" width="1010" height="168" fill="${BLACK}"/>` + [SAND, ORANGE, RED, DEEP].map((c, i) => `<rect x="-5" y="${328 + i * 36}" width="1010" height="36.5" fill="${c}"/>`).join('') + discs(740, 400, [[196, BLACK], [180, RED], [140, ORANGE], [98, SAND], [54, CREAM_HEX]]),
    // Data-driven growth: up, and up again
    ribbon(-40, 700, 0, [['f', 210], ['l', 55, 120], ['f', 170], ['r', 55, 120], ['f', 50], ['l', 55, 120], ['f', 210]], 36).replaceAll(`stroke="${RED}"`, `stroke="${BLACK}"`).replaceAll(`stroke="${NIGHT}"`, 'stroke="none"') +
      poly([[614, 154], [852, 320], [862, 56]], `fill="${CREAM_HEX}" stroke="${CREAM_HEX}" stroke-width="26" stroke-linejoin="round"`)
  ]
};
for (const [page, list] of Object.entries(cards)) for (const [i, art] of list.entries())
  await bake(`svc-${page}-${i + 1}`, svg('0 0 1000 800', `<rect x="-5" y="-5" width="1010" height="810" fill="${[SAND, AMBER, RED][i]}"/>${art}`, .8), 1000, 910 + i, 800);

// The step sheets (opened from a card): a picture at the right of the header, fading into the card's colour on the left
// (rd.css). 1000 x 1000.
const blade = i => { const c = [RED, DEEP, ORANGE][i % 3], p = (r, d) => on(r, i * 60 + d, 520, 500).map(v => v.toFixed(1)).join(' '); return `<path d="M${p(400, 0)}A400 400 0 0 1 ${p(400, 60)}L${p(150, 90)}L${p(150, 30)}Z" fill="${c}" stroke="${BLACK}" stroke-width="9" stroke-linejoin="round"/>`; };
const sheets = [
  // Discovery: the map of where leads go, and the one spot they slip away
  [SAND, [[470, 1.6], [370, 1.6], [270, 1.6], [170, 1.6]].map(([r], i) => ring(560, 520, r, 54, [BLACK, RED, ORANGE, AMBER][i], i % 2 ? `stroke-dasharray="${r * 5.1} ${r * 1.18}" transform="rotate(${i * 70 - 20} 560 520)"` : '')).join('') +
    discs(560, 520, [[100, BLACK], [84, CREAM_HEX], [56, RED]]) + discs(826, 264, [[92, SAND], [76, BLACK], [60, AMBER], [32, CREAM_HEX]])],
  // Media Day: an iris of blades opening on the sun
  [AMBER, discs(520, 500, [[446, BLACK], [420, SAND], [404, BLACK]]) + [0, 1, 2, 3, 4, 5].map(blade).join('') + `<path d="${[0, 1, 2, 3, 4, 5].map(i => (i ? 'L' : 'M') + on(150, i * 60 + 30, 520, 500).join(' ')).join('')}Z" fill="${BLACK}"/>` + discs(520, 500, [[112, ORANGE], [82, AMBER], [48, CREAM_HEX]])],
  // Website: one page, on every screen
  [ORANGE, pane(150, 190, 640, 640, 's1', scene(190, 274, 560, 270, 'sheetA') + `<rect x="190" y="585" width="380" height="34" rx="17" fill="${BLACK}"/><rect x="190" y="642" width="260" height="34" rx="17" fill="${BLACK}" fill-opacity=".4"/><rect x="190" y="716" width="200" height="66" rx="33" fill="${RED}"/>`) +
    `<rect x="650" y="400" width="270" height="500" rx="48" fill="${ORANGE}"/><rect x="664" y="414" width="242" height="472" rx="40" fill="${BLACK}"/><rect x="680" y="430" width="210" height="440" rx="26" fill="${CREAM_HEX}"/>` + scene(680, 462, 210, 190, 'sheetB') + `<rect x="704" y="684" width="160" height="24" rx="12" fill="${BLACK}"/><rect x="704" y="728" width="110" height="24" rx="12" fill="${BLACK}" fill-opacity=".4"/><rect x="704" y="784" width="162" height="54" rx="27" fill="${RED}"/>`],
  // Ads: every ad pulling towards one page
  [RED, Array.from({ length: 12 }, (_, i) => { const d = i * 30 + 15, a = on(232, d, 540, 500), b = on(700, d, 540, 500), m = on([340, 410, 375][i % 3], d, 540, 500); return `<path d="M${a.join(' ')}L${b.join(' ')}" stroke="${[SAND, AMBER, ORANGE][i % 3]}" stroke-width="34" stroke-linecap="round"/>` + discs(...m, [[46, BLACK], [34, CREAM_HEX]]); }).join('') +
    discs(540, 500, [[206, BLACK], [190, SAND], [154, RED], [118, ORANGE], [82, AMBER], [46, CREAM_HEX]])]
];
for (const [i, [ground, art]] of sheets.entries()) await bake('sheet-' + (i + 1), svg('0 0 1000 1000', `<rect x="-5" y="-5" width="1010" height="1010" fill="${ground}"/>${art}`), 1000, 930 + i);

// Study (the 2027 market report page). Hero: a rising sun with columns climbing through it, in the circle of the logo.
const columns = [[150, 150, RED], [290, 240, ORANGE], [430, 340, AMBER], [570, 450, SAND], [710, 570, CREAM_HEX]].map(([x, h, c]) =>
  `<rect x="${x}" y="${800 - h}" width="104" height="${h + 10}" fill="${BLACK}"/><rect x="${x + 14}" y="${814 - h}" width="76" height="${h}" fill="${c}"/>`).join('');
await bake('study-hero', svg('0 0 1000 1000', `<clipPath id="rim"><circle cx="500" cy="500" r="498"/></clipPath><g clip-path="url(#rim)"><rect width="1000" height="1000" fill="${DEEP}"/>` +
  discs(500, 800, [[640, RED], [520, ORANGE], [400, AMBER], [280, SAND]]) + climb +
  `<rect y="800" width="1000" height="200" fill="${BLACK}"/>` + [RED, ORANGE, AMBER].map((c, i) => `<rect y="${836 + i * 44}" width="1000" height="${22 - i * 5}" fill="${c}"/>`).join('') + '</g>'), 1200, 960);

// Study: one picture per shift, each drawn to the shift's own number. 500 x 500.
const arcTo = (r, w, share, c) => { const t = 2 * Math.PI * r; return `<circle cx="250" cy="250" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="${t * share} ${t}" transform="rotate(-90 250 250)"/>`; };
const track = (r, w) => `<circle cx="250" cy="250" r="${r}" fill="none" stroke="${BLACK}" stroke-width="${w}"/>`;
const shifts = [
  // 2.0% v 1.3%: two half suns, as tall as the two forecasts
  [RED, [[150, 130, AMBER], [365, 84.5, SAND]].map(([x, r, c]) => `<path d="M${x - r} 340A${r} ${r} 0 0 1 ${x + r} 340Z" fill="${c}"/>`).join('') + `<rect y="340" width="500" height="160" fill="${BLACK}"/>`],
  // 1 in 5
  [SAND, [0, 1, 2, 3, 4].map(i => `<rect x="${42 + i * 88}" y="190" width="64" height="210" rx="32" fill="${i ? BLACK : RED}"/><circle cx="${74 + i * 88}" cy="140" r="32" fill="${i ? BLACK : RED}"/>`).join('')],
  // 39.8%
  [AMBER, track(155, 78) + arcTo(155, 78, .398, RED) + discs(250, 250, [[74, BLACK], [50, CREAM_HEX]])],
  // 8% v 15%: two columns
  [DEEP, [[95, 8, SAND], [285, 15, AMBER]].map(([x, v, c]) => `<rect x="${x}" y="${420 - v * 22}" width="120" height="${v * 22}" fill="${c}"/>`).join('') + `<rect y="420" width="500" height="80" fill="${BLACK}"/>`],
  // +19%: the second disc is 19% larger in area
  [ORANGE, discs(165, 250, [[112, BLACK]]) + discs(325, 250, [[112 * Math.sqrt(1.19), CREAM_HEX], [80, RED], [44, AMBER]])],
  // 27.4% v 41.8%: Canada inside, the world outside
  [SAND, track(185, 56) + arcTo(185, 56, .418, ORANGE) + track(105, 56) + arcTo(105, 56, .274, RED)],
  // 73 of 100
  [RED, Array.from({ length: 100 }, (_, i) => `<circle cx="${61 + i % 10 * 42}" cy="${61 + Math.floor(i / 10) * 42}" r="16" fill="${i < 73 ? CREAM_HEX : DEEP}"/>`).join('')]
];
for (const [i, [ground, art]] of shifts.entries()) await bake('study-' + (i + 1), svg('0 0 500 500', `<rect x="-5" y="-5" width="510" height="510" fill="${ground}"/>${art}`), 900, 970 + i);
