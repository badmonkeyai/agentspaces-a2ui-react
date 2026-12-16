# @agentspaces/a2ui-react

**The open React renderer of the AgentSpaces A2UI catalogs**, from Bad Monkey AI. It draws [A2UI](https://a2ui.org) 1.0 surfaces over the basic catalog, the two open catalogs of [agentspaces-a2ui](https://github.com/badmonkeyai/agentspaces-a2ui), `agentspaces-viz` and `agentspaces-widgets`, and the geospatial catalog of [agentspaces-a2ui-geo](https://github.com/badmonkeyai/agentspaces-a2ui-geo), `agentspaces-geo`: charts, tables, maps, a chat, a file tree, and the frame of a page (a title bar, menus, and panel splits). It also ships the split and the tree as custom elements for a page without React. It is for web developers who draw the surfaces their agents write.

## Quick start: draw a title bar over a split

A page hands `Surfaces` the envelopes an agent wrote, in order, and receives each action a person takes. The page here draws a refund desk: a title bar with a Refresh button over two panes. The test `test/quickstart.test.mjs` draws the same envelopes and presses the button.

**1. Add the package** beside React and its peers, in an empty folder:

```bash
npm init -y
npm install @agentspaces/a2ui-react@0.7.0 react react-dom @a2ui/react@0.16.1 @a2ui/web_core@0.16.1 markdown-it@14 zod@3 esbuild
```

**2. Write the page** as `page.js`:

```js
import { createElement as h, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { Surfaces, CommandPalette } from '@agentspaces/a2ui-react';
import '@agentspaces/a2ui-react/style.css';

const envelopes = [
  { version: '1.0', createSurface: { surfaceId: 'desk', catalogId: 'agentspaces-viz' } },
  { version: '1.0', updateComponents: { surfaceId: 'desk', components: [
    { id: 'root', component: 'Column', children: ['bar', 'main'] },
    { id: 'bar', component: 'TitleBar', title: 'Refund desk', status: { from: '/working' },
      actions: [{ id: 'refresh', label: 'Refresh', action: { name: 'refresh' } }] },
    { id: 'main', component: 'Split', persist: 'desk', panes: [
      { id: 'left', child: 'open', size: 0.4, label: 'Open' }, { id: 'right', child: 'note', size: 0.6, collapsible: true, label: 'Note' }] },
    { id: 'open', component: 'Stat', label: 'Open refunds', value: '/open' },
    { id: 'note', component: 'Prose', text: '/note' },
  ] } },
  { version: '1.0', updateDataModel: { surfaceId: 'desk', path: '/', value: { open: 3, note: 'Three refunds **wait** for you.', working: [] } } },
];
const onAction = a => console.log('action', a.name, 'from', a.sourceComponentId);
createRoot(document.getElementById('app')).render(h(Fragment, null,
  h(Surfaces, { envelopes, onAction }),
  h(CommandPalette)));
```

**3. Write `index.html`** beside it:

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Refund desk</title><link rel="stylesheet" href="out/page.css"></head>
<body><div id="app"></div><script type="module" src="out/page.js"></script></body>
</html>
```

**4. Bundle and serve it.** The map's libraries are optional peers, so the bundle leaves them out:

```bash
npx esbuild page.js --bundle --format=esm --splitting --outdir=out --external:maplibre-gl '--external:@deck.gl/*' --servedir=. --serve=127.0.0.1:8000
```

**5. See it** at `http://127.0.0.1:8000`. The page shows "Refund desk" with the status "Ready", and "Open refunds 3" beside the note. A press on Refresh, or Ctrl+K then Enter on "Refresh", prints `action refresh from bar` in the browser console. A person drags the separator, or moves it with the arrow keys, and the browser keeps the sizes under `desk`.

## What it is

- `Surfaces`: the renderer of a list of envelopes over the A2UI basic catalog, `agentspaces-viz`, `agentspaces-widgets` and `agentspaces-geo`. Actions go to `onAction`. An action that calls one of the agent's functions (A2UI 1.0's `callAgentFunction`) goes to `onFunctionCall`, its answer arrives among the envelopes, and a call with no answer in time is reported. `registerComponents` and `registerAlias` let a host add its own catalogs. `appendEnvelope(log, envelope)` keeps the log a page feeds it: a data write replaces the earlier writes it covers, so a page open for hours keeps what it draws.
- The frame of a page: `TitleBar`, `Menu` and `Split` (the WAI-ARIA Menu Button, Menu and Window Splitter patterns), `Pages` for a Publish's `navigation` and `layout`, and `CommandPalette` on Ctrl or Cmd and K.
- The application components: `Chat` (progress, safe Markdown answers, attachment and citation chips, retry, stop, feedback), `FileTree` (the WAI-ARIA Tree View keyboard, badges, upload, a context menu) and `FilePreview` (text, Markdown, CSV, PNG, JPEG, and PDF in a sandboxed frame).
- The geospatial components of `agentspaces-geo`: `GeoMap` (GeoFeature layers coloured by kind and severity, clusters, a selection, a view kept per app, a time slider, N and Shift+N to step through the features from the keyboard, and a draw control that sends a named circle or polygon as an action), `FeatureCard`, `FeatureSearch`, `Watchbox` and `LayerMenu`. They load on first use (`loadGeo`). A basemap is a name, and a host adds names with `registerBasemap`.
- `<agentspaces-split>` and `<agentspaces-tree>` in `./elements`, the look and feel as CSS variables with the built-in looks (`BUILT_IN_LOOKS`: the default, Light, Metal and Clean, each passing the palette checks and `textContrast`), and `Gallery`, every golden surface with its code.

## Add it to your build

```bash
npm install @agentspaces/a2ui-react@0.7.0
```

The peers are React 18 or 19, `@a2ui/react` and `@a2ui/web_core` 0.16.1, `markdown-it` 14, and `zod` 3. A page with a `Map` or a `GeoMap` adds `maplibre-gl` 6 and the four `@deck.gl` 9 packages. A `GraphView` past 500 nodes draws with `@deck.gl/core` and `@deck.gl/layers`, and draws SVG where they are missing. A page without them marks them external, as the quick start does. A Chat whose `blocks` draws diagrams adds `mermaid` 12, and one that highlights code adds `highlight.js` 11; both, with `dompurify` 3, load the first time a block needs them, and a block draws as code where they are missing. No bundle this package builds carries Mermaid's ELK layout (`elkjs`, EPL-2.0 or GPL-3.0); a host that bundles Mermaid can stub it as `tools/no-elk.mjs` does. [About the renderer](docs/about.md) lists what it draws and what it leaves to a host, and [Building](docs/building.md) builds from a clone.

## Where to read next

1. **[The A2UI guide](https://www.badmonkey.ai/agentspaces/a2ui-guide.html)**: how an agent draws a page for people through its group, and where this renderer fits.
2. **[agentspaces-a2ui](https://github.com/badmonkeyai/agentspaces-a2ui)**: the Java records and pen, the two open catalogs this package draws, and the golden surfaces and vectors its tests check.
3. **[The A2UI specification](https://a2ui.org)**: the envelopes and the basic catalog.
4. **[The documents](docs/README.md)**: everything this README leaves out, one topic per document.

## License

Apache License 2.0, Copyright 2026 Bad Monkey, Inc. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Contributions are welcome under the Developer Certificate of Origin; see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report a vulnerability privately, as [SECURITY.md](SECURITY.md) describes. [Releasing](docs/releasing.md) has the release steps, and [CHANGELOG.md](CHANGELOG.md) what each release changed.
