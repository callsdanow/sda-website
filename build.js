#!/usr/bin/env node
/**
 * SDA Integrations — Static Blog Builder
 *
 * Runs on every Netlify deploy (see netlify.toml).
 * Reads blog/posts/*.md → generates blog/*.html + blog.html + sitemap.xml
 *
 * No npm dependencies — uses only Node.js built-ins.
 */

const fs   = require('fs');
const path = require('path');

// ─── Config ────────────────────────────────────────────────────────────────

const POSTS_DIR   = path.join(__dirname, 'blog', 'posts');
const BLOG_OUT    = path.join(__dirname, 'blog');
const SITE_ROOT   = __dirname;
const BASE_URL    = 'https://sdaintegrations.com';
const TODAY       = new Date().toISOString().slice(0, 10);

// ─── Minimal Markdown → HTML converter (no deps) ───────────────────────────

function inlineMd(text) {
  const saved = [];
  const keep = html => `\u0000${saved.push(html) - 1}\u0000`;
  const attr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  let out = text
    // Inline code
    .replace(/`([^`]+)`/g, (m, code) => keep(`<code>${code}</code>`))
    // Images: ![alt](url "title") — must run before links
    .replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^\n]*?")?\s*\)/g,
      (m, alt, url) => keep(`<img src="${attr(url)}" alt="${attr(alt)}" loading="lazy">`))
    // Links: [text](url "title")
    .replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^\n]*?")?\s*\)/g,
      (m, label, url) => `${keep(`<a href="${attr(url)}">`)}${label}${keep('</a>')}`)
    // Backslash at end of line = line break
    .replace(/\\\n/g, () => keep('<br>'))
    // Escaped characters: \[ \* \_ etc.
    .replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, (m, ch) => keep(ch))
    // Bold + italic
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(?!\s)(.+?)\*/g, '<em>$1</em>')
    .replace(/(^|[^\w])_(?!\s)(.+?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/\n/g, ' ');

  // Restore protected pieces
  while (/\u0000\d+\u0000/.test(out)) {
    out = out.replace(/\u0000(\d+)\u0000/g, (m, i) => saved[i]);
  }
  return out;
}

function mdToHtml(md) {
  const html = [];
  let para = [];
  let list = null; // { tag, items }

  const flushPara = () => {
    if (para.length) html.push(`<p>${inlineMd(para.join('\n').trim())}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map(i => `<li>${inlineMd(i)}</li>`).join('\n');
      html.push(`<${list.tag}>\n${items}\n</${list.tag}>`);
    }
    list = null;
  };
  const flush = () => { flushPara(); flushList(); };

  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    let m;
    if (!line.trim()) { flushPara(); continue; }

    if ((m = line.match(/^(#{1,3}) (.+)$/))) {
      flush();
      html.push(`<h${m[1].length}>${inlineMd(m[2])}</h${m[1].length}>`);
    } else if (/^(---|\*\*\*)\s*$/.test(line)) {
      flush();
      html.push('<hr>');
    } else if ((m = line.match(/^\s*([-*+]|\d+\.) +(.+)$/))) {
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      flushPara();
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push(m[2]);
    } else if (list && /^\s+/.test(line)) {
      list.items[list.items.length - 1] += '\n' + line.trim();
    } else {
      flushList();
      para.push(line);
    }
  }
  flush();

  return html.join('\n\n');
}

// ─── Parse frontmatter ──────────────────────────────────────────────────────

function parseFrontmatter(raw) {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: raw };

  const meta = {};
  match[1].split('\n').forEach(line => {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) {
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      meta[m[1]] = val;
    }
  });

  return { meta, body: match[2].trim() };
}

// ─── Slug from filename ─────────────────────────────────────────────────────

function slugFromFilename(filename) {
  // "2026-10-11-my-post-title.md" → "my-post-title"
  return filename.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '');
}

// ─── Format date for display ────────────────────────────────────────────────

function formatDate(dateStr) {
  // Accepts "2026-12-27" as well as CMS values like "2026-12-27T00:19:00.000-08:00"
  const str = String(dateStr);
  const day = str.match(/^\d{4}-\d{2}-\d{2}/);
  const d = new Date(day ? day[0] + 'T12:00:00Z' : str);
  if (isNaN(d)) return str;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

// ─── Generate individual post HTML ─────────────────────────────────────────

function generatePostHtml(slug, meta, bodyHtml) {
  const title       = meta.title   || 'Blog Post';
  const dateStr     = meta.date    || TODAY;
  const excerpt     = meta.excerpt || '';
  const cover       = meta.cover   || '';
  const displayDate = formatDate(dateStr);
  const canonicalUrl = `${BASE_URL}/blog/${slug}`;

  const coverHtml = cover
    ? `<img src="${cover}" alt="${title}" class="post-cover-image" loading="lazy">`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <base href="/blog/">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} | SDA Integrations</title>
  <meta name="description" content="${excerpt}">
  <link rel="icon" type="image/png" href="../images/favicon-32.png">
  <link rel="canonical" href="${canonicalUrl}">
  <meta property="og:title" content="${title} | SDA Integrations">
  <meta property="og:description" content="${excerpt}">
  <meta property="og:type" content="article">
  <meta property="og:url" content="${canonicalUrl}">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": "${title.replace(/"/g, '\\"')}",
    "datePublished": "${dateStr}",
    "dateModified": "${dateStr}",
    "description": "${excerpt.replace(/"/g, '\\"')}",
    "author": { "@type": "Organization", "name": "SDA Integrations" },
    "publisher": {
      "@type": "Organization",
      "name": "SDA Integrations",
      "logo": { "@type": "ImageObject", "url": "${BASE_URL}/images/logo.png" }
    },
    "mainEntityOfPage": "${canonicalUrl}"
  }
  </script>
  <link rel="stylesheet" href="../style.css">
  <style>
    .post-hero { padding: 140px 5% 60px; border-bottom: 1px solid var(--gray-border); }
    .post-meta { font-size: 13px; font-weight: 600; color: var(--blue-light); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 16px; }
    .post-hero h1 { font-size: clamp(28px, 4vw, 48px); font-weight: 800; line-height: 1.2; margin-bottom: 20px; }
    .post-lead { font-size: 18px; color: var(--gray-light); line-height: 1.7; max-width: 680px; }
    .post-cover-image { width: 100%; max-height: 420px; object-fit: cover; border-radius: var(--radius); margin-bottom: 40px; display: block; }
    .post-content { max-width: 720px; margin: 0 auto; padding: 60px 5% 80px; }
    .post-content h2 { font-size: 24px; font-weight: 700; color: var(--white); margin: 40px 0 14px; }
    .post-content h3 { font-size: 18px; font-weight: 700; color: var(--white); margin: 28px 0 10px; }
    .post-content p { font-size: 16px; color: var(--gray-light); line-height: 1.8; margin-bottom: 18px; }
    .post-content ul, .post-content ol { margin: 0 0 20px 24px; padding: 0; }
    .post-content li { font-size: 16px; color: var(--gray-light); line-height: 1.75; margin-bottom: 8px; }
    .post-content strong { color: var(--white); font-weight: 600; }
    .post-content em { font-style: italic; }
    .post-content img:not(.post-cover-image) { display: block; max-width: 100%; max-height: 600px; width: auto; height: auto; margin: 28px auto; border-radius: var(--radius); }
    .post-content code { background: var(--gray-border); padding: 2px 6px; border-radius: 4px; font-size: 14px; }
    .post-content a { color: var(--blue-light); }
    .post-content a:hover { color: var(--white); }
    .post-content hr { border: none; border-top: 1px solid var(--gray-border); margin: 36px 0; }
    .post-back { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; color: var(--gray-light); text-decoration: none; margin-bottom: 32px; }
    .post-back:hover { color: var(--white); }
  </style>
</head>
<body>

<div id="nav-inject"></div>

<div class="post-hero">
  <div style="max-width:800px;margin:0 auto;">
    <p class="post-meta">📝 ${displayDate} · SDA Integrations Blog</p>
    <h1>${title}</h1>
    <p class="post-lead">${excerpt}</p>
  </div>
</div>

<div class="post-content">
  <a href="../blog" class="post-back">← Back to Blog</a>
  ${coverHtml}
  ${bodyHtml}

  <div style="margin-top:60px;padding:32px;border:1px solid var(--gray-border);border-radius:var(--radius);background:var(--black2);">
    <h3 style="margin-top:0;">Have a project in mind?</h3>
    <p>SDA Integrations is a licensed low-voltage contractor (C-7 CSLB) based in Valley Glen, CA. Free on-site assessments, no obligation.</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <a href="../pages/contact" class="btn-primary">Get Free Quote →</a>
      <a href="tel:8182841945" class="btn-secondary">📞 (818) 284-1945</a>
    </div>
  </div>
</div>

<div id="footer-inject"></div>

<script src="../shared.js"></script>
<script>
  document.getElementById('nav-inject').innerHTML = getNav('blog', '../');
  document.getElementById('footer-inject').innerHTML = getFooter('../');
</script>
</body>
</html>`;
}

// ─── Generate blog listing page (blog.html) ─────────────────────────────────

function generateBlogIndex(posts) {
  const postCardsHtml = posts.length === 0
    ? `<p style="color:var(--gray-light);text-align:center;padding:60px 0;">No posts yet — check back soon.</p>`
    : posts.map(p => {
        const coverHtml = p.cover
          ? `<img src="${p.cover}" alt="${p.title}" class="post-cover" loading="lazy">`
          : `<div class="post-cover-placeholder">📡</div>`;
        return `
      <div class="post-card">
        <a href="blog/${p.slug}" style="text-decoration:none;display:block;">
          ${coverHtml}
          <div class="post-body">
            <p class="post-date">${formatDate(p.date)}</p>
            <h2 class="post-title">${p.title}</h2>
            <p class="post-excerpt">${p.excerpt}</p>
            <span class="post-read-more">Read article →</span>
          </div>
        </a>
      </div>`;
      }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <base href="/">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Blog — Security Systems Tips & Guides | SDA Integrations</title>
  <meta name="description" content="Expert guides on CCTV installation, access control, structured cabling, and commercial security systems from SDA Integrations — Los Angeles low-voltage contractor.">
  <link rel="icon" type="image/png" href="images/favicon-32.png">
  <link rel="canonical" href="${BASE_URL}/blog">
  <meta property="og:title" content="Blog — Security Systems Tips & Guides | SDA Integrations">
  <meta property="og:description" content="Expert guides on CCTV, access control, and low-voltage systems from SDA Integrations, Los Angeles.">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${BASE_URL}/blog">
  <link rel="stylesheet" href="style.css">
  <style>
    .blog-hero { padding: 140px 5% 80px; border-bottom: 1px solid var(--gray-border); }
    .posts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 28px; margin-top: 48px; }
    .post-card { border: 1px solid var(--gray-border); border-radius: var(--radius); overflow: hidden; background: var(--black2); transition: border-color var(--transition), transform var(--transition); }
    .post-card:hover { border-color: var(--blue-light); transform: translateY(-2px); }
    .post-cover { width: 100%; height: 200px; object-fit: cover; display: block; }
    .post-cover-placeholder { width: 100%; height: 200px; background: linear-gradient(135deg, var(--black2) 0%, #1a2744 100%); display: flex; align-items: center; justify-content: center; font-size: 48px; }
    .post-body { padding: 24px; }
    .post-date { font-size: 12px; font-weight: 600; color: var(--blue-light); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 8px; }
    .post-title { font-size: 18px; font-weight: 700; color: var(--white); line-height: 1.4; margin-bottom: 10px; }
    .post-excerpt { font-size: 14px; color: var(--gray-light); line-height: 1.6; margin-bottom: 16px; }
    .post-read-more { font-size: 13px; font-weight: 600; color: var(--blue-light); }
  </style>
</head>
<body>

<div id="nav-inject"></div>

<div class="blog-hero">
  <div style="max-width:800px;margin:0 auto;">
    <p class="section-label">SDA Integrations Blog</p>
    <h1 style="font-size:clamp(32px,5vw,56px);font-weight:800;line-height:1.15;margin-bottom:20px;">Security Systems<br>Tips & Guides</h1>
    <p style="font-size:18px;color:var(--gray-light);line-height:1.7;max-width:600px;">Practical advice on CCTV, access control, structured cabling, and commercial security from our technicians in Los Angeles.</p>
  </div>
</div>

<section>
  <div style="max-width:1200px;margin:0 auto;">
    <div class="posts-grid">
      ${postCardsHtml}
    </div>
  </div>
</section>

<div class="cta-band">
  <div>
    <h2>Need help with your security system?</h2>
    <p>Free on-site assessment · C-7 Licensed · Greater Los Angeles</p>
  </div>
  <a href="pages/contact" class="btn-white">Get Free Quote →</a>
</div>

<div id="footer-inject"></div>

<script src="shared.js"></script>
<script>
  document.getElementById('nav-inject').innerHTML = getNav('blog', '');
  document.getElementById('footer-inject').innerHTML = getFooter('');
</script>
</body>
</html>`;
}

// ─── Generate sitemap.xml ───────────────────────────────────────────────────

function generateSitemap(posts) {
  const staticPages = [
    { url: '/',                              priority: '1.0', freq: 'monthly' },
    { url: '/pages/cctv',               priority: '0.9', freq: 'monthly' },
    { url: '/pages/access-control',     priority: '0.9', freq: 'monthly' },
    { url: '/pages/structured-cabling', priority: '0.9', freq: 'monthly' },
    { url: '/pages/service-areas',      priority: '0.8', freq: 'monthly' },
    { url: '/pages/contact',            priority: '0.7', freq: 'yearly'  },
    { url: '/blog',                     priority: '0.8', freq: 'weekly'  },
  ];

  const staticXml = staticPages.map(p => `
  <url>
    <loc>${BASE_URL}${p.url}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${p.freq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`).join('');

  const postXml = posts.map(p => `
  <url>
    <loc>${BASE_URL}/blog/${p.slug}</loc>
    <lastmod>${p.date || TODAY}</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.7</priority>
  </url>`).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticXml}
${postXml}
</urlset>`;
}

// ─── Generate _redirects (301: .html → clean URL) ───────────────────────────

function generateRedirects(posts) {
  const pages = [
    'blog',
    'pages/cctv',
    'pages/access-control',
    'pages/structured-cabling',
    'pages/service-areas',
    'pages/contact',
    ...posts.map(p => `blog/${p.slug}`),
  ];

  // "301!" forces the redirect even though the .html file exists
  const rules = pages.map(p => `/${p}.html  /${p}  301!`);
  return ['/index.html  /  301!', ...rules].join('\n') + '\n';
}

// ─── Main ───────────────────────────────────────────────────────────────────

function build() {
  console.log('🔨 SDA Blog Builder — starting...');

  // Ensure output dir exists
  if (!fs.existsSync(BLOG_OUT)) fs.mkdirSync(BLOG_OUT, { recursive: true });

  // Read all .md files
  const mdFiles = fs.existsSync(POSTS_DIR)
    ? fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.md')).sort().reverse()
    : [];

  console.log(`   Found ${mdFiles.length} post(s) in blog/posts/`);

  const posts = [];

  for (const filename of mdFiles) {
    const raw  = fs.readFileSync(path.join(POSTS_DIR, filename), 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const slug     = slugFromFilename(filename);
    const bodyHtml = mdToHtml(body);

    // Write individual post HTML
    const postHtml = generatePostHtml(slug, meta, bodyHtml);
    const outPath  = path.join(BLOG_OUT, `${slug}.html`);
    fs.writeFileSync(outPath, postHtml, 'utf8');
    console.log(`   ✓ blog/${slug}.html`);

    posts.push({
      slug,
      title:   meta.title   || slug,
      date:    meta.date    || TODAY,
      excerpt: meta.excerpt || '',
      cover:   meta.cover   || '',
    });
  }

  // Write blog.html listing
  const blogIndex = generateBlogIndex(posts);
  fs.writeFileSync(path.join(SITE_ROOT, 'blog.html'), blogIndex, 'utf8');
  console.log('   ✓ blog.html');

  // Write sitemap.xml
  const sitemap = generateSitemap(posts);
  fs.writeFileSync(path.join(SITE_ROOT, 'sitemap.xml'), sitemap, 'utf8');
  console.log('   ✓ sitemap.xml');

  // Write _redirects
  fs.writeFileSync(path.join(SITE_ROOT, '_redirects'), generateRedirects(posts), 'utf8');
  console.log('   ✓ _redirects');

  console.log(`🚀 Build complete — ${posts.length} post(s) published.`);
}

build();
