// Creates one real page file per tool (audio-to-text.html, pricing.html, ...) from index.html,
// each with its own title, description, address and share tags, and rewrites the sitemap.
// Netlify runs this automatically on every deploy (see netlify.toml). You can also run:  node build-pages.mjs
import fs from "node:fs";

const src = fs.readFileSync("index.html", "utf8");
const seo = JSON.parse(src.match(/<script type="application\/json" id="page-seo">([\s\S]*?)<\/script>/)[1]);
const origin = new URL(src.match(/<link rel="canonical" href="([^"]+)"/)[1]).origin;

const esc = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const pathOf = (k) => (k === "home" ? "/" : "/" + seo[k].slug);
const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";

// #links become real links, so search engines and "open in new tab" work
const realLinks = (h) =>
  h.replace(/href="#(home|audio|video|extract|translate|pricing|about|history|contact)"/g, (_, k) => `href="${pathOf(k)}"`);

function swap(html, re, text, label) {
  if (!re.test(html)) throw new Error("build-pages: could not find " + label + " in index.html");
  return html.replace(re, () => text);
}

function render(key) {
  const p = seo[key];
  let h = realLinks(src);
  h = swap(h, /<body[^>]*>/, `<body data-page="${key}">`, "<body>");
  h = swap(h, /<title>[\s\S]*?<\/title>/, `<title>${esc(p.title)}</title>`, "<title>");
  h = swap(h, /<meta\s+name="description"\s+content="[^"]*"\s*>/, `<meta name="description" content="${esc(p.description)}">`, "description");
  h = swap(h, /<meta\s+name="robots"\s+content="[^"]*"\s*>/, `<meta name="robots" content="${p.robots || DEFAULT_ROBOTS}">`, "robots");
  h = swap(h, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}${pathOf(key)}">`, "canonical");
  h = swap(h, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${origin}${pathOf(key)}">`, "og:url");
  h = swap(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(p.title.replace(/ \| RXKMA$/, ""))}">`, "og:title");
  h = swap(h, /<meta\s+property="og:description"\s+content="[^"]*"\s*>/, `<meta property="og:description" content="${esc(p.description)}">`, "og:description");
  return h;
}

const made = [];
for (const key of Object.keys(seo)) {
  const file = key === "home" ? "index.html" : `${seo[key].slug}.html`;
  fs.writeFileSync(file, render(key));
  made.push(file);
}

// sitemap: every public page (not the private "history" page)
const today = new Date().toISOString().slice(0, 10);
const urls = [
  ...Object.keys(seo).filter((k) => !/noindex/.test(seo[k].robots || "")).map(pathOf),
  "/privacy.html",
  "/terms.html",
];
fs.writeFileSync(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${origin}${u}</loc><lastmod>${today}</lastmod></url>`).join("\n") +
    `\n</urlset>\n`
);
console.log("build-pages: wrote", made.join(", "), "and sitemap.xml");
