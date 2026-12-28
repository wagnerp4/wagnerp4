// SVG card renderers. Pure functions: data in, SVG string out.

export const PALETTES = {
  dark:  { card: '#0f151d', bd: '#263241', fg: '#dce4eb', mut: '#7d8a98', track: '#1a222d', ice: '#BFE3F2', lv: ['#1a222d', '#1B3350', '#2F6EA8', '#5FA8E0', '#BFE3F2'] },
  light: { card: '#f6f8fa', bd: '#d1d9e0', fg: '#1f2328', mut: '#59636e', track: '#e3e8ee', ice: '#2F6EA8', lv: ['#e3e8ee', '#A9C3DC', '#5482B0', '#2F5F8F', '#14304F'] },
};

const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const text = (x, y, s, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${FONT} ${extra}>${esc(s)}</text>`;
const frame = (W, H, p, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${p.card}" stroke="${p.bd}"/>
${body}
</svg>
`;
const monthName = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });

// One row per field: name, yearly share, and a bar per week. All rows share one scale.
// Wide puts the name beside the bars; stacked puts it above them.
function fieldRows(rows, weekStarts, p, W, wide) {
  const x0 = wide ? 200 : 16, step = (W - 16 - x0) / weekStarts.length, bw = step * 0.72;
  const barH = wide ? 34 : 30, rowH = wide ? 46 : 56, top = 40;
  const max = Math.max(1, ...rows.flatMap(r => r.weeks));
  let g = text(16, 26, 'Fields', 13, p.fg, 'font-weight="600"')
    + text(W - 16, 26, `commits per week, last year · max ${max}`, 10, p.mut, 'text-anchor="end"');
  if (!rows.length) return { body: g + text(16, top + 16, 'Add topics to your repos (see fields.json)', 11, p.mut), height: top + 24 };
  rows.forEach((r, i) => {
    const y = top + i * rowH, base = y + (wide ? barH : rowH - 6);
    if (wide) g += text(16, base - 15, r.name, 11, p.fg) + text(16, base - 1, `${r.share}%`, 11, p.mut);
    else g += text(16, y + 12, r.name, 11, p.fg) + text(W - 16, y + 12, `${r.share}%`, 11, p.mut, 'text-anchor="end"');
    g += `<rect x="${x0}" y="${base}" width="${W - 16 - x0}" height="1" fill="${p.track}"/>`;
    r.weeks.forEach((n, w) => {
      if (!n) return;
      // A week with commits stays visible even next to a much busier one.
      const h = Math.max(2, n / max * barH);
      g += `<rect x="${(x0 + w * step).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${p.lv[3]}"/>`;
    });
  });
  const axisY = top + rows.length * rowH + (wide ? 4 : 10);
  // Label the week that holds the 1st of a month, unless it would run off the card.
  weekStarts.forEach((start, w) => {
    const last = new Date(Date.parse(start + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10);
    const x = x0 + w * step;
    if ((start.endsWith('-01') || start.slice(0, 7) !== last.slice(0, 7)) && x <= W - 32) g += text(x.toFixed(1), axisY, monthName(last), 9, p.mut);
  });
  return { body: g, height: axisY + 12 };
}

// Share of commits per language. Returns the block's SVG and its height.
function languageBar(langs, p, W) {
  const colors = [p.lv[4], p.lv[3], p.lv[2], p.mut, p.lv[1]];
  let g = text(16, 14, 'Languages', 13, p.fg, 'font-weight="600"');
  let y = 26, x = 16;
  langs.forEach(([, v], i) => { const w = (W - 32) * v / 100; g += `<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(0, w - 2).toFixed(1)}" height="10" rx="2" fill="${colors[i]}"/>`; x += w; });
  y += 28; x = 16;
  langs.forEach(([name, v], i) => {
    const label = `${name} ${v}%`, w = 12 + label.length * 5.6 + 8;
    if (x + w > W - 8) { x = 16; y += 16; }
    g += `<circle cx="${x + 4}" cy="${y - 4}" r="4" fill="${colors[i]}"/>` + text(x + 12, y, label, 10, p.mut);
    x += w;
  });
  return { body: g, height: y + 14 };
}

// Benchmark results from results.json. A missing score or date shows as a dash.
function resultsTable(results, p, W, wide) {
  const cell = v => v ?? '—', end = 'text-anchor="end"';
  const x = wide ? { bench: 96, score: 408, status: 436 } : { score: 152, status: 170 };
  const head = (at, y, s, extra) => text(at, y, s, 9, p.mut, extra);
  let g = text(16, 14, 'Results', 13, p.fg, 'font-weight="600"');
  let y = 34;
  g += head(16, y, 'Project') + (wide ? head(x.bench, y, 'Benchmark · metric') : '')
    + head(x.score, y, 'Score', end) + head(x.status, y, 'Status') + head(W - 16, y, 'Date', end);
  if (!wide) g += head(16, y += 12, 'Benchmark · metric');
  results.forEach(r => {
    g += `<rect x="16" y="${y + 6}" width="${W - 32}" height="1" fill="${p.track}"/>`;
    y += 22;
    const bench = `${r.benchmark} · ${r.metric}`;
    g += text(16, y, r.project, 11, p.fg) + text(x.score, y, cell(r.score), 11, p.fg, end)
      + text(x.status, y, r.status, 10, p.mut) + text(W - 16, y, cell(r.date), 10, p.mut, end)
      + (wide ? text(x.bench, y, bench, 10, p.mut) : text(16, y += 14, bench, 10, p.mut));
  });
  return { body: g, height: y + 14 };
}

// Fields, Languages and Results in one card: a wide layout for desktop, a narrow one for phones.
export function insightsSVG(weekStarts, rows, langs, results, p, layout) {
  const wide = layout === 'wide', W = wide ? 620 : 300;
  const f = fieldRows(rows, weekStarts, p, W, wide), l = languageBar(langs, p, W);
  const r = resultsTable(results, p, W, wide);
  const resultsTop = f.height + 14 + l.height;
  const H = results.length ? resultsTop + 14 + r.height : resultsTop;
  const line = y => `<line x1="16" y1="${y}" x2="${W - 16}" y2="${y}" stroke="${p.bd}"/>`;
  const label = `Commits per week by field (${rows.map(r => `${r.name} ${r.share}%`).join(', ')}), languages`
    + results.map(r => `, ${r.project} on ${r.benchmark}: ${r.score ?? r.status}`).join('');
  return frame(W, H, p, label, f.body
    + line(f.height) + `<g transform="translate(0,${f.height + 14})">${l.body}</g>`
    + (results.length ? line(resultsTop) + `<g transform="translate(0,${resultsTop + 14})">${r.body}</g>` : ''));
}
