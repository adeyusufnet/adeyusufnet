// Generate kartu GitHub Stats & Most Used Languages sendiri (tanpa server pihak ketiga).
// Jalan di GitHub Actions: node .github/scripts/generate-stats.mjs
// Output: generated/stats.svg, generated/languages.svg, generated/activity.svg
//
// ENV:
//   GH_TOKEN       token GitHub (otomatis dari workflow)
//   GH_USER        username GitHub (default: pemilik repo)
//   HIGHLIGHT_LANG bahasa yang di-highlight (default: JavaScript)
//   EXCLUDE_LANGS  bahasa yang disembunyikan, dipisah koma (contoh: "Shell,Dockerfile")
//   MOCK=1         pakai data contoh, buat ngetes desain tanpa token

import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.GH_USER || process.env.GITHUB_REPOSITORY_OWNER || "adeyusufnet";
const TOKEN = process.env.GH_TOKEN;
const HIGHLIGHT = process.env.HIGHLIGHT_LANG || "JavaScript";
const EXCLUDE = (process.env.EXCLUDE_LANGS || "").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_LANGS = 6;

const C = {
  bg: "#1a1b26",
  panel: "#1f2335",
  border: "#2f3549",
  text: "#c0caf5",
  muted: "#a9b1d6",
  dim: "#737aa2",
  blue: "#7aa2f7",
  purple: "#bb9af7",
  green: "#9ece6a",
  cyan: "#7dcfff",
  orange: "#ff9e64",
  js: "#f7df1e",
};
const FONT = "'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif";
const MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";

// ---------- data ----------
async function gql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data;
}

async function fetchData() {
  const base = await gql(
    `query($login: String!) {
      user(login: $login) {
        createdAt
        followers { totalCount }
        contributionsCollection {
          contributionCalendar {
            weeks { contributionDays { date contributionCount } }
          }
        }
        pullRequests { totalCount }
        issues { totalCount }
        repositoriesContributedTo(contributionTypes: [COMMIT, PULL_REQUEST, ISSUE]) { totalCount }
        repositories(ownerAffiliations: OWNER, isFork: false, first: 100) {
          totalCount
          nodes {
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name color } }
            }
          }
        }
      }
    }`,
    { login: USER }
  );
  const u = base.user;

  // Total commit all-time: dijumlah per tahun dari contributionsCollection.
  // Ini pengganti "include_all_commits" yang bikin error di github-readme-stats.
  let commits = 0;
  const startYear = new Date(u.createdAt).getUTCFullYear();
  const now = new Date();
  for (let y = startYear; y <= now.getUTCFullYear(); y++) {
    const from = new Date(Date.UTC(y, 0, 1)).toISOString();
    const to = y === now.getUTCFullYear() ? now.toISOString() : new Date(Date.UTC(y, 11, 31, 23, 59, 59)).toISOString();
    const d = await gql(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            totalCommitContributions
            restrictedContributionsCount
          }
        }
      }`,
      { login: USER, from, to }
    );
    const cc = d.user.contributionsCollection;
    commits += cc.totalCommitContributions + cc.restrictedContributionsCount;
  }

  const langs = {};
  let stars = 0;
  for (const repo of u.repositories.nodes) {
    stars += repo.stargazerCount;
    for (const e of repo.languages.edges) {
      if (EXCLUDE.includes(e.node.name)) continue;
      langs[e.node.name] ??= { size: 0, color: e.node.color || C.dim };
      langs[e.node.name].size += e.size;
    }
  }

  const days = u.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }))
    .slice(-31);

  return {
    days,
    stats: {
      commits,
      prs: u.pullRequests.totalCount,
      issues: u.issues.totalCount,
      stars,
      repos: u.repositories.totalCount,
      contributed: u.repositoriesContributedTo.totalCount,
      followers: u.followers.totalCount,
    },
    langs,
  };
}

function mockData() {
  const counts = [2,0,4,6,3,8,1,0,5,9,12,7,3,0,2,6,4,10,14,8,5,1,0,3,7,11,6,4,9,2,5];
  const today = new Date();
  const days = counts.map((count, i) => {
    const d = new Date(today); d.setDate(today.getDate() - (counts.length - 1 - i));
    return { date: d.toISOString().slice(0, 10), count };
  });
  return {
    days,
    stats: { commits: 412, prs: 18, issues: 6, stars: 52, repos: 24, contributed: 5, followers: 20 },
    langs: {
      JavaScript: { size: 412000, color: "#f1e05a" },
      HTML: { size: 268000, color: "#e34c26" },
      CSS: { size: 190000, color: "#563d7c" },
      TypeScript: { size: 150000, color: "#3178c6" },
      Rust: { size: 22000, color: "#dea584" },
      Python: { size: 9000, color: "#3572A5" },
      Shell: { size: 2000, color: "#89e051" },
    },
  };
}

// ---------- svg helpers ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(n));

function frame(w, h, title, icon, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    .t{font-family:${FONT};}
    .m{font-family:${MONO};}
    @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @keyframes fade{from{opacity:0}to{opacity:1}}
    .bar{transform-box:fill-box;transform-origin:left;animation:grow .9s cubic-bezier(.2,.8,.2,1) both}
    .row{animation:fade .6s ease both}
    @media (prefers-reduced-motion: reduce){.bar,.row{animation:none}}
  </style>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="${C.bg}" stroke="${C.border}"/>
  <g transform="translate(24 24)">
    ${icon}
    <text x="28" y="14" class="t" font-size="16" font-weight="700" fill="${C.text}">${esc(title)}</text>
  </g>
  ${body}
</svg>`;
}

const ICON_CODE = `<path d="M6 4 1 9l5 5M14 4l5 5-5 5" fill="none" stroke="${C.blue}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -1)"/>`;
const ICON_CHART = `<path d="M2 16V9M8 16V4M14 16v-5M20 16V1" fill="none" stroke="${C.purple}" stroke-width="2.2" stroke-linecap="round" transform="translate(-1 0) scale(.9)"/>`;

// ---------- languages card (lebar, satu baris sendiri) ----------
function languagesCard(langs) {
  const W = 880, H = 280;
  const total = Object.values(langs).reduce((a, l) => a + l.size, 0) || 1;
  const all = Object.entries(langs)
    .map(([name, l]) => ({ name, color: l.color, pct: (l.size / total) * 100 }))
    .sort((a, b) => b.pct - a.pct);

  const hlIndex = all.findIndex((l) => l.name === HIGHLIGHT);
  const hl = hlIndex >= 0 ? all[hlIndex] : { name: HIGHLIGHT, color: C.js, pct: 0 };
  const rank = hlIndex >= 0 ? hlIndex + 1 : null;
  const others = all.filter((l) => l.name !== HIGHLIGHT).slice(0, MAX_LANGS - 1);
  const shown = [hl, ...others];
  const shownTotal = shown.reduce((a, l) => a + l.pct, 0) || 1;
  const maxPct = Math.max(...shown.map((l) => l.pct), 1);

  // highlight block (kiri)
  const hlW = 360, hlH = 150;
  const badge = rank === 1 ? "MOST USED" : rank ? `#${rank} LANGUAGE` : "FAVORITE";
  const hlBlock = `
  <g transform="translate(24 62)" class="row">
    <rect width="${hlW}" height="${hlH}" rx="12" fill="#2a2a20" stroke="${C.js}" stroke-opacity=".55"/>
    <rect x="20" y="22" width="56" height="56" rx="10" fill="${C.js}"/>
    <text x="48" y="60" text-anchor="middle" class="t" font-size="23" font-weight="800" fill="#1a1b26">JS</text>
    <text x="92" y="46" class="t" font-size="20" font-weight="700" fill="${C.text}">${esc(hl.name)}</text>
    <rect x="92" y="56" width="${badge.length * 7.6 + 22}" height="20" rx="10" fill="${C.js}" fill-opacity=".14"/>
    <text x="100" y="70" class="m" font-size="10.5" font-weight="700" fill="${C.js}" letter-spacing=".5">★ ${badge}</text>
    <text x="20" y="128" class="t" font-size="44" font-weight="800" fill="${C.js}">${hl.pct.toFixed(1)}<tspan font-size="20" dx="3">%</tspan></text>
    <text x="${hlW - 20}" y="128" text-anchor="end" class="t" font-size="12" fill="${C.muted}">of all code in my repos</text>
  </g>`;

  // daftar bahasa lain (kanan) dengan bar masing-masing
  const lx = 24 + hlW + 28, lw = W - 24 - lx;
  const rows = others
    .map((l, i) => {
      const y = 72 + i * 29;
      const trackX = 120, trackW = lw - trackX - 56;
      const w = Math.max((l.pct / maxPct) * trackW, 3);
      return `<g transform="translate(${lx} ${y})" class="row" style="animation-delay:${0.15 + i * 0.08}s">
        <circle cx="6" cy="6" r="5" fill="${l.color}"/>
        <text x="18" y="11" class="t" font-size="13" fill="${C.muted}">${esc(l.name)}</text>
        <rect x="${trackX}" y="2" width="${trackW}" height="8" rx="4" fill="${C.border}"/>
        <rect x="${trackX}" y="2" width="${w.toFixed(1)}" height="8" rx="4" fill="${l.color}" class="bar"/>
        <text x="${lw}" y="11" text-anchor="end" class="m" font-size="12" fill="${C.dim}">${l.pct.toFixed(1)}%</text>
      </g>`;
    })
    .join("");

  // stacked bar semua bahasa (bawah)
  let x = 0;
  const barW = W - 48;
  const segs = shown
    .map((l) => {
      const w = Math.max((l.pct / shownTotal) * barW, l.pct > 0 ? 3 : 0);
      const s = `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="10" fill="${l.name === HIGHLIGHT ? C.js : l.color}"/>`;
      x += w;
      return s;
    })
    .join("");

  const body = `${hlBlock}
  ${rows}
  <g transform="translate(24 238)">
    <clipPath id="clip"><rect width="${barW}" height="10" rx="5"/></clipPath>
    <rect width="${barW}" height="10" rx="5" fill="${C.border}"/>
    <g clip-path="url(#clip)"><g class="bar">${segs}</g></g>
  </g>`;

  return frame(W, H, "Most Used Languages", ICON_CODE, body);
}

// ---------- stats card (lebar, 6 angka sebaris) ----------
function statsCard(s) {
  const W = 880, H = 170;
  const items = [
    ["Total Commits", s.commits, C.blue, "M3 8h3m6 0h3M9 8a3 3 0 1 0 0 .01"],
    ["Pull Requests", s.prs, C.purple, "M4 2v12M4 2a2 2 0 1 0 0 .01M12 14V6c0-2-1-3-3-3H7m5 11a2 2 0 1 0 0 .01"],
    ["Issues", s.issues, C.orange, "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3v3m0 3v.01"],
    ["Stars Earned", s.stars, C.js, "M8 1.5l2 4.2 4.6.6-3.4 3.2.9 4.5L8 11.8 3.9 14l.9-4.5L1.4 6.3 6 5.7z"],
    ["Public Repos", s.repos, C.green, "M3 2h9v12H4.5A1.5 1.5 0 0 1 3 12.5zm0 10.5A1.5 1.5 0 0 1 4.5 11H12"],
    ["Contributed To", s.contributed, C.cyan, "M5 4l-3 4 3 4m6-8 3 4-3 4"],
  ];
  const gap = 12;
  const cellW = (W - 48 - gap * (items.length - 1)) / items.length;
  const cells = items
    .map(([label, val, color, d], i) => {
      const x = 24 + i * (cellW + gap), y = 58;
      return `<g transform="translate(${x.toFixed(1)} ${y})" class="row" style="animation-delay:${i * 0.07}s">
        <rect width="${cellW.toFixed(1)}" height="80" rx="10" fill="${C.panel}" stroke="${C.border}"/>
        <g transform="translate(14 14)"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g>
        <text x="14" y="64" class="t" font-size="24" font-weight="700" fill="${C.text}">${fmt(val)}</text>
        <text x="36" y="26" class="t" font-size="11.5" fill="${C.muted}">${esc(label)}</text>
      </g>`;
    })
    .join("");
  const updated = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Jakarta" });
  const body = `${cells}
  <text x="${W - 24}" y="38" text-anchor="end" class="m" font-size="10.5" fill="${C.dim}">updated ${esc(updated)}</text>`;
  return frame(W, H, "GitHub Stats", ICON_CHART, body);
}

// ---------- activity card ----------
function activityCard(days) {
  const W = 880, H = 300;
  const L = 56, R = 28, T = 78, B = 52;
  const cw = W - L - R, ch = H - T - B;
  const max = Math.max(4, ...days.map((d) => d.count));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const x = (i) => L + (days.length === 1 ? cw / 2 : (i / (days.length - 1)) * cw);
  const y = (v) => T + ch - (v / top) * ch;

  const pts = days.map((d, i) => [x(i), y(d.count)]);
  // garis halus (catmull-rom -> bezier)
  let line = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = Math.min(T + ch, p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = Math.min(T + ch, p2[1] - (p3[1] - p1[1]) / 6);
    line += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  const area = `${line} L${pts.at(-1)[0].toFixed(1)} ${T + ch} L${pts[0][0].toFixed(1)} ${T + ch} Z`;

  const grid = [0, 1, 2, 3, 4]
    .map((k) => {
      const v = step * k, yy = y(v);
      return `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${C.border}" stroke-dasharray="${k ? "3 5" : "0"}"/>
      <text x="${L - 12}" y="${yy + 4}" text-anchor="end" class="m" font-size="11" fill="${C.dim}">${v}</text>`;
    })
    .join("");

  const fmtDay = (s) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const labels = days
    .map((d, i) => (i % 5 === 0 || i === days.length - 1) && !(i !== days.length - 1 && days.length - 1 - i < 3)
      ? `<text x="${x(i)}" y="${H - 22}" text-anchor="middle" class="m" font-size="11" fill="${C.dim}">${fmtDay(d.date)}</text>` : "")
    .join("");

  const peak = days.reduce((a, d) => (d.count > a.count ? d : a), days[0]);
  const total = days.reduce((a, d) => a + d.count, 0);
  const dots = pts
    .map(([px, py], i) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${days[i] === peak ? 5 : 3}" fill="${C.bg}" stroke="${days[i] === peak ? C.purple : C.blue}" stroke-width="2"/>`)
    .join("");
  const pi = days.indexOf(peak);
  const tipX = Math.min(Math.max(x(pi), L + 50), W - R - 50);
  const tip = peak.count > 0 ? `<g transform="translate(${tipX} ${y(peak.count) - 30})">
      <rect x="-48" y="-14" width="96" height="22" rx="6" fill="${C.purple}"/>
      <text y="1" text-anchor="middle" class="m" font-size="11" font-weight="700" fill="${C.bg}">peak · ${peak.count}</text>
    </g>` : "";

  const body = `
  <text x="${W - 24}" y="38" text-anchor="end" class="t" font-size="13" fill="${C.muted}"><tspan font-weight="700" fill="${C.text}">${total}</tspan> contributions · last ${days.length} days</text>
  <defs>
    <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.blue}" stop-opacity=".35"/>
      <stop offset="1" stop-color="${C.blue}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${grid}
  <path d="${area}" fill="url(#fill)" class="row"/>
  <path d="${line}" fill="none" stroke="${C.blue}" stroke-width="2.5" stroke-linecap="round"/>
  ${dots}
  ${tip}
  ${labels}`;
  return frame(W, H, "Contribution Activity", ICON_CHART, body);
}

// ---------- run ----------
const data = process.env.MOCK ? mockData() : await fetchData();
mkdirSync("generated", { recursive: true });
writeFileSync("generated/stats.svg", statsCard(data.stats));
writeFileSync("generated/languages.svg", languagesCard(data.langs));
writeFileSync("generated/activity.svg", activityCard(data.days));
console.log("Done:", JSON.stringify(data.stats));
