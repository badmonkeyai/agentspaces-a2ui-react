# Writing a catalog pack

Written for: developers who wrap a component library as an A2UI catalog, and hosts that draw other people's components.

A catalog pack is a catalog of components that someone other than the renderer's authors wrote, often over an external library. The renderer draws it beside the open catalogs, but does not trust it the way it trusts them. `@agentspaces/a2ui-react/thirdparty` is the contract a pack is defined by, and `@agentspaces/a2ui-react/pack-register` is how a host registers one.

## What a pack is

A pack has three parts:

- **Its catalog**, an A2UI catalog document. It has an id of lower-case letters, digits and hyphens. Each component has a UAX #31 name and a closed object schema (`type: object`, `additionalProperties: false`, every property typed, no `$ref`). A host's server reads the same document, so check it once.
- **Its components**, one `render` function for each declared component. Each may have a style sheet.
- **Its code**, loaded only when a surface first draws one of its components.

```ts
import { definePack, type PackProps } from '@agentspaces/a2ui-react/thirdparty';
import catalog from '../catalog.json';

function Badge({ props, tokens }: PackProps<{ label: string }>) {
  return <span className="b" style={{ borderColor: tokens.line }}>{props.label}</span>;
}

export const pack = definePack({
  catalog,
  components: { Badge: { render: Badge, css: ':host{display:inline-block} .b{color:var(--as-accent)}' } },
});
export default pack;
```

## What the contract enforces

- **When the pack is defined,** `definePack` checks the catalog (the id, the names, the closed schemas) and that each declared component has exactly one implementation. It throws a `PackError` that lists every problem.
- **Each time a component draws,** its properties are checked against its schema: the required ones, no undeclared one, and each value's type, enumeration and bounds. A property that fails is a fault.
- **Each component draws in its own error boundary.** A fault in the pack or in its library draws a short notice that names the pack, the component and its id. The component's siblings keep drawing.
- **Each component draws in its own shadow root.** A pack's style sheet cannot reach the page, and the page's styles cannot reach the pack. Style the component through `:host`. A style sheet is refused if it holds `@import`, `url()`, `@font-face`, `:root`, `html`, `body`, a `</style>`, `expression()` or a `javascript:` address.
- **The look reaches the pack only through the `--as-*` tokens** (the token bridge). These are custom properties that cross the shadow boundary:
  - colours: `--as-surface`, `--as-ink`, `--as-ink-muted`, `--as-accent`, `--as-accent-ink`, `--as-line`, `--as-panel`, `--as-field`, `--as-highlight`, and the status colours `--as-good`, `--as-warning`, `--as-serious`, `--as-critical`;
  - type: `--as-font`, `--as-mono`, `--as-font-s`, `--as-font-m`, `--as-font-l`;
  - space and shape: `--as-space-s`, `--as-space-m`, `--as-radius`.

  `tokens` gives each token as a `var()` value for inline styles and SVG paint, so `tokens.accent` is `'var(--as-accent)'`.
- **A component gets a narrow context** (`PackCtx`). It can read and write the data model (`get`, `set`), follow a value as it changes (`subscribe`, which returns the unsubscribe), and run an action that its catalog declares (`act`). It cannot call the agent, upload files, read files or draw other components.
- **A component draws again only when its own properties change.** A value that another component writes, or that the agent sends after the first draw, reaches it only through `subscribe`. Follow each data path you draw from, in an effect, and unsubscribe when it ends.

## Registering packs in a host

```ts
import { registerPack } from '@agentspaces/a2ui-react/pack-register';

registerPack('pack-badges', ['Badge'], () => import('./packs/badges'));
```

- **Until the code arrives,** each component says it is loading.
- **A pack whose code fails to load,** or that carries another catalog id or lacks a registered name, draws the component's fault notice.
- **The registration is a small entry of its own.** A host's start-up carries only the registration. The contract arrives with the first pack the page loads.

## What the contract does not do

The contract is the boundary that a pack runs inside. It does not decide whether a pack may run. A pack's code runs in the page's own origin, so a host should check every pack before it ships. The checks are:

- the licences of the pack and its dependencies;
- an SBOM;
- a lockfile with integrity hashes;
- the catalog's schema;
- no `eval`, no `Function` constructor, no remote import, no network call, no global style, and no reach into cookies, storage or another window.

The host should also turn a pack on only for the people and apps that asked for it. Content the host cannot check this way belongs in a sandboxed frame on another origin, not in a pack.
