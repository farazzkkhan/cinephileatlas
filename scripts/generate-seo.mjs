import fs from 'node:fs';
import path from 'node:path';

const SITE_ORIGIN = 'https://cinephileatlas.com';
const MAX_GUIDES = 80;
const ROOT_DIR = process.cwd();
const DATA_PATH = path.join(ROOT_DIR, 'src', 'data', 'filmingLocations.json');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const LOCATIONS_DIR = path.join(DIST_DIR, 'locations');

const CATEGORY_META = {
  movie: {
    label: 'Movies',
    singular: 'Movie',
    color: '#E11D48',
  },
  tv: {
    label: 'TV Shows',
    singular: 'TV Show',
    color: '#2563EB',
  },
  anime: {
    label: 'Anime',
    singular: 'Anime',
    color: '#9333EA',
  },
  game: {
    label: 'Video Games',
    singular: 'Video Game',
    color: '#10B981',
  },
};

function normalizeMediaType(raw) {
  const val = String(raw || '')
    .trim()
    .toLowerCase();
  if (val === 'tv' || val === 'tv show' || val === 'series') return 'tv';
  if (val === 'anime') return 'anime';
  if (val === 'game' || val === 'games' || val === 'video game') return 'game';
  return 'movie';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

function slugify(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toHttpsImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return null;
  }
  let url = trimmed.replace(/^http:\/\//i, 'https://');
  if (/wikimedia\.org|wikipedia\.org/i.test(url) && /Special:FilePath/i.test(url) && !/[?&]width=/i.test(url)) {
    url += url.includes('?') ? '&width=800' : '?width=800';
  }
  return url;
}

function formatAccessLabel(status) {
  if (status === 'ticketed') return 'Ticket Required';
  if (status === 'private_exterior') return 'Private Property — View from Street';
  return 'Public Access';
}

function buildDescription(group) {
  const cities = Array.from(new Set(group.spots.map((s) => `${s.realCity}, ${s.realCountry}`)));
  const citySummary = cities.slice(0, 3).join('; ');
  const firstNote = group.spots[0]?.sceneNote?.trim() || '';
  const base =
    group.mediaType === 'game'
      ? `Explore real-world inspiration locations for ${group.title} (${group.releaseYear}) in ${citySummary}. ${firstNote}`
      : `Discover where ${group.title} (${group.releaseYear}) was filmed in real life: ${citySummary}. ${firstNote}`;
  return base.length > 158 ? `${base.slice(0, 155).trimEnd()}...` : base;
}

function renderSharedHead({ title, description, canonicalUrl, ogType = 'article', ogImage = null, jsonLd = null }) {
  return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#09090b" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="${escapeHtml(ogType)}" />
    <meta property="og:site_name" content="CinephileAtlas" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" />` : ''}
    <meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />` : ''}
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
    ${jsonLd ? `<script type="application/ld+json">${safeJsonLd(jsonLd)}</script>` : ''}
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: radial-gradient(circle at 20% 0%, #18181b 0%, #09090b 65%, #050507 100%);
        color: #f4f4f5;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        line-height: 1.6;
        -webkit-font-smoothing: antialiased;
      }
      a { color: inherit; text-decoration: none; }
      .wrap { max-width: 780px; margin: 0 auto; padding: 24px 20px 64px; }
      .topbar {
        position: sticky;
        top: 0;
        z-index: 20;
        background: rgba(9, 9, 11, 0.88);
        backdrop-filter: blur(14px);
        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      }
      .topbar-inner {
        max-width: 780px;
        margin: 0 auto;
        padding: 12px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .brand {
        font-family: 'Space Grotesk', sans-serif;
        font-weight: 700;
        font-size: 16px;
        letter-spacing: -0.02em;
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .brand span { color: #e11d48; }
      .nav-links { display: flex; align-items: center; gap: 12px; font-size: 12px; color: #a1a1aa; }
      .nav-links a:hover { color: #ffffff; }
      .card {
        background: rgba(24, 24, 27, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 18px;
        padding: 20px;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.06);
      }
      .dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }
      h1, h2, h3 { font-family: 'Space Grotesk', sans-serif; letter-spacing: -0.02em; margin: 0; }
      h1 { font-size: clamp(1.6rem, 4vw, 2.25rem); line-height: 1.18; color: #ffffff; }
      .cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-height: 44px;
        padding: 0 20px;
        border-radius: 999px;
        background: #e11d48;
        color: #ffffff;
        font-size: 14px;
        font-weight: 700;
        border: 1px solid rgba(251, 113, 133, 0.45);
        transition: background 0.15s ease;
      }
      .cta:hover { background: #f43f5e; }
      .mono { font-family: 'JetBrains Mono', monospace; }
      .grid-related {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 12px;
      }
      .related-card {
        display: block;
        padding: 14px;
        border-radius: 14px;
        background: rgba(24, 24, 27, 0.65);
        border: 1px solid rgba(255, 255, 255, 0.09);
      }
      .related-card:hover { border-color: rgba(255, 255, 255, 0.24); }
      .breadcrumb {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 12px;
        color: #a1a1aa;
        margin-bottom: 14px;
      }
      .breadcrumb a:hover { color: #ffffff; text-decoration: underline; }
      .footer {
        margin-top: 40px;
        padding-top: 20px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 12px;
        font-size: 12px;
        color: #71717a;
      }
      .footer a:hover { color: #e4e4e7; text-decoration: underline; }
    </style>
  </head>`;
}

function renderTopbar() {
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <a href="/" class="brand">Cinephile<span>Atlas</span></a>
        <nav class="nav-links" aria-label="Primary">
          <a href="/">Interactive Map</a>
          <a href="/locations/">All Guides</a>
          <a href="/privacy">Privacy</a>
        </nav>
      </div>
    </header>`;
}

function renderAnalyticsSnippet() {
  return `    <script>
      window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    </script>
    <script defer src="/_vercel/insights/script.js"></script>`;
}

function renderFooter() {
  return `
    <footer class="footer">
      <span>CinephileAtlas — Real-World Movie, TV, Anime &amp; Video Game Locations</span>
      <div style="display:flex;gap:14px;">
        <a href="/">Map</a>
        <a href="/locations/">Location Guides</a>
        <a href="/privacy">Privacy Policy</a>
      </div>
    </footer>`;
}

function renderGuidePage(group, relatedGroups) {
  const cat = CATEGORY_META[group.mediaType];
  const canonicalUrl = `${SITE_ORIGIN}/locations/${group.slug}/`;
  const pageTitle =
    group.mediaType === 'game'
      ? `${group.title} Real-Life Locations Map | CinephileAtlas`
      : `Where Was ${group.title} Filmed? Real-Life Map & Locations | CinephileAtlas`;
  const description = buildDescription(group);
  const primarySpot = group.spots[0];
  const primaryMapHref = `/spot/${encodeURIComponent(primarySpot.id)}`;

  let ogImage = null;
  for (const s of group.spots) {
    ogImage =
      toHttpsImageUrl(s.tmdbPosterUrl) ||
      toHttpsImageUrl(s.posterUrl) ||
      toHttpsImageUrl(s.sceneStillUrl) ||
      toHttpsImageUrl(s.wikidataImageUrl);
    if (ogImage) break;
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${SITE_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: cat.label,
            item: `${SITE_ORIGIN}/locations/#cat-${group.mediaType}`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: group.title,
            item: canonicalUrl,
          },
        ],
      },
      {
        '@type': 'WebPage',
        name: pageTitle,
        description,
        url: canonicalUrl,
        mainEntity: {
          '@type': 'ItemList',
          name: `${group.title} Filming & Real-Life Locations`,
          numberOfItems: group.spots.length,
          itemListElement: group.spots.map((spot, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'Place',
              name: `${spot.realSpot} (${spot.realCity}, ${spot.realCountry})`,
              description: spot.sceneNote,
              geo: {
                '@type': 'GeoCoordinates',
                latitude: spot.lat,
                longitude: spot.lng,
              },
            },
          })),
        },
      },
    ],
  };

  const citiesList = Array.from(new Set(group.spots.map((s) => `${s.realCity}, ${s.realCountry}`)));
  const genresText = Array.from(new Set(group.spots.flatMap((s) => s.genres || []))).join(' · ');

  const spotsHtml = group.spots
    .map((spot, idx) => {
      const setting = spot.fictionalLocation || spot.movieSetting;
      const spotLink = `/spot/${encodeURIComponent(spot.id)}`;
      const standInBadge =
        spot.shotDiffersFromSet || spot.isStandIn
          ? `<span class="badge" style="color:#fcd34d;border-color:rgba(251,191,36,0.35);background:rgba(245,158,11,0.12);">${
              group.mediaType === 'game' ? 'Inspired Stand-In' : 'Shot ≠ Set'
            }</span>`
          : '';
      const accessLabel = formatAccessLabel(spot.accessStatus);

      return `
        <article class="card" style="margin-bottom:14px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
            <span class="mono" style="font-size:12px;color:#a1a1aa;font-weight:600;">STOP ${idx + 1} OF ${group.spots.length}</span>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${standInBadge}
              <span class="badge" style="color:#d4d4d8;">${escapeHtml(accessLabel)}</span>
            </div>
          </div>
          <h2 style="font-size:1.15rem;color:#ffffff;margin-bottom:4px;">${escapeHtml(spot.realSpot)}</h2>
          <p style="margin:0 0 10px;font-size:13px;color:#a1a1aa;">
            ${escapeHtml(spot.realCity)}, ${escapeHtml(spot.realCountry)}
            ${
              setting
                ? ` · <strong style="color:#e4e4e7;">${
                    group.mediaType === 'game' ? 'In-Game:' : 'Set In:'
                  }</strong> ${escapeHtml(setting)}`
                : ''
            }
          </p>
          <p style="margin:0 0 12px;font-size:14px;color:#e4e4e7;">${escapeHtml(spot.sceneNote)}</p>
          ${
            spot.visitorTip
              ? `<p style="margin:0 0 12px;font-size:13px;color:#a7f3d0;background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.25);padding:10px 12px;border-radius:10px;"><strong>Visitor Tip:</strong> ${escapeHtml(spot.visitorTip)}</p>`
              : ''
          }
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;font-size:12px;">
            <span class="mono" style="color:#fbbf24;">GPS: ${Number(spot.lat).toFixed(4)}, ${Number(spot.lng).toFixed(4)}</span>
            <a href="${escapeHtml(spotLink)}" style="color:#fb7185;font-weight:700;">View Pin on Map →</a>
          </div>
        </article>`;
    })
    .join('\n');

  const relatedHtml =
    relatedGroups.length > 0
      ? `
      <section style="margin-top:32px;">
        <h2 style="font-size:1.15rem;color:#ffffff;margin-bottom:12px;">Related Location Guides</h2>
        <div class="grid-related">
          ${relatedGroups
            .map((rel) => {
              const rCat = CATEGORY_META[rel.mediaType];
              const rCity = rel.spots[0]?.realCity || '';
              return `
                <a href="/locations/${escapeHtml(rel.slug)}/" class="related-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:11px;color:#a1a1aa;">
                    <span style="display:inline-flex;align-items:center;gap:5px;font-weight:700;color:#e4e4e7;">
                      <span class="dot" style="background:${rCat.color};"></span>${escapeHtml(rCat.singular)}
                    </span>
                    <span class="mono">${rel.releaseYear}</span>
                  </div>
                  <div style="font-weight:700;font-size:14px;color:#ffffff;margin-bottom:2px;">${escapeHtml(rel.title)}</div>
                  <div style="font-size:12px;color:#a1a1aa;">${escapeHtml(rCity)} · ${rel.spots.length} ${rel.spots.length === 1 ? 'spot' : 'spots'}</div>
                </a>`;
            })
            .join('\n')}
        </div>
      </section>`
      : '';

  return `${renderSharedHead({ title: pageTitle, description, canonicalUrl, ogType: 'article', ogImage, jsonLd })}
  <body>
    ${renderTopbar()}
    <main class="wrap">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <span>/</span>
        <a href="/locations/#cat-${group.mediaType}">${escapeHtml(cat.label)}</a>
        <span>/</span>
        <span style="color:#e4e4e7;">${escapeHtml(group.title)}</span>
      </nav>

      <section class="card" style="margin-bottom:22px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px;">
          <span class="badge"><span class="dot" style="background:${cat.color};"></span>${escapeHtml(cat.singular)}</span>
          <span class="badge mono">${group.releaseYear}</span>
          ${genresText ? `<span style="font-size:12px;color:#a1a1aa;">${escapeHtml(genresText)}</span>` : ''}
        </div>

        <h1 style="margin-bottom:10px;">${
          group.mediaType === 'game'
            ? `${escapeHtml(group.title)} — Real-Life Inspiration Locations`
            : `Where Was ${escapeHtml(group.title)} Filmed?`
        }</h1>

        <p style="margin:0 0 18px;font-size:15px;color:#d4d4d8;">
          Explore ${group.spots.length} verified real-world ${
            group.mediaType === 'game' ? 'inspiration' : 'filming'
          } ${group.spots.length === 1 ? 'location' : 'locations'} across ${escapeHtml(
            citiesList.join(' · ')
          )}.
        </p>

        <a href="${escapeHtml(primaryMapHref)}" class="cta">Open on Interactive Map →</a>
      </section>

      <section aria-label="Locations list">
        ${spotsHtml}
      </section>

      ${relatedHtml}
      ${renderFooter()}
    </main>
${renderAnalyticsSnippet()}
  </body>
</html>`;
}

function renderIndexPage(groups) {
  const canonicalUrl = `${SITE_ORIGIN}/locations/`;
  const pageTitle = 'All Curated Filming & Real-Life Location Guides | CinephileAtlas';
  const description = `Browse ${groups.length} curated real-world filming and inspiration location guides for iconic movies, TV shows, anime, and video games.`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: pageTitle,
    description,
    url: canonicalUrl,
  };

  const order = ['movie', 'tv', 'anime', 'game'];
  const sectionsHtml = order
    .map((mt) => {
      const cat = CATEGORY_META[mt];
      const items = groups.filter((g) => g.mediaType === mt);
      if (items.length === 0) return '';

      return `
        <section id="cat-${mt}" style="margin-top:28px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
            <span class="dot" style="background:${cat.color};width:10px;height:10px;"></span>
            <h2 style="font-size:1.25rem;color:#ffffff;">${escapeHtml(cat.label)} (${items.length})</h2>
          </div>
          <div class="grid-related">
            ${items
              .map((g) => {
                const cities = Array.from(new Set(g.spots.map((s) => s.realCity))).slice(0, 2).join(', ');
                return `
                  <a href="/locations/${escapeHtml(g.slug)}/" class="related-card">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:#a1a1aa;margin-bottom:4px;">
                      <span>${escapeHtml(cat.singular)}</span>
                      <span class="mono">${g.releaseYear}</span>
                    </div>
                    <div style="font-weight:700;font-size:14px;color:#ffffff;margin-bottom:4px;">${escapeHtml(g.title)}</div>
                    <div style="font-size:12px;color:#a1a1aa;">${escapeHtml(cities)} · ${g.spots.length} ${g.spots.length === 1 ? 'spot' : 'spots'}</div>
                  </a>`;
              })
              .join('\n')}
          </div>
        </section>`;
    })
    .join('\n');

  return `${renderSharedHead({ title: pageTitle, description, canonicalUrl, ogType: 'website', jsonLd })}
  <body>
    ${renderTopbar()}
    <main class="wrap">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <span>/</span>
        <span style="color:#e4e4e7;">Location Guides</span>
      </nav>

      <section class="card">
        <span class="badge" style="margin-bottom:10px;">Curated Atlas Index</span>
        <h1 style="margin-bottom:10px;">All Curated Filming &amp; Real-Life Location Guides</h1>
        <p style="margin:0 0 16px;font-size:15px;color:#d4d4d8;">
          Explore ${groups.length} curated guides showing exact filming coordinates, scene notes,
          visitor access tips, and real-world inspirations across film, television, anime, and games.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${order
            .map((mt) => {
              const cat = CATEGORY_META[mt];
              const count = groups.filter((g) => g.mediaType === mt).length;
              return count > 0
                ? `<a href="#cat-${mt}" class="badge" style="color:#ffffff;"><span class="dot" style="background:${cat.color};"></span>${escapeHtml(cat.label)} (${count})</a>`
                : '';
            })
            .join('')}
        </div>
      </section>

      ${sectionsHtml}
      ${renderFooter()}
    </main>
${renderAnalyticsSnippet()}
  </body>
</html>`;
}

function renderSitemap(groups) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${SITE_ORIGIN}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE_ORIGIN}/privacy`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_ORIGIN}/locations/`, changefreq: 'weekly', priority: '0.9' },
    ...groups.map((g) => ({
      loc: `${SITE_ORIGIN}/locations/${g.slug}/`,
      changefreq: 'monthly',
      priority: '0.8',
    })),
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('dist/ directory not found. Run vite build before generate-seo.mjs.');
  }

  const rawData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

  // Select ONLY rich, curated entries (exclude boilerplate wd-* entries)
  const curated = rawData.filter(
    (item) =>
      item &&
      !String(item.id).startsWith('wd-') &&
      typeof item.movieTitle === 'string' &&
      item.movieTitle.trim().length > 0 &&
      typeof item.sceneNote === 'string' &&
      item.sceneNote.trim().length >= 20
  );

  // Group by normalized title
  const groupMap = new Map();
  for (const item of curated) {
    const key = item.movieTitle.trim().toLowerCase();
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        title: item.movieTitle.trim(),
        releaseYear: Number(item.releaseYear) || 2024,
        mediaType: normalizeMediaType(item.mediaType),
        spots: [],
      });
    }
    groupMap.get(key).spots.push(item);
  }

  const usedSlugs = new Set();
  const groups = Array.from(groupMap.values())
    .slice(0, MAX_GUIDES)
    .map((g) => {
      let baseSlug = slugify(g.title) || 'location-guide';
      if (usedSlugs.has(baseSlug)) {
        baseSlug = `${baseSlug}-${g.releaseYear}`;
      }
      usedSlugs.add(baseSlug);
      return { ...g, slug: baseSlug };
    });

  fs.mkdirSync(LOCATIONS_DIR, { recursive: true });

  for (const group of groups) {
    const groupCities = new Set(group.spots.map((s) => s.realCity?.toLowerCase()));
    const related = groups
      .filter((other) => other.slug !== group.slug)
      .map((other) => {
        let score = 0;
        if (other.mediaType === group.mediaType) score += 2;
        if (other.spots.some((s) => groupCities.has(s.realCity?.toLowerCase()))) score += 3;
        return { other, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.other);

    const dir = path.join(LOCATIONS_DIR, group.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), renderGuidePage(group, related), 'utf8');
  }

  const sortedForIndex = [...groups].sort((a, b) => a.title.localeCompare(b.title));
  fs.writeFileSync(path.join(LOCATIONS_DIR, 'index.html'), renderIndexPage(sortedForIndex), 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), renderSitemap(sortedForIndex), 'utf8');

  console.log(
    `[generate-seo] Generated ${groups.length} static location guide pages, /locations/ index, and sitemap.xml (${groups.length + 3} URLs).`
  );
}

main();
