// Builds profile/data/preview.html (self-contained) and serves it locally.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
const root = new URL('../', import.meta.url);
const readme = await readFile(new URL('README.md', root), 'utf8');
const paths = [...new Set(readme.match(/profile\/cards\/[\w-]+\.svg/g))];
const uris = {};
for (const p of paths) uris[p] = 'data:image/svg+xml;base64,' + (await readFile(new URL(p, root))).toString('base64');
const column = (mode) => {
  let html = readme.replace(/<source[^>]*>/g, '');
  if (mode === 'dark') html = html.replace(/-light\.svg/g, '-dark.svg');
  return html.replace(/profile\/cards\/[\w-]+\.svg/g, (p) => uris[p]);
};
const page = `<!doctype html><meta charset="utf-8"><title>Profile preview</title><style>body{margin:0;font-family:sans-serif}section{padding:24px 0}section>div{width:846px;max-width:96%;margin:auto}img{max-width:100%;height:auto}.d{background:#0d1117;color:#fff}</style>
<section><div><h2>Light</h2>${column('light')}</div></section><section class="d"><div><h2>Dark</h2>${column('dark')}</div></section>`;
await mkdir(new URL('profile/data/', root), { recursive: true });
await writeFile(new URL('profile/data/preview.html', root), page);
if (!process.argv.includes('--no-serve')) createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page))
  .listen(4173, '127.0.0.1', () => console.log('Preview: http://localhost:4173'));
