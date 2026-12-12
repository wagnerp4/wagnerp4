// Draws the profile cards (3D commit graph, rhythm, fields) as SVGs from the GitHub API.
// Run: GITHUB_TOKEN=... node scripts/generate.mjs   (Node 20+, no dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoSVG, insightsSVG, PALETTES } from './cards.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER = process.env.GH_USER || 'wagnerp4';
const TOKEN = process.env.GITHUB_TOKEN;
const TZ = process.env.PROFILE_TZ || 'Europe/Berlin';
if (!TOKEN) throw new Error('Set GITHUB_TOKEN');

const headers = { Authorization: `Bearer ${TOKEN}`, 'User-Agent': 'profile-cards', Accept: 'application/vnd.github+json' };

async function gql(query, variables) {
  const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  const j = await r.json();
  // GitHub's message never contains the token, so it is safe to show in the Actions log.
  if (!r.ok || j.errors || !j.data) throw new Error(`GitHub API ${r.status}: ${j.message || JSON.stringify(j.errors)}`);
  return j.data;
}

const { user } = await gql(`query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      startedAt
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
      commitContributionsByRepository(maxRepositories: 100) {
        contributions { totalCount }
        repository {
          nameWithOwner
          repositoryTopics(first: 20) { nodes { topic { name } } }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
        }
      }
    }
  }
}`, { login: USER });

const cc = user.contributionsCollection;
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const weeks = cc.contributionCalendar.weeks.map(w => {
  const col = Array(7).fill(null);
  w.contributionDays.forEach(d => { col[d.weekday] = { n: d.contributionCount, level: LEVEL[d.contributionLevel], date: d.date }; });
  return col;
});
const days = weeks.flat().filter(Boolean);
let longest = 0, run = 0;
days.forEach(d => { run = d.n ? run + 1 : 0; longest = Math.max(longest, run); });
// Today may still be empty, so the current streak may end yesterday.
let current = 0, i = days.length - 1;
if (i >= 0 && !days[i].n) i--;
for (; i >= 0 && days[i].n; i--) current++;
const calendar = {
  weeks, total: cc.contributionCalendar.totalContributions, longest, current,
  busiest: Math.max(...days.map(d => d.n)), from: days[0].date, to: days[days.length - 1].date,
};

// Repos to read. A token that can list your repos (METRICS_TOKEN) includes private ones.
// The default Actions token can't, so then fall back to the public repos GitHub reports.
async function listRepos() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&page=${page}`, { headers });
    if (!res.ok) {
      // Only the token's type (from its prefix) is logged, never the token.
      const kind = TOKEN.startsWith('github_pat_') ? 'fine-grained token' : TOKEN.startsWith('ghp_') ? 'classic token'
        : TOKEN.startsWith('ghs_') ? 'default Actions token (METRICS_TOKEN not used)' : 'unknown token type';
      console.log(`Can't list your repos (HTTP ${res.status}, ${kind}): counting public repos only.`);
      return null;
    }
    const list = await res.json();
    all.push(...list.filter(r => new Date(r.pushed_at) >= new Date(cc.startedAt)).map(r => ({ name: r.full_name, topics: r.topics || [], private: r.private })));
    if (list.length < 100) break;
  }
  return all;
}
const repos = (await listRepos())
  || cc.commitContributionsByRepository.map(({ repository: r }) => ({ name: r.nameWithOwner, topics: r.repositoryTopics.nodes.map(t => t.topic.name), private: false }));

// Per repo: your commits since the calendar start (for counts and hours), then its languages.
// Languages and fields are weighted by how many of your commits went into each repo.
const fieldsCfg = JSON.parse(fs.readFileSync(path.join(root, 'fields.json'), 'utf8'));
const hourFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ });
const hours = Array(24).fill(0), langs = {}, fields = {};
let reposUsed = 0, privateUsed = 0;
for (const r of repos) {
  let n = 0;
  for (let page = 1; page <= 30; page++) {
    const res = await fetch(`https://api.github.com/repos/${r.name}/commits?author=${USER}&since=${cc.startedAt}&per_page=100&page=${page}`, { headers });
    if (!res.ok) break; // empty repos answer 409
    const list = await res.json();
    list.forEach(c => { hours[+hourFmt.format(new Date(c.commit.author.date))]++; });
    n += list.length;
    if (list.length < 100) break;
  }
  if (!n) continue;
  reposUsed++; if (r.private) privateUsed++;
  const lres = await fetch(`https://api.github.com/repos/${r.name}/languages`, { headers });
  const sizes = lres.ok ? await lres.json() : {};
  const sum = Object.values(sizes).reduce((a, b) => a + b, 0);
  for (const [lang, size] of Object.entries(sizes)) langs[lang] = (langs[lang] || 0) + n * size / sum;
  const field = fieldsCfg.repos?.[r.name]
    || Object.entries(fieldsCfg.fields).find(([, ts]) => ts.some(t => r.topics.includes(t)))?.[0];
  if (field) fields[field] = (fields[field] || 0) + n;
}
const share = (o, k) => {
  const tot = Object.values(o).reduce((a, b) => a + b, 0) || 1;
  const rows = Object.entries(o).sort((a, b) => b[1] - a[1]).map(([name, v]) => [name, Math.round(v / tot * 100)]);
  if (rows.length <= k) return rows.filter(r => r[1] > 0);
  const other = 100 - rows.slice(0, k - 1).reduce((a, r) => a + r[1], 0);
  return [...rows.slice(0, k - 1), ['Other', other]].filter(r => r[1] > 0);
};

const out = path.join(root, 'assets');
fs.mkdirSync(out, { recursive: true });
for (const [mode, p] of Object.entries(PALETTES)) {
  fs.writeFileSync(path.join(out, `commits-${mode}.svg`), isoSVG(calendar, p));
  for (const layout of ['wide', 'stacked'])
    fs.writeFileSync(path.join(out, `insights-${layout}-${mode}.svg`), insightsSVG(hours, share(fields, 5), share(langs, 5), p, TZ, layout));
}
// Totals only: Actions logs on a public repo are public, so never print private repo names.
console.log(`cards written: ${calendar.total} contributions, ${hours.reduce((a, b) => a + b, 0)} commits in ${reposUsed} repos (${privateUsed} private), ${Object.keys(fields).length} fields`);
