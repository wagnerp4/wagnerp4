// SVG card renderers. Pure functions: data in, SVG string out.

export const PALETTES = {
  dark:  { card: '#0f151d', bd: '#263241', fg: '#dce4eb', mut: '#7d8a98', track: '#1a222d', ice: '#BFE3F2', lv: ['#1a222d', '#1B3350', '#2F6EA8', '#5FA8E0', '#BFE3F2'] },
  light: { card: '#f6f8fa', bd: '#d1d9e0', fg: '#1f2328', mut: '#59636e', track: '#e3e8ee', ice: '#2F6EA8', lv: ['#e3e8ee', '#A9C3DC', '#5482B0', '#2F5F8F', '#14304F'] },
};

const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v * f))})`; };
const text = (x, y, s, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${FONT} ${extra}>${esc(s)}</text>`;
const frame = (W, H, p, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${p.card}" stroke="${p.bd}"/>
${body}
</svg>
`;
const month = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Contribution calendar as isometric columns. Weeks run right, weekdays run down-left.
// The image is fitted to the columns actually drawn, so short years leave no empty band.
export function isoSVG(cal, p) {
  const wv = [11.2, 2.4], dv = [-5.2, 5.6], H = 62, pad = 18, head = 56, foot = 30, k = 0.84;
  const cells = [];
  cal.weeks.forEach((col, w) => col.forEach((d, wd) => d && cells.push([w, wd, d])));
  cells.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]) || a[1] - b[1]);
  const polys = [];
  for (const [w, wd, d] of cells) {
    const c = p.lv[d.level], h = d.n ? 3 + Math.sqrt(d.n / cal.busiest) * H : 1.5;
    const bx = w * wv[0] + wd * dv[0] + (1 - k) / 2 * (wv[0] + dv[0]);
    const by = w * wv[1] + wd * dv[1] + (1 - k) / 2 * (wv[1] + dv[1]);
    const A = [bx, by], B = [bx + wv[0] * k, by + wv[1] * k], C = [B[0] + dv[0] * k, B[1] + dv[1] * k], D = [bx + dv[0] * k, by + dv[1] * k];
    const up = q => [q[0], q[1] - h];
    polys.push([[up(D), up(C), C, D], shade(c, 0.6)], [[up(B), up(C), C, B], shade(c, 0.78)], [[A, B, C, D].map(up), c]);
  }
  const xs = polys.flatMap(([q]) => q.map(v => v[0])), ys = polys.flatMap(([q]) => q.map(v => v[1]));
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const W = Math.round(Math.max(...xs) - minX + pad * 2), Ht = Math.round(Math.max(...ys) - minY + head + foot);
  const pt = q => `${(q[0] - minX + pad).toFixed(1)},${(q[1] - minY + head).toFixed(1)}`;
  const g = polys.map(([q, fill]) => `<polygon points="${q.map(pt).join(' ')}" fill="${fill}"/>`).join('');
  const stat = (x, v, l) => text(x, 27, v, 17, p.fg, 'text-anchor="end" font-weight="600"') + text(x, 41, l, 10, p.mut, 'text-anchor="end"');
  return frame(W, Ht, p, 'Contributions in the last year, in 3D',
    text(pad, 27, cal.total.toLocaleString('en'), 17, p.fg, 'font-weight="600"') + text(pad, 41, 'contributions in the last year', 10, p.mut)
    + stat(W - pad, `${cal.longest} d`, 'longest streak') + stat(W - pad - 100, `${cal.current} d`, 'current streak') + stat(W - pad - 200, cal.busiest, 'busiest day')
    + g + text(pad, Ht - 12, month(cal.from), 10, p.mut) + text(W - pad, Ht - 12, month(cal.to), 10, p.mut, 'text-anchor="end"'));
}

// Commits by hour of day as radial bars around the vortex eye. Draws into a 300×300 panel.
function rhythmBody(hours, p, tz) {
  const W = 300, cx = 150, cy = 158, r0 = 44, L = 78, hm = Math.max(1, ...hours);
  const pos = (h, r) => { const a = h / 24 * Math.PI * 2 - Math.PI / 2; return [(cx + r * Math.cos(a)).toFixed(1), (cy + r * Math.sin(a)).toFixed(1)]; };
  let g = '';
  hours.forEach((v, h) => {
    const [x1, y1] = pos(h, r0), [x2, y2] = pos(h, r0 + L), [x3, y3] = pos(h, r0 + 4 + (v / hm) * L);
    g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${p.track}" stroke-width="7" stroke-linecap="round"/>`;
    if (v) g += `<line x1="${x1}" y1="${y1}" x2="${x3}" y2="${y3}" stroke="${p.lv[Math.min(4, 1 + Math.floor(v / hm * 3.999))]}" stroke-width="7" stroke-linecap="round"/>`;
    if (h % 6 === 0) { const [tx, ty] = pos(h, r0 - 14); g += text(tx, (+ty + 3.5).toFixed(1), String(h).padStart(2, '0'), 9, p.mut, 'text-anchor="middle"'); }
  });
  const peak = hours.indexOf(Math.max(...hours));
  const city = tz.split('/').pop().replace(/_/g, ' ');
  return (text(16, 26, 'Rhythm', 13, p.fg, 'font-weight="600"')
    + text(W - 16, 26, `commits by hour (${city}) · peak ${String(peak).padStart(2, '0')}:00`, 10, p.mut, 'text-anchor="end"')
    + g + `<circle cx="${cx}" cy="${cy}" r="9" fill="none" stroke="${p.ice}" stroke-width="4"/>`);
}

// Share of commits per field (from repo topics) and per language. Draws into a 300×300 panel.
function fieldsBody(fields, langs, p) {
  const W = 300;
  const langTop = 236, step = Math.min(40, (langTop - 54 - 24) / Math.max(1, fields.length));
  let g = '', y = 54;
  const top = Math.max(1, ...fields.map(f => f[1]));
  if (!fields.length) g += text(16, y, 'Add topics to your repos (see fields.json)', 11, p.mut);
  fields.forEach(([name, v], i) => {
    g += text(16, y, name, 11, p.fg) + text(W - 16, y, `${v}%`, 11, p.mut, 'text-anchor="end"')
      + `<rect x="16" y="${y + 6}" width="${W - 32}" height="6" rx="3" fill="${p.track}"/>`
      + `<rect x="16" y="${y + 6}" width="${((W - 32) * v / top).toFixed(1)}" height="6" rx="3" fill="${p.lv[4 - Math.min(3, i)]}"/>`;
    y += step;
  });
  y = langTop;
  const colors = [p.lv[4], p.lv[3], p.lv[2], p.mut, p.lv[1]];
  g += text(16, y, 'Languages', 13, p.fg, 'font-weight="600"');
  y += 12;
  let x = 16;
  langs.forEach(([, v], i) => { const w = (W - 32) * v / 100; g += `<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(0, w - 2).toFixed(1)}" height="10" rx="2" fill="${colors[i]}"/>`; x += w; });
  y += 28; x = 16;
  langs.forEach(([name, v], i) => {
    const label = `${name} ${v}%`, w = 12 + label.length * 5.6 + 8;
    if (x + w > W - 8) { x = 16; y += 16; }
    g += `<circle cx="${x + 4}" cy="${y - 4}" r="4" fill="${colors[i]}"/>` + text(x + 12, y, label, 10, p.mut);
    x += w;
  });
  return (text(16, 26, 'Fields', 13, p.fg, 'font-weight="600"') + text(W - 16, 26, 'share of commits, last year', 10, p.mut, 'text-anchor="end"') + g);
}

// Rhythm and Fields in one card: side by side for desktop, stacked for phones.
export function insightsSVG(hours, fields, langs, p, tz, layout) {
  const wide = layout === 'wide';
  const [W, H] = wide ? [620, 300] : [300, 620];
  const divider = wide ? `<line x1="310" y1="16" x2="310" y2="284" stroke="${p.bd}"/>` : `<line x1="16" y1="310" x2="284" y2="310" stroke="${p.bd}"/>`;
  return frame(W, H, p, 'Commits by hour of day, fields and languages',
    rhythmBody(hours, p, tz) + divider + `<g transform="translate(${wide ? 320 : 0},${wide ? 0 : 320})">${fieldsBody(fields, langs, p)}</g>`);
}
