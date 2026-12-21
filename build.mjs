/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Builds the package: the library (dist/index.js, React, web_core, markdown-it, zod, MapLibre and deck.gl the page's,
// the map adapter a chunk of its own loaded on first use), the elements alone for a page without React
// (dist/elements.js), the golden surfaces for a gallery (dist/gallery/index.js), the stylesheet (dist/a2ui-react.css), the gallery page (dist/gallery.html, self-contained), and the layouts page
// (dist/layouts.html: the composable shell over golden surfaces).
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { noElk } from './tools/no-elk.mjs';

mkdirSync('dist', { recursive: true });
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const banner = { js: `/* @agentspaces/a2ui-react ${version}, Apache-2.0; built by build.mjs. */` };
const common = { bundle: true, format: 'esm', target: 'es2022', platform: 'browser', jsx: 'automatic', logLevel: 'warning', banner, legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' }, minify: true, sourcemap: false };
const peers = ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client', '@a2ui/react', '@a2ui/react/*', '@a2ui/web_core', '@a2ui/web_core/*', 'markdown-it', 'markdown-it/*', 'zod', 'maplibre-gl', '@deck.gl/*',
  // the blocks' libraries are the page's, each loaded the first time a block asks for it
  'mermaid', 'highlight.js', 'highlight.js/*', 'dompurify'];

const main = await build({ ...common, entryPoints: ['src/index.ts'], outdir: 'dist', splitting: true, chunkNames: 'chunks/[name]-[hash]', external: peers, metafile: true });
await build({ ...common, entryPoints: { elements: 'src/elements/index.ts' }, outdir: 'dist' });
// the work catalog, a bundle entry of its own (@agentspaces/a2ui-react/work): its components and the editor's body (a
// chunk loaded on first use); everything else it imports is the main entry's, imported from the package, so a page holds
// one copy of the renderer whichever entries it loads
const src = resolve('src') + sep;
const own = [resolve('src/components/work') + sep, resolve('src/work') + sep, resolve('src/generated/work-registry')];
const toMain = { name: 'to-main-entry', setup(b) {
  b.onResolve({ filter: /^\.{1,2}\// }, args => {
    const at = resolve(args.resolveDir, args.path);
    if (!at.startsWith(src) || own.some(o => at.startsWith(o))) return undefined;
    return { path: '@agentspaces/a2ui-react', external: true };
  });
} };
const workBuild = await build({ ...common, entryPoints: { work: 'src/components/work/index.ts' }, outdir: 'dist', splitting: true, chunkNames: 'chunks/work-[name]-[hash]', external: [...peers, '@agentspaces/a2ui-react'], plugins: [toMain], metafile: true });
// the third-party pack contract (@agentspaces/a2ui-react/thirdparty: definePack, the property checks, the boundary, the
// shadow root and the token bridge, which a pack's own code imports) and the registration alone
// (@agentspaces/a2ui-react/pack-register: what a host's start-up carries); what either imports of the renderer is the
// main entry's, imported from the package, as the work entry's is
const toMainExcept = files => ({ name: 'to-main-entry-except', setup(b) {
  b.onResolve({ filter: /^\.{1,2}\// }, args => {
    const at = resolve(args.resolveDir, args.path).replace(/\.tsx?$/, '');
    if (!at.startsWith(src) || files.some(f => at === resolve(f).replace(/\.tsx?$/, ''))) return undefined;
    return { path: '@agentspaces/a2ui-react', external: true };
  });
} });
await build({ ...common, entryPoints: { thirdparty: 'src/renderer/thirdparty.ts' }, outdir: 'dist', external: [...peers, '@agentspaces/a2ui-react'],
  plugins: [toMainExcept(['src/renderer/thirdparty.ts', 'src/renderer/pack-register.ts'])] });
await build({ ...common, entryPoints: { 'pack-register': 'src/renderer/pack-register.ts' }, outdir: 'dist', external: [...peers, '@agentspaces/a2ui-react'],
  plugins: [toMainExcept(['src/renderer/pack-register.ts'])] });
// the golden surfaces alone, data for a gallery or a conformance test (./gallery), kept out of dist/index.js (audit F8)
await build({ ...common, entryPoints: { 'gallery/index': 'src/gallery.ts' }, outdir: 'dist' });
await build({ ...common, entryPoints: { gallery: 'src/gallery/main.tsx', layouts: 'src/gallery/layouts.tsx' }, outdir: 'dist', splitting: true, chunkNames: 'chunks/[name]-[hash]', external: [], plugins: [noElk] });
// MapLibre makes its workers from `maplibre-gl-worker.mjs` resolved against its own module URL, the gallery's map
// chunk, so the file sits in dist/chunks (without it the gallery's maps load no tiles)
copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'dist/chunks/maplibre-gl-worker.mjs');
copyFileSync('src/a2ui-react.css', 'dist/a2ui-react.css');
copyFileSync('gallery.html', 'dist/gallery.html');
// the composable shell over golden surfaces, for the accessibility and narrow-screen checks (dist/layouts.html)
copyFileSync('layouts.html', 'dist/layouts.html');
// the layouts page's brand mark (?brand=1, ?portal=1): an SVG drawn as an image, as a look's mark always is
copyFileSync('gallery-mark.svg', 'dist/gallery-mark.svg');
const gz = f => gzipSync(readFileSync('dist/' + f)).length;
// an entry's chunks, read from its build's metafile (dist/chunks also holds the gallery's chunks, some of the same names):
// the chunks it imports when it loads, counted with it as its load (each file gzipped alone, as a browser fetches them),
// and the chunks it loads on first use, each measured on its own
const chunksOf = (meta, entry) => {
  const atLoad = new Set(), lazy = new Set(), todo = [entry];
  while (todo.length) {
    for (const i of meta.outputs[todo.pop()]?.imports ?? []) {
      if (i.external) continue;
      if (i.kind === 'import-statement' && !atLoad.has(i.path)) { atLoad.add(i.path); todo.push(i.path); }
      else if (i.kind === 'dynamic-import') lazy.add(i.path);
    }
  }
  // a chunk loaded on first use may load more (the map adapter under the map); each is listed, and the shared chunks it
  // brings that the entry did not load are listed with it
  for (const todo2 = [...lazy]; todo2.length;) {
    for (const i of meta.outputs[todo2.pop()]?.imports ?? []) {
      if (!i.external && !atLoad.has(i.path) && !lazy.has(i.path)) { lazy.add(i.path); todo2.push(i.path); }
    }
  }
  const at = p => p.replace(/^dist\//, '');
  const named = p => p.replace(/^dist\/chunks\//, '').replace(/-[A-Z0-9]{8}\.js$/, '');
  return { atLoad: { files: 1 + atLoad.size, gzip: gz(at(entry)) + [...atLoad].reduce((n, p) => n + gz(at(p)), 0) },
    // the shared chunks the lazy ones bring, unnamed, are summed as 'shared'
    chunks: [...lazy].sort().reduce((o, p) => { const k = named(p) === 'chunk' ? 'shared' : named(p); o[k] = (o[k] ?? 0) + gz(at(p)); return o; }, {}) };
};
const mainChunks = chunksOf(main.metafile, 'dist/index.js');
const workChunks = chunksOf(workBuild.metafile, 'dist/work.js');
const report = { version, library: { bytes: readFileSync('dist/index.js').length, gzip: gz('index.js'), atLoad: mainChunks.atLoad, chunks: mainChunks.chunks },
  elements: { gzip: gz('elements.js') }, gallery: { bytes: readFileSync('dist/gallery/index.js').length, gzip: gz('gallery/index.js') },
  // the work entry, its start-up total (work.js and the chunks it imports when it loads) and the chunks it loads on first
  // use (the editor's body), each measured gzipped (its budgets are its own)
  work: { bytes: readFileSync('dist/work.js').length, gzip: gz('work.js'), atLoad: workChunks.atLoad, chunks: workChunks.chunks },
  // the pack contract's entry: what a host loads to register packs (each pack's own code is the host's chunk)
  thirdparty: { gzip: gz('thirdparty.js') }, 'pack-register': { gzip: gz('pack-register.js') },
  css: { gzip: gz('a2ui-react.css') } };
writeFileSync('dist/size.json', JSON.stringify(report, null, 2) + '\n');
console.log(`built dist/index.js (${report.library.gzip} B gzipped), dist/work.js (${report.work.gzip} B gzipped), dist/elements.js, dist/a2ui-react.css, dist/gallery.html`);
