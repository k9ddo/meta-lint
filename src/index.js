import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const META_TAG_RE = /<meta\b([^>]*?)\/?>/gi;
const ATTR_RE = /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
const TITLE_RE = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
const CANONICAL_RE = /<link\b[^>]*rel\s*=\s*(?:"canonical"|'canonical'|canonical)[^>]*>/i;
const JSON_LD_RE = /<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/gi;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(str) {
  return str.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

function parseAttributes(rawAttrs) {
  const attrs = {};
  for (const match of rawAttrs.matchAll(ATTR_RE)) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val.trim());
  }
  return attrs;
}

export function extractMeta(html) {
  const tags = {};
  for (const match of html.matchAll(META_TAG_RE)) {
    const attrs = parseAttributes(match[1]);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content !== undefined) {
      tags[key] = attrs.content;
    }
  }

  const titleMatch = html.match(TITLE_RE);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : '';

  const canonicalMatch = html.match(CANONICAL_RE);
  const canonical = canonicalMatch ? parseAttributes(canonicalMatch[0]).href || '' : '';

  return { title, canonical, tags };
}

export function extractJsonLd(html) {
  const items = [];
  const errors = [];
  for (const match of html.matchAll(JSON_LD_RE)) {
    const raw = match[1].trim();
    if (!raw) continue;
    try {
      items.push(JSON.parse(raw));
    } catch (err) {
      errors.push(`Invalid JSON-LD block: ${err.message}`);
    }
  }
  return { items, errors };
}

export function auditHtml(html) {
  const { title, canonical, tags } = extractMeta(html);
  const jsonLd = extractJsonLd(html);
  const errors = [...jsonLd.errors];
  const warnings = [];

  const requiredOg = ['og:title', 'og:description', 'og:image', 'og:url', 'og:type'];
  for (const key of requiredOg) {
    if (!tags[key]) {
      errors.push(`Missing required OpenGraph tag: ${key}`);
    }
  }

  if (tags['og:title'] && tags['og:title'].length > 70) {
    warnings.push(`og:title is ${tags['og:title'].length} chars (recommended <= 70)`);
  }

  if (tags['og:description'] && tags['og:description'].length > 200) {
    warnings.push(`og:description is ${tags['og:description'].length} chars (recommended <= 200)`);
  }

  if (tags['og:image'] && !/^https:\/\//i.test(tags['og:image'])) {
    const base = tags['og:url'] || canonical;
    if (base && /^https?:\/\//i.test(base) && tags['og:image'].startsWith('/')) {
      const resolved = new URL(tags['og:image'], base).href;
      warnings.push(`og:image is relative (${tags['og:image']}); use absolute URL such as ${resolved}`);
    } else {
      warnings.push('og:image should use an absolute https:// URL for Discord/Threads/X');
    }
  }

  if (!tags['twitter:card']) {
    warnings.push('Missing twitter:card (recommended: summary_large_image)');
  } else if (!['summary', 'summary_large_image', 'app', 'player'].includes(tags['twitter:card'])) {
    warnings.push(`Unrecognized twitter:card value: ${tags['twitter:card']}`);
  }

  if (!tags['twitter:image'] && !tags['og:image']) {
    errors.push('Missing both twitter:image and og:image');
  }

  if (!tags['theme-color']) {
    warnings.push('Missing theme-color meta tag (used by Discord embeds)');
  } else if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(tags['theme-color'])) {
    warnings.push(`theme-color should be a hex color (got: ${tags['theme-color']})`);
  }

  if (!title) {
    errors.push('Missing <title> element');
  }

  if (!canonical) {
    warnings.push('Missing <link rel="canonical">');
  } else if (!/^https?:\/\//i.test(canonical)) {
    warnings.push(`Canonical link should be an absolute URL (got: ${canonical})`);
  }

  const score = Math.max(0, Math.min(100, 100 - errors.length * 15 - warnings.length * 5));

  return {
    ok: errors.length === 0,
    score,
    title,
    canonical,
    tags,
    jsonLd: jsonLd.items,
    errors,
    warnings,
  };
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist']);

export async function collectHtmlFiles(dirPath) {
  const files = [];

  async function walk(currentDir) {
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          await walk(join(currentDir, entry.name));
        }
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        files.push(join(currentDir, entry.name));
      }
    }
  }

  await walk(dirPath);
  return files.sort();
}

export async function auditDirectory(dirPath) {
  const files = await collectHtmlFiles(dirPath);
  const results = [];

  for (const filePath of files) {
    const html = await readFile(filePath, 'utf8');
    const report = auditHtml(html);
    results.push({
      file: relative(dirPath, filePath) || filePath,
      ...report,
    });
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  const averageScore = results.length
    ? Math.round(results.reduce((sum, r) => sum + r.score, 0) / results.length)
    : 100;

  return {
    ok: failed === 0,
    directory: dirPath,
    total: results.length,
    passed,
    failed,
    averageScore,
    results,
  };
}
