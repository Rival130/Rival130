import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const dir = new URL('./', import.meta.url);
const cfg = JSON.parse(await readFile(new URL('config.json', dir)));
const fontFile = (w) => readFile(new URL(`../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`, dir));
const FONTS = { 400: await fontFile(400), 700: await fontFile(700) };

/* ---------- data ---------- */
function sample() {
  let s = 7;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const days = Array.from({ length: 368 }, (_, i) => {
    const date = new Date(Date.UTC(2025, 11, 21 + i)).toISOString().slice(0, 10);
    const count = (i > 200 && i < 213) || rnd() > 0.55 ? 1 + Math.floor(rnd() * 9) : 0;
    return { date, count, level: Math.min(4, Math.ceil(count / 2.3)) };
  });
  return { sample: true, days, total: days.reduce((a, d) => a + d.count, 0), commits: 320, prs: 18, issues: 9, stars: 4, repos: 6, followers: 2,
    languages: { PHP: 420, Python: 260, JavaScript: 150, HTML: 100, CSS: 50, TypeScript: 20 } };
}
let data;
try { data = JSON.parse(await readFile(new URL('data/github.json', dir))); }
catch (e) { if (e.code !== 'ENOENT') throw e; data = sample(); }

/* ---------- helpers ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n1 = (v) => +v.toFixed(2);
const LANG = { PHP: '#777BB4', Python: '#3776AB', JavaScript: '#D4B000', TypeScript: '#3178C6', HTML: '#E34F26', CSS: '#663399', Java: '#B07219' };

// Each animation shares one 12 s cycle. The un-animated state is always the finished card.
const CYCLE = 12;
const KINDS = {
  pop: ['opacity:0;transform:scale(0)', 'opacity:1;transform:scale(1)', 0.35],
  fade: ['opacity:0', 'opacity:1', 0.4],
  drop: ['opacity:0;transform:translateY(-60px)', 'opacity:1;transform:translateY(0)', 0.45],
  flip: ['opacity:0;transform:scaleX(0)', 'opacity:1;transform:scaleX(1)', 0.4],
  grow: ['transform:scaleY(0)', 'transform:scaleY(1)', 1],
};
function animator() {
  const css = new Map();
  const pct = (t) => n1((t / CYCLE) * 100) + '%';
  const rule = (name, frames) => css.set(name, `.${name}{animation:${name} ${CYCLE}s linear infinite;transform-box:fill-box;transform-origin:${name.startsWith('grow') ? 'top' : 'center'}}@keyframes ${name}{${frames}}`);
  const use = (kind, at, dur) => {
    at = Math.round(at * 20) / 20;
    const [from, to, d] = KINDS[kind];
    const len = dur ?? d, name = `${kind}${Math.round(at * 100)}_${Math.round(len * 100)}`;
    if (!css.has(name)) rule(name, `0%,${pct(at)}{${from}}${pct(at + len)},88%{${to}}94%,100%{${from}}`);
    return name;
  };
  // Visible only during the build (base opacity 0).
  use.flash = (at) => {
    at = Math.round(at * 20) / 20;
    const name = `flash${Math.round(at * 100)}`;
    if (!css.has(name)) rule(name, `0%,${pct(at)}{opacity:0}${pct(at + 0.15)}{opacity:.65}${pct(at + 0.5)},100%{opacity:0}`);
    return name;
  };
  use.cover = (at) => {
    at = Math.round(at * 20) / 20;
    const name = `cover${Math.round(at * 100)}`;
    if (!css.has(name)) rule(name, `0%,${pct(at)}{opacity:1}${pct(at + 0.5)},92%{opacity:0}98%,100%{opacity:1}`);
    return name;
  };
  use.css = () => [...css.values()].join('');
  return use;
}

async function card(w, h, c, label, draw, { isSample = false } = {}) {
  const a = animator(), used = { 400: '', 700: '' };
  const text = (x, y, str, size = 20, { fill = c.text, weight = 400, anchor = 'start', extra = '' } = {}) => {
    used[weight] += str;
    return `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(str)}</text>`;
  };
  const sq = (x, y, s, fill, cls = '', more = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(s)}" height="${n1(s)}" rx="${n1(s * 0.2)}" fill="${fill}"${cls && ` class="${cls}"`} ${more}/>`;
  let body = draw({ a, text, sq });
  if (isSample && data.sample) body += text(w - 24, 30, 'Sample data', 15, { fill: c.muted, anchor: 'end' });
  let faces = '';
  for (const weight of [400, 700]) if (used[weight]) {
    const sub = await subsetFont(FONTS[weight], used[weight], { targetFormat: 'woff2' });
    faces += `@font-face{font-family:J;font-weight:${weight};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><style>${faces}text{font-family:J,monospace}${a.css()}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>${body}</svg>`;
}

function logo(label, x, y, size, fill) {
  const icon = Object.values(icons).find((i) => i?.title?.toLowerCase() === label.toLowerCase())
    ?? (label === 'Java' ? icons.siOpenjdk : undefined);
  if (icon) return `<path transform="translate(${x} ${y}) scale(${size / 24})" fill="${fill}" d="${icon.path}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${fill}" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M7 9l3 3-3 3M13 15h4"/></g>`;
}

/* ---------- portrait ---------- */
async function portrait() {
  const { left, top, size } = cfg.photoCrop;
  const px = await sharp(new URL(cfg.photo, dir).pathname).flatten({ background: '#fff' }).extract({ left, top, width: size, height: size }).resize(40, 40).removeAlpha().raw().toBuffer();
  const rgb = (i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  const ref = rgb(0), bg = new Set(), queue = [];
  for (let i = 0; i < 40; i++) queue.push(i, i * 40, i * 40 + 39);
  while (queue.length) {
    const i = queue.pop();
    if (bg.has(i) || Math.hypot(...rgb(i).map((v, k) => v - ref[k])) > 110) continue;
    bg.add(i);
    if (i % 40) queue.push(i - 1);
    if (i % 40 < 39) queue.push(i + 1);
    if (i >= 40) queue.push(i - 40);
    if (i < 1560) queue.push(i + 40);
  }
  const lum = (i) => { const [r, g, b] = rgb(i); return 0.299 * r + 0.587 * g + 0.114 * b; };
  const fg = [...Array(1600).keys()].filter((i) => !bg.has(i));
  const sorted = fg.map(lum).sort((x, y) => x - y);
  const lo = sorted[Math.floor(sorted.length * 0.02)], hi = sorted[Math.floor(sorted.length * 0.98)];
  // Blend a linear stretch with rank order so facial features stay separate.
  return fg.map((i) => {
    const l = lum(i), linear = Math.min(1, Math.max(0, (l - lo) / (hi - lo || 1)));
    const rank = sorted.findIndex((v) => v >= l) / sorted.length;
    return { x: i % 40, y: Math.floor(i / 40), v: linear * 0.6 + rank * 0.4 };
  });
}
const face = await portrait();

/* ---------- 5x7 font ---------- */
const GLYPHS = Object.fromEntries(`A01110 10001 10001 11111 10001 10001 10001|B11110 10001 10001 11110 10001 10001 11110|C01111 10000 10000 10000 10000 10000 01111|D11110 10001 10001 10001 10001 10001 11110|E11111 10000 10000 11110 10000 10000 11111|F11111 10000 10000 11110 10000 10000 10000|G01111 10000 10000 10111 10001 10001 01111|H10001 10001 10001 11111 10001 10001 10001|I11111 00100 00100 00100 00100 00100 11111|J00111 00010 00010 00010 00010 10010 01100|K10001 10010 10100 11000 10100 10010 10001|L10000 10000 10000 10000 10000 10000 11111|M10001 11011 10101 10101 10001 10001 10001|N10001 11001 10101 10011 10001 10001 10001|O01110 10001 10001 10001 10001 10001 01110|P11110 10001 10001 11110 10000 10000 10000|Q01110 10001 10001 10001 10101 10010 01101|R11110 10001 10001 11110 10100 10010 10001|S01111 10000 10000 01110 00001 00001 11110|T11111 00100 00100 00100 00100 00100 00100|U10001 10001 10001 10001 10001 10001 01110|V10001 10001 10001 10001 10001 01010 00100|W10001 10001 10001 10101 10101 11011 10001|X10001 10001 01010 00100 01010 10001 10001|Y10001 10001 01010 00100 00100 00100 00100|Z11111 00001 00010 00100 01000 10000 11111`
  .split('|').map((g) => [g[0], g.slice(1).split(' ')]));

/* ---------- numbers ---------- */
const fmt = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function streaks(days) {
  let best = [], run = [];
  for (const d of days) { run = d.count ? [...run, d] : []; if (run.length > best.length) best = run; }
  const list = days.at(-1)?.count ? days : days.slice(0, -1); // today is not over yet
  let i = list.length;
  while (i > 0 && list[i - 1].count) i--;
  return { best, current: list.slice(i) };
}
const range = (r) => (r.length ? `${fmt(r[0].date)} to ${fmt(r.at(-1).date)}` : 'no active days');
const langShares = (() => {
  const all = Object.entries(data.languages).sort((x, y) => y[1] - x[1]);
  const top = all.length > 6 ? [...all.slice(0, 5), ['Other', all.slice(5).reduce((s, e) => s + e[1], 0)]] : all;
  const total = top.reduce((s, e) => s + e[1], 0);
  if (!total) return [];
  const out = top.map(([name, v]) => ({ name, n: Math.floor((v / total) * 100), rest: ((v / total) * 100) % 1 }));
  let left = 100 - out.reduce((s, o) => s + o.n, 0);
  for (const o of [...out].sort((x, y) => y.rest - x.rest)) if (left-- > 0) o.n++;
  return out;
})();
function wrap(str, max) {
  const lines = [''];
  for (const word of str.split(/\s+/)) {
    const next = (lines.at(-1) + ' ' + word).trim();
    if (next.length > max && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
  }
  return lines;
}

/* ---------- cards ---------- */
function cards(c, mode) {
  const L = c.levels, list = {};
  const add = (name, w, h, label, draw, opt) => (list[name] = { w, h, label, make: () => card(w, h, c, label, draw, opt) });

  add('header', 1280, 420, `${cfg.name}. ${cfg.role}. ${cfg.location}.`, ({ a, text, sq }) => {
    let s = '';
    const filled = new Map(face.map((p) => [p.y * 40 + p.x, p.v]));
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
      const X = 30 + x * 9, Y = 30 + y * 9, v = filled.get(y * 40 + x);
      s += sq(X, Y, 8, L[0]);
      if (v === undefined) continue;
      const shade = Math.min(6, Math.floor((mode === 'light' ? 1 - v : v) * 7));
      s += sq(X, Y, 8, c.portrait[shade], a('pop', 0.2 + (x + y) * 0.035));
    }
    const letters = [...cfg.name.toUpperCase()].slice(0, 8);
    const cols = letters.length * 6 - 1, total = cols + 2, step = Math.min(18, 810 / total), size = step - 3;
    const gx = 430 + (820 - total * step) / 2, gy = 80;
    let seed = 11;
    for (let x = 0; x < total; x++) for (let y = 0; y < 9; y++) {
      seed = (seed * 48271) % 2147483647;
      const col = x - 1, on = col >= 0 && col < cols && y > 0 && y < 8 && col % 6 < 5 && GLYPHS[letters[Math.floor(col / 6)]]?.[y - 1][col % 6] === '1';
      const X = gx + x * step, Y = gy + y * step, at = 1.6 + x * 0.05;
      s += sq(X, Y, size, L[0]) + sq(X, Y, size, L[seed % 4], a.cover(at), 'opacity="0"');
      if (on) s += sq(X, Y, size, L[3], a('pop', at)) + sq(X, Y, size, '#FFFFFF', a.flash(4.3 + x * 0.04), 'opacity="0"');
    }
    const roleSize = Math.min(24, 800 / (cfg.role.length * 0.6));
    s += `<g class="${a('fade', 3.6)}">${text(840, 300, cfg.role, roleSize, { anchor: 'middle' })}${text(840, 345, cfg.location, 20, { anchor: 'middle', fill: c.muted })}</g>`;
    return s;
  });

  const commits = cfg.about.map((x) => ({ ...x, hash: createHash('sha1').update(x.message).digest('hex').slice(0, 7) }));
  const aboutH = 120 + commits.length * 58;
  add('about', 1280, aboutH, 'About me: ' + commits.map((x) => `${x.message} (${x.date})`).join('; '), ({ a, text, sq }) => {
    let s = text(40, 52, '$ git log --graph', 22, { weight: 700 });
    s += `<rect x="50" y="100" width="4" height="${(commits.length - 1) * 58}" fill="${L[2]}" class="${a('grow', 0.3, commits.length * 0.45)}"/>`;
    commits.forEach((x, i) => {
      const y = 100 + i * 58, at = 0.3 + i * 0.45;
      s += sq(43, y - 9, 18, L[i ? 3 : 4], a('pop', at));
      let tx = 90, row = text(tx, y + 7, x.hash, 20, { fill: mode === 'light' ? L[3] : L[4], weight: 700 });
      tx += 104;
      if (!i) { row += text(tx, y + 7, '(HEAD -> main)', 20, { weight: 700 }); tx += 184; }
      const room = 1100 - tx, size = Math.min(20, room / (x.message.length * 0.6));
      row += text(tx, y + 7, x.message, size) + text(1240, y + 7, x.date, 18, { fill: c.muted, anchor: 'end' });
      s += `<g class="${a('fade', at + 0.1)}">${row}</g>`;
    });
    return s;
  });

  const tools = cfg.stack.slice(0, 16);
  const stackH = 40 + Math.ceil(tools.length / 8) * 154;
  add('stack', 1280, stackH, 'Stack: ' + tools.join(', '), ({ a, text }) => tools.map((t, i) => {
    const x = 33 + (i % 8) * 154, y = 29 + Math.floor(i / 8) * 154;
    return `<g class="${a('flip', 0.2 + i * 0.16)}"><rect x="${x}" y="${y}" width="136" height="136" rx="18" fill="${L[0]}"/>${logo(t, x + 42, y + 24, 52, mode === 'light' ? L[4] : L[4])}${text(x + 68, y + 112, t, 17, { anchor: 'middle' })}</g>`;
  }).join(''));

  const stats = [['Commits', data.commits], ['PRs', data.prs], ['Issues', data.issues], ['Stars', data.stars], ['Repos', data.repos]];
  add('stats', 630, 400, 'GitHub stats: ' + stats.map(([k, v]) => `${k} ${v}`).join(', ') + (data.sample ? ' (sample data)' : ''), ({ a, text, sq }) => {
    let s = text(30, 44, 'GitHub stats', 22, { weight: 700 });
    const max = Math.max(1, ...stats.map((e) => e[1]));
    stats.forEach(([k, v], i) => {
      const x = 45 + i * 115, blocks = v ? Math.max(1, Math.round((Math.log(v + 1) / Math.log(max + 1)) * 9)) : 0;
      s += sq(x + 24, 330, 32, L[0]);
      for (let b = 0; b < blocks; b++) s += `<g class="${a('drop', 0.3 + i * 0.3 + b * 0.12)}"><rect x="${x + 16}" y="${338 - (b + 1) * 22}" width="48" height="19" rx="4" fill="${L[b > 5 ? 4 : b > 2 ? 3 : 2]}"/></g>`;
      s += `<g class="${a('fade', 0.5 + i * 0.3 + blocks * 0.12)}">${text(x + 40, 324 - blocks * 22, String(v), 24, { anchor: 'middle', weight: 700 })}</g>`;
      s += text(x + 40, 383, k, 16, { anchor: 'middle', fill: c.muted });
    });
    return s + text(30, 70, 'Commits: past 12 months. Log scale.', 14, { fill: c.muted });
  }, { isSample: true });

  const shareText = langShares.map((l) => `${l.name} ${l.n}%`).join(', ') || 'none yet';
  add('languages', 630, 400, 'Languages: ' + shareText + (data.sample ? ' (sample data)' : ''), ({ a, text, sq }) => {
    let s = text(30, 44, 'Languages', 22, { weight: 700 }), i = 0;
    for (let k = 0; k < 100; k++) s += sq(30 + (k % 10) * 31, 70 + Math.floor(k / 10) * 31, 27, L[0]);
    const colors = [L[3], L[4], L[2], c.text, c.muted, L[1]];
    langShares.forEach((l, j) => {
      for (let k = 0; k < l.n; k++, i++) s += sq(30 + (i % 10) * 31, 70 + Math.floor(i / 10) * 31, 27, colors[j], a('pop', 0.2 + i * 0.04));
      const y = 92 + j * 48;
      s += `<g class="${a('fade', 0.3 + j * 0.6)}">${sq(370, y - 16, 20, colors[j])}${text(402, y, l.name, 19)}${text(600, y, l.n + '%', 19, { anchor: 'end', fill: c.muted })}</g>`;
    });
    return s;
  }, { isSample: true });

  const { best, current } = streaks(data.days);
  add('streak', 1280, 260, `${data.total} contributions in the past year. Current streak ${current.length} days. Longest ${best.length} days.` + (data.sample ? ' (sample data)' : ''), ({ a, text, sq }) => {
    let s = text(30, 40, 'Past year', 22, { weight: 700 });
    const offset = data.days.length ? new Date(data.days[0].date + 'T00:00:00Z').getUTCDay() : 0;
    const inBest = new Map(best.map((d, i) => [d.date, i])), gap = Math.min(0.15, 4 / (best.length || 1));
    data.days.forEach((d, i) => {
      const week = Math.floor((i + offset) / 7), x = 30 + week * 16, y = 90 + ((i + offset) % 7) * 16;
      s += sq(x, y, 13, L[0]);
      if (d.level) s += sq(x, y, 13, L[d.level], a('pop', 0.2 + week * 0.04));
      if (inBest.has(d.date)) s += sq(x, y, 13, mode === 'light' ? L[4] : L[4], a('pop', 3 + inBest.get(d.date) * gap), `stroke="${c.text}" stroke-width="1.5"`);
    });
    const block = (y, value, label, sub, at) => `<g class="${a('fade', at)}">${text(920, y, String(value), 30, { weight: 700 })}${text(1010, y - 14, label, 16)}${text(1010, y + 8, sub, 15, { fill: c.muted })}</g>`;
    return s + block(82, data.total, 'contributions', range(data.days), 1) + block(144, current.length, 'day current streak', range(current), 1.4) + block(206, best.length, 'day longest streak', range(best), 3);
  }, { isSample: true });

  add('projects', 1280, 90, 'Projects', ({ a, text, sq }) => text(40, 55, 'Projects', 28, { weight: 700 }) + [1, 2, 3, 4].map((l, i) => sq(1130 + i * 30, 34, 22, L[l], a('pop', 0.2 + i * 0.2))).join(''));

  cfg.projects.slice(0, 4).forEach((p, n) => add(`project-${n + 1}`, 630, 260, `${p.name}: ${p.description}`, ({ a, text, sq }) => {
    let s = text(30, 54, p.name, Math.min(28, 510 / (p.name.length * 0.6)), { weight: 700 });
    for (let i = 0; i < 3; i++) s += sq(550 + i * 18, 36, 14, L[i + 2], a('pop', 0.3 + i * 0.15));
    wrap(p.description, 46).slice(0, 3).forEach((line, i) => (s += `<g class="${a('fade', 0.6 + i * 0.25)}">${text(30, 100 + i * 30, line, 20, { fill: c.muted })}</g>`));
    let x = 30;
    if (p.language) {
      s += sq(x, 208, 16, LANG[p.language] ?? L[3], a('pop', 1.4)) + text(x + 26, 222, p.language, 17);
      x += 50 + p.language.length * 10.2;
    }
    p.tags.slice(0, 3).forEach((t, i) => {
      const w = t.length * 9.6 + 24;
      s += `<g class="${a('pop', 1.6 + i * 0.2)}"><rect x="${x}" y="200" width="${w}" height="32" rx="7" fill="${L[0]}"/>${text(x + w / 2, 221, t, 16, { anchor: 'middle' })}</g>`;
      x += w + 10;
    });
    return s;
  }));

  cfg.links.slice(0, 4).forEach((l, n) => add(`link-${n + 1}`, 300, 80, l.label, ({ a, text, sq }) =>
    [0, 1, 2].map((i) => sq(264, 18 + i * 16, 12, L[i + 2], a('pop', 0.3 + i * 0.2))).join('') +
    `<g class="${a('flip', 0.2 + n * 0.2)}">${logo(l.label, 34, 24, 32, c.text)}${text(84, 48, l.label, 22, { weight: 700 })}</g>`));

  add('footer', 1280, 190, 'git push origin main. Everything up-to-date.', ({ a, text, sq }) => {
    let s = `<g class="${a('fade', 0.3)}">${text(40, 55, '$ git push origin main', 24, { weight: 700 })}</g>`;
    for (let i = 0; i < 48; i++) s += sq(40 + i * 25, 85, 20, L[0]) + sq(40 + i * 25, 85, 20, L[1 + Math.floor(i / 12)], a('pop', 1 + i * 0.07));
    return s + `<g class="${a('fade', 4.7)}">${text(40, 155, 'Everything up-to-date', 22, { fill: c.muted })}</g>`;
  });
  return list;
}

/* ---------- write ---------- */
const out = new URL('cards/', dir);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
let meta;
for (const mode of ['light', 'dark']) {
  meta = cards(cfg.colors[mode], mode);
  for (const [name, m] of Object.entries(meta)) await writeFile(new URL(`${name}-${mode}.svg`, out), await m.make());
}
const pic = (name, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(meta[name].label)}"></picture>`;
const link = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const row = (...items) => `<p align="center">\n${items.join('\n')}\n</p>`;
const projects = cfg.projects.slice(0, 4).map((p, i) => link(p.link, pic(`project-${i + 1}`, '49%')));
const readme = [
  ...['header', 'about', 'stack'].map((n) => row(pic(n, '100%'))),
  row(pic('stats', '49%'), pic('languages', '49%')),
  row(pic('streak', '100%')), row(pic('projects', '100%')),
  row(...projects.slice(0, 2)), row(...projects.slice(2)),
  row(...cfg.links.slice(0, 4).map((l, i) => link(l.url, pic(`link-${i + 1}`, '23%')))),
  row(pic('footer', '100%')),
].join('\n\n');
await writeFile(new URL('../README.md', dir), readme + '\n');
console.log(`Rendered ${Object.keys(meta).length * 2} cards${data.sample ? ' (sample data)' : ''}.`);
