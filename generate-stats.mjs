// Generate kartu GitHub Stats & Most Used Languages sendiri (tanpa server pihak ketiga).
// Jalan di GitHub Actions: node .github/scripts/generate-stats.mjs
// Output: generated/stats.svg dan generated/languages.svg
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

  return {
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
  return {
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

// ---------- languages card ----------
function languagesCard(langs) {
  const W = 440, H = 300;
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

  // stacked bar
  let x = 0;
  const barW = W - 48;
  const segs = shown
    .map((l) => {
      const w = Math.max((l.pct / shownTotal) * barW, l.pct > 0 ? 3 : 0);
      const s = `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="8" fill="${l.name === HIGHLIGHT ? C.js : l.color}"/>`;
      x += w;
      return s;
    })
    .join("");

  // highlight block
  const badge = rank === 1 ? "MOST USED" : rank ? `#${rank} LANGUAGE` : "FAVORITE";
  const hlBlock = `
  <g transform="translate(24 58)" class="row">
    <rect width="${W - 48}" height="84" rx="10" fill="#2a2a20" stroke="${C.js}" stroke-opacity=".55"/>
    <rect x="16" y="18" width="48" height="48" rx="8" fill="${C.js}"/>
    <text x="40" y="54" text-anchor="middle" class="t" font-size="20" font-weight="800" fill="#1a1b26">JS</text>
    <text x="80" y="38" class="t" font-size="18" font-weight="700" fill="${C.text}">${esc(hl.name)}</text>
    <rect x="80" y="48" width="${badge.length * 7.6 + 22}" height="20" rx="10" fill="${C.js}" fill-opacity=".14"/>
    <text x="88" y="62" class="m" font-size="10.5" font-weight="700" fill="${C.js}" letter-spacing=".5">★ ${badge}</text>
    <text x="${W - 64}" y="52" text-anchor="end" class="t" font-size="30" font-weight="800" fill="${C.js}">${hl.pct.toFixed(1)}<tspan font-size="16" dx="2">%</tspan></text>
  </g>`;

  // others: 2 columns
  const rows = others
    .map((l, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const cx = 24 + col * ((W - 48) / 2), cy = 196 + row * 26;
      return `<g transform="translate(${cx} ${cy})" class="row" style="animation-delay:${0.15 + i * 0.08}s">
        <circle cx="6" cy="-4" r="5" fill="${l.color}"/>
        <text x="18" y="0" class="t" font-size="13" fill="${C.muted}">${esc(l.name)}</text>
        <text x="${(W - 48) / 2 - 16}" y="0" text-anchor="end" class="m" font-size="12" fill="${C.dim}">${l.pct.toFixed(1)}%</text>
      </g>`;
    })
    .join("");

  const body = `${hlBlock}
  <g transform="translate(24 162)">
    <clipPath id="clip"><rect width="${barW}" height="8" rx="4"/></clipPath>
    <rect width="${barW}" height="8" rx="4" fill="${C.border}"/>
    <g clip-path="url(#clip)"><g class="bar">${segs}</g></g>
  </g>
  ${rows}`;

  return frame(W, H, "Most Used Languages", ICON_CODE, body);
}

// ---------- stats card ----------
function statsCard(s) {
  const W = 440, H = 300;
  const items = [
    ["Total Commits", s.commits, C.blue, "M3 8h3m6 0h3M9 8a3 3 0 1 0 0 .01"],
    ["Pull Requests", s.prs, C.purple, "M4 2v12M4 2a2 2 0 1 0 0 .01M12 14V6c0-2-1-3-3-3H7m5 11a2 2 0 1 0 0 .01"],
    ["Issues", s.issues, C.orange, "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3v3m0 3v.01"],
    ["Stars Earned", s.stars, C.js, "M8 1.5l2 4.2 4.6.6-3.4 3.2.9 4.5L8 11.8 3.9 14l.9-4.5L1.4 6.3 6 5.7z"],
    ["Public Repos", s.repos, C.green, "M3 2h9v12H4.5A1.5 1.5 0 0 1 3 12.5zm0 10.5A1.5 1.5 0 0 1 4.5 11H12"],
    ["Contributed To", s.contributed, C.cyan, "M5 4l-3 4 3 4m6-8 3 4-3 4"],
  ];
  const cellW = (W - 48 - 12) / 2;
  const cells = items
    .map(([label, val, color, d], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 24 + col * (cellW + 12), y = 58 + row * 74;
      return `<g transform="translate(${x} ${y})" class="row" style="animation-delay:${i * 0.07}s">
        <rect width="${cellW}" height="62" rx="10" fill="${C.panel}" stroke="${C.border}"/>
        <g transform="translate(16 15)"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g>
        <text x="40" y="27" class="t" font-size="12" fill="${C.muted}">${esc(label)}</text>
        <text x="16" y="52" class="t" font-size="20" font-weight="700" fill="${C.text}">${fmt(val)}</text>
      </g>`;
    })
    .join("");
  const updated = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Jakarta" });
  const body = `${cells}
  <text x="${W - 24}" y="${H - 14}" text-anchor="end" class="m" font-size="10" fill="${C.dim}">updated ${esc(updated)}</text>`;
  return frame(W, H, "GitHub Stats", ICON_CHART, body);
}

// ---------- run ----------
const data = process.env.MOCK ? mockData() : await fetchData();
mkdirSync("generated", { recursive: true });
writeFileSync("generated/stats.svg", statsCard(data.stats));
writeFileSync("generated/languages.svg", languagesCard(data.langs));
console.log("Done:", JSON.stringify(data.stats));
