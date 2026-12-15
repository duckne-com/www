#!/usr/bin/env node
/**
 * Checks site/ before it is published (CI runs it too):
 *
 *   npm run check
 *
 * - every page has lang, charset, viewport and a title; every page but 404 a canonical URL on the
 *   CNAME's host, with a trailing slash;
 * - every internal link and asset (href / src starting with "/" or "#") exists, including the
 *   #fragment it points at;
 * - the legal pages have a Vietnamese and an English version (<article id="vi" lang="vi">,
 *   <article id="en" lang="en">) with the same number of sections, so the two do not drift apart;
 * - when the mobile shell sits next to this folder (../mobile-shell), the legal URLs its prod
 *   config links to exist here.
 * Exits 1 on any problem. No dependencies: the pages are simple enough for regular expressions.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { resolvePath, root } from './site.mjs';

const LEGAL_PAGES = ['privacy-policy/index.html', 'terms/index.html', 'account-deletion/index.html'];

const problems = [];
const report = (file, message) => problems.push(`${file}: ${message}`);

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(full);
    return entry.name.endsWith('.html') ? [full] : [];
  });
}

const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const count = (html, re) => [...html.matchAll(re)].length;

const host = readFileSync(path.join(root, 'CNAME'), 'utf8').trim();
const pages = htmlFiles(root);
const cache = new Map(pages.map((file) => [file, readFileSync(file, 'utf8')]));
let links = 0;

for (const file of pages) {
  const rel = path.relative(root, file);
  const html = cache.get(file);

  if (!/^<!doctype html>/i.test(html.trimStart())) report(rel, 'does not start with <!doctype html>');
  if (!/<html[^>]*\slang="[a-z]{2}"/.test(html)) report(rel, '<html> has no lang');
  if (!/<meta charset="utf-8">/i.test(html)) report(rel, 'no <meta charset="utf-8">');
  if (!/<meta name="viewport"/.test(html)) report(rel, 'no viewport meta');
  if (!/<title>[^<]+<\/title>/.test(html)) report(rel, 'no <title>');
  if (rel !== '404.html') {
    const canonical = /<link rel="canonical" href="([^"]+)">/.exec(html)?.[1];
    if (!canonical) report(rel, 'no canonical link');
    else if (new URL(canonical).host !== host) report(rel, `canonical ${canonical} is not on ${host} (CNAME)`);
    else if (!canonical.endsWith('/')) report(rel, `canonical ${canonical} should end with / (GitHub Pages 301s the other form)`);
  }

  for (const [, attr, value] of html.matchAll(/\s(href|src)="([^"]*)"/g)) {
    if (/^(https?:|mailto:|tel:)/.test(value)) continue;
    links += 1;
    const [target, fragment] = value.split('#');
    let targetFile = file;
    if (target) {
      if (!target.startsWith('/')) {
        report(rel, `${attr}="${value}" is relative; use a path from the site root`);
        continue;
      }
      targetFile = resolvePath(target);
      if (!targetFile) {
        report(rel, `${attr}="${value}" points to nothing`);
        continue;
      }
      const pathOnly = target.split('#')[0];
      if (pathOnly !== '/' && !pathOnly.endsWith('/') && !path.extname(pathOnly) && targetFile.endsWith(`${path.sep}index.html`)) {
        report(rel, `${attr}="${value}" should use the trailing-slash URL (${pathOnly}/)`);
      }
    }
    if (fragment && targetFile.endsWith('.html')) {
      const targetHtml = cache.get(targetFile) ?? readFileSync(targetFile, 'utf8');
      if (!ids(targetHtml).has(fragment)) report(rel, `${attr}="${value}": no id="${fragment}" there`);
    }
  }
}

for (const rel of LEGAL_PAGES) {
  const html = cache.get(path.join(root, rel));
  if (!html) {
    report(rel, 'is missing');
    continue;
  }
  const vi = /<article id="vi" lang="vi">([\s\S]*?)<\/article>/.exec(html)?.[1];
  const en = /<article id="en" lang="en">([\s\S]*?)<\/article>/.exec(html)?.[1];
  if (!vi || !en) {
    report(rel, 'needs <article id="vi" lang="vi"> and <article id="en" lang="en">');
    continue;
  }
  for (const [tag, re] of [['h2', /<h2[\s>]/g], ['li', /<li[\s>]/g], ['tr', /<tr[\s>]/g]]) {
    const [a, b] = [count(vi, re), count(en, re)];
    if (a !== b) report(rel, `Vietnamese has ${a} <${tag}>, English ${b}: keep the two versions in step`);
  }
}

for (const rel of ['sitemap.xml', 'robots.txt', 'favicon.ico', 'assets/og-cover.png', 'assets/apple-touch-icon.png']) {
  if (!existsSync(path.join(root, rel))) report(rel, 'is missing');
}
const robots = existsSync(path.join(root, 'robots.txt')) ? readFileSync(path.join(root, 'robots.txt'), 'utf8') : '';
if (robots && !robots.includes(`Sitemap: https://${host}/sitemap.xml`)) {
  report('robots.txt', `must declare Sitemap: https://${host}/sitemap.xml`);
}

// The URLs the app links to (mobile-shell config-prod.yaml, features.legal) must exist here.
const shellConfig = path.resolve(root, '..', '..', 'mobile-shell', 'config', 'config-prod.yaml');
if (existsSync(shellConfig)) {
  const yaml = readFileSync(shellConfig, 'utf8');
  for (const [, key, url] of yaml.matchAll(/^\s+(\w+Url):\s*(https:\/\/\S+)/gm)) {
    const u = new URL(url);
    if (u.host !== host) continue;
    if (!resolvePath(u.pathname)) report('mobile-shell/config/config-prod.yaml', `${key} ${url} has no page here`);
  }
}

if (problems.length > 0) {
  console.error(`check: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check: ${pages.length} pages, ${links} internal links, ${LEGAL_PAGES.length} legal pages in vi and en: all good`);
