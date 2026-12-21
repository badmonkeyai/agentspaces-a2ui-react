#!/usr/bin/env node
/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The catalog generator of the open renderer: one source for the
// React renderer of the open catalogs. It reads the agentspaces-viz and agentspaces-widgets catalogs, the golden
// surfaces and the look-and-feel schema of agentspaces-a2ui, and the agentspaces-geo catalog and its golden surfaces of
// agentspaces-a2ui-geo, and writes src/generated/:
//
//   catalogs.ts   the open catalog ids and their component names, in the catalogs' order
//   props.ts      one TypeScript interface per open component from its catalog's property schemas
//   registry.ts   the implementations this package draws, imported from src/components/<viz|widgets>/<Name>.tsx
//   work-registry.ts  the agentspaces-work implementations (src/components/work/<Name>.tsx), which the separate bundle
//                 entry @agentspaces/a2ui-react/work registers, so the main entry carries none of them
//   goldens.ts    the golden surfaces the gallery draws and the conformance test checks, and the examples kept next to
//                 a catalog (catalogs/<id>/examples.json) for the components with no golden surface
//   look.ts       the look-and-feel JSON Schema and its TypeScript type
//   SOURCE.json   the digest of every input and output
//
// Usage: node tools/generate.mjs [--check]
//   --check regenerates in memory and fails when a generated file differs from what the inputs give, when a drawn
//   component has no implementation, or when src/components/viz or src/components/widgets holds a file its catalog
//   does not name.
//
// A host draws the components this package does not yet draw (HOSTED) by registering them (registerComponents).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const a2ui = resolve(pkg, '..', 'agentspaces-a2ui');
const a2uiGeo = resolve(pkg, '..', 'agentspaces-a2ui-geo');
const check = process.argv.includes('--check');

const INPUTS = {
  'agentspaces-viz': join(a2ui, 'src/main/resources/catalogs/agentspaces-viz/catalog.json'),
  'agentspaces-widgets': join(a2ui, 'src/main/resources/catalogs/agentspaces-widgets/catalog.json'),
  'agentspaces-geo': join(a2uiGeo, 'src/main/resources/catalogs/agentspaces-geo/catalog.json'),
  'agentspaces-blocks': join(a2ui, 'src/main/resources/catalogs/agentspaces-blocks/catalog.json'),
  'agentspaces-work': join(a2ui, 'src/main/resources/catalogs/agentspaces-work/catalog.json'),
  goldens: join(a2ui, 'src/test/resources/golden/surfaces.json'),
  geoGoldens: join(a2uiGeo, 'src/test/resources/golden/surfaces.json'),
  // srad/a2ui-remix.md §10.27: the examples kept next to a catalog, for its components with no golden surface (the gallery
  // and the conformance test draw them; the console's Widget catalog shows them as each component's example)
  widgetsExamples: join(a2ui, 'src/main/resources/catalogs/agentspaces-widgets/examples.json'),
  blocksExamples: join(a2ui, 'src/main/resources/catalogs/agentspaces-blocks/examples.json'),
  look: join(a2ui, 'src/main/resources/catalogs/look-and-feel.schema.json'),
};
/**
 * The open components a host still draws in 0.6.x: the widgets catalog's ApprovalCard and TimelineStrip, which read a
 * platform's own approvals and events. This package draws Chat, FileTree and FilePreview, and
 * their aliases ChatInput, Conversation and FileShare through them.
 */
const HOSTED = { 'agentspaces-viz': [], 'agentspaces-widgets': ['ApprovalCard', 'TimelineStrip'], 'agentspaces-geo': [], 'agentspaces-blocks': [], 'agentspaces-work': [] };
const DRAWN = ['agentspaces-viz', 'agentspaces-widgets', 'agentspaces-geo', 'agentspaces-blocks'];
/** The catalogs drawn by a bundle entry of their own, not the main entry: the entry registers them when a page imports it. */
const ENTRIES = ['agentspaces-work'];
/** The folder of each drawn catalog's implementations. */
const FOLDERS = { 'agentspaces-viz': 'viz', 'agentspaces-widgets': 'widgets', 'agentspaces-geo': 'geo', 'agentspaces-blocks': 'blocks', 'agentspaces-work': 'work' };
const OUT = join(pkg, 'src/generated');

const read = p => { if (!existsSync(p)) throw new Error('missing input ' + p); return readFileSync(p, 'utf8'); };
const sha = s => createHash('sha256').update(s).digest('hex');
const inputs = Object.fromEntries(Object.entries(INPUTS).map(([k, p]) => [k, read(p)]));
const catalogs = Object.fromEntries(['agentspaces-viz', 'agentspaces-widgets', 'agentspaces-geo', 'agentspaces-blocks', 'agentspaces-work'].map(k => [k, JSON.parse(inputs[k])]));
// agentspaces-a2ui's goldens, then agentspaces-a2ui-geo's (the geo catalog's components, srad/agentspaces-geo.md phase 2),
// then the examples kept next to the catalogs (srad/a2ui-remix.md §10.27)
const goldens = { surfaces: [...JSON.parse(inputs.goldens).surfaces, ...JSON.parse(inputs.geoGoldens).surfaces,
  ...JSON.parse(inputs.widgetsExamples).examples, ...JSON.parse(inputs.blocksExamples).examples] };
{
  const ids = new Set();
  for (const g of goldens.surfaces) { if (ids.has(g.surfaceId)) throw new Error('two goldens or examples share the surface id ' + g.surfaceId); ids.add(g.surfaceId); }
}
const look = JSON.parse(inputs.look);
const header = '// GENERATED by tools/generate.mjs from the agentspaces-a2ui catalogs; do not edit (the build checks this file against its inputs).\n';
const names = id => Object.keys(catalogs[id].components);
const drawn = id => names(id).filter(n => !(HOSTED[id] ?? []).includes(n));

const catalogsTs = header + `/** The open catalogs: the id a surface names and the components each declares, in the catalogs' order. */
export const OPEN_CATALOGS = {
${Object.keys(catalogs).map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(names(k))},`).join('\n')}
} as const;
export type OpenCatalogId = keyof typeof OPEN_CATALOGS;
/** The open components a host draws until this package does (registerComponents). */
export const HOSTED: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(HOSTED)};
`;

/** A property name as a TypeScript key: an identifier as it is, anything else (A2UI 1.0's "@path") quoted. */
const key = k => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

/**
 * A schema with its $ref followed: a reference into the same catalog (#/$defs/..., the shared types of a closed 1.0
 * catalog) reads as its definition, and one outside it (A2UI 1.0's common types) as unknown.
 */
function deref(schema, catalog) {
  for (let hops = 0; schema && typeof schema === 'object' && typeof schema.$ref === 'string' && hops < 16; hops++) {
    if (!schema.$ref.startsWith('#/')) return undefined;
    schema = schema.$ref.slice(2).split('/').reduce((node, step) => (node == null ? node : node[step.replace(/~1/g, '/').replace(/~0/g, '~')]), catalog);
  }
  return schema;
}
function tsType(schema, catalog) {
  schema = deref(schema, catalog);
  if (!schema || typeof schema !== 'object') return 'unknown';
  if (schema.enum) return schema.enum.map(v => JSON.stringify(v)).join(' | ');
  if (schema.oneOf) return schema.oneOf.map(s => tsType(s, catalog)).join(' | ');
  switch (schema.type) {
    case 'string': return 'string';
    case 'integer': case 'number': return 'number';
    case 'boolean': return 'boolean';
    case 'array': return `Array<${tsType(schema.items, catalog)}>`;
    case 'object': {
      if (!schema.properties) return 'Record<string, unknown>';
      const req = new Set(schema.required || []);
      return `{ ${Object.entries(schema.properties).map(([k, v]) => `${key(k)}${req.has(k) ? '' : '?'}: ${tsType(v, catalog)}`).join('; ')} }`;
    }
    default: return 'unknown';
  }
}
/**
 * A2UI 1.0's envelope properties (its ComponentCommon): a closed catalog declares them on every component so its
 * additionalProperties false admits them, and every component carries them, so no interface lists them again.
 */
const ENVELOPE = new Set(['component', 'id', 'catalogId', 'accessibility', 'metadata']);
let propsTs = header + `/** The properties of each open component as its catalog declares them; a component's id and name come with every A2UI component. */\n`;
for (const id of Object.keys(catalogs)) {
  for (const [name, spec] of Object.entries(catalogs[id].components)) {
    const req = new Set(spec.required || []);
    propsTs += `\n/** ${id}: ${(spec.description || '').replace(/\*\//g, '* /')}${spec.deprecated === true ? '\n * @deprecated the catalog marks it deprecated: use its current replacement.' : ''} */\nexport interface ${name}Props {\n  id: string;\n  component: ${JSON.stringify(name)};\n`;
    // A2UI 1.0's component definitions name the component as a const; the interface writes it above
    for (const [k, v] of Object.entries(spec.properties || {})) if (!ENVELOPE.has(k)) propsTs += `  ${key(k)}${req.has(k) ? '' : '?'}: ${tsType(v, catalogs[id])};${v.description ? '   // ' + v.description : ''}\n`;
    propsTs += `  [extra: string]: unknown;\n}\n`;
  }
}
propsTs += `\n/** What each open catalog requires of each component, by catalog id then name. */\nexport const OPEN_REQUIRED: Record<string, Record<string, readonly string[]>> = {\n${Object.keys(catalogs).map(id => `  ${JSON.stringify(id)}: { ${Object.entries(catalogs[id].components).map(([n, s]) => `${n}: ${JSON.stringify((s.required || []).filter(r => r !== 'component'))}`).join(', ')} },`).join('\n')}\n};\n`;

let registryTs = header + `import type { Implementation } from '../renderer/implementation';\n`;
for (const id of DRAWN) for (const name of drawn(id)) registryTs += `import { ${name} as ${FOLDERS[id]}_${name} } from '../components/${FOLDERS[id]}/${name}';\n`;
registryTs += `\n/** The implementations this package draws, by catalog id then name; the basic catalog is web_core's. */\nexport const OPEN_IMPLEMENTATIONS: Record<string, Record<string, Implementation>> = {\n`;
for (const id of DRAWN) registryTs += `  ${JSON.stringify(id)}: { ${drawn(id).map(n => `${n}: ${FOLDERS[id]}_${n}`).join(', ')} },\n`;
registryTs += `};\n`;

let workRegistryTs = header + `import type { Implementation } from '../renderer/implementation';\n`;
for (const id of ENTRIES) for (const name of drawn(id)) workRegistryTs += `import { ${name} as ${FOLDERS[id]}_${name} } from '../components/${FOLDERS[id]}/${name}';\n`;
workRegistryTs += `\n/** The implementations of the catalogs a bundle entry of their own draws, by catalog id then name. */\nexport const ENTRY_IMPLEMENTATIONS: Record<string, Record<string, Implementation>> = {\n`;
for (const id of ENTRIES) workRegistryTs += `  ${JSON.stringify(id)}: { ${drawn(id).map(n => `${n}: ${FOLDERS[id]}_${n}`).join(', ')} },\n`;
workRegistryTs += `};\n`;

const goldensTs = header + `/** The golden surfaces of agentspaces-a2ui (src/test/resources/golden/surfaces.json): the envelopes and the text a person must find; a frame component has four (full, empty, loading, error). */\nexport interface GoldenSurface { name: string; state?: string; surfaceId: string; catalogId: string; envelopes: Array<Record<string, unknown>>; expectText: string[] }\nexport const GOLDENS: GoldenSurface[] = ${JSON.stringify(goldens.surfaces, null, 2)};\n`;
const lookTs = header + `/** The look-and-feel JSON Schema of the open library, and the shape a renderer takes. */\nexport const LOOK_SCHEMA = ${JSON.stringify(look, null, 2)} as const;
export interface ModeTokens {
  color: { surface: string; ink: string; inkMuted?: string; accent: string; bar?: string; panel?: string; field?: string; button?: string; highlight?: string; highlightInk?: string; info?: string; inkFaint?: string; accentInk?: string; line?: string; lineStrong?: string; categorical: string[]; sequential?: string; diverging?: { warm?: string; neutral?: string; cool?: string }; status: Record<string, string> & { good: string; warning: string; serious: string; critical: string } };
  type?: { family?: string; mono?: string; scale?: number[] };
  space?: { unit?: number; density?: 'comfortable' | 'compact' };
  radius?: number;
  shadow?: 'none' | 'soft' | 'strong';
  finish?: 'flat' | 'gradient';
}
/** A look's brand (version 2): its title, its mark (an image address, never a data: or javascript: URL) and its header's colours. */
export interface LookBrand { title: string; mark?: { src: string; alt: string; mediaType?: 'image/svg+xml' | 'image/png'; digest?: string; size?: number }; colors?: { header?: string; headerInk?: string } }
/** The tokens one width class overrides (version 2): mobile below 768 px of the page's width, desktop from 768 px. */
export interface LookBreakpoint { density?: 'comfortable' | 'compact'; scale?: number[]; radius?: number }
export interface LookAndFeel { schemaVersion: 1 | 2; id: string; name?: string; tokens: ModeTokens; dark?: ModeTokens; texture?: { fill?: 'diagonal' | 'dots' | 'none' }; validated?: { at?: string; by?: string; ok?: boolean }; version?: number; state?: string; brand?: LookBrand; breakpoints?: { mobile?: LookBreakpoint; desktop?: LookBreakpoint } }
`;

const outputs = { 'catalogs.ts': catalogsTs, 'props.ts': propsTs, 'registry.ts': registryTs, 'work-registry.ts': workRegistryTs, 'goldens.ts': goldensTs, 'look.ts': lookTs };
const source = { inputs: Object.fromEntries(Object.entries(INPUTS).map(([k, p]) => [k, { path: p.replace(resolve(pkg, '..') + '/', ''), sha256: sha(inputs[k]) }])), outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, sha(v)])) };
outputs['SOURCE.json'] = JSON.stringify(source, null, 2) + '\n';

const problems = [];
for (const id of [...DRAWN, ...ENTRIES]) {
  const dir = join(pkg, 'src/components', FOLDERS[id]);
  for (const name of drawn(id)) if (!existsSync(join(dir, name + '.tsx'))) problems.push(`${id}/${name}: write src/components/${FOLDERS[id]}/${name}.tsx`);
  for (const f of readdirSync(dir)) if (f.endsWith('.tsx') && !drawn(id).includes(f.slice(0, -4))) problems.push(`src/components/${FOLDERS[id]}/${f} is not a component this package draws: add it to the catalog or remove it`);
}
if (check) {
  for (const [f, text] of Object.entries(outputs)) {
    const p = join(OUT, f);
    if (!existsSync(p)) problems.push(`${f} is not generated: run npm run generate`);
    else if (readFileSync(p, 'utf8') !== text) problems.push(`${f} differs from its inputs: run npm run generate (a hand edit is lost there)`);
  }
} else {
  mkdirSync(OUT, { recursive: true });
  for (const [f, text] of Object.entries(outputs)) writeFileSync(join(OUT, f), text);
  console.log(`generated ${Object.keys(outputs).length} files in src/generated from ${Object.keys(catalogs).length} catalogs (${Object.values(catalogs).map(c => Object.keys(c.components).length).reduce((a, b) => a + b)} components)`);
}
if (problems.length) { console.error(problems.map(p => '  ' + p).join('\n')); process.exit(1); }
if (check) console.log('generate: the generated files match their inputs; every drawn component has its implementation');
