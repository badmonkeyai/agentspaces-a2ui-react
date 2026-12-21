# @agentspaces/a2ui-react documents

Written for: anyone who read the README and wants the rest of the story.

The README is short by design: what this is, the quick start, and how to add it to a build. Everything else lives here, one topic per document.

| Document | Written for | What it holds |
|---|---|---|
| [About the renderer](about.md) | developers who draw A2UI surfaces with this package, and hosts that add their own catalogs | What it draws, what a host draws through 0.6.x, the frame of a page, view state, the checks, and the build. |
| [Writing a catalog pack](packs.md) | developers who wrap a component library as an A2UI catalog, and hosts that draw other people's components | The pack contract: the checked catalog, the property checks, the boundary and shadow root per component, the `--as-*` tokens, the narrow context, and registering a pack loaded on first use. |
| [Building](building.md) | contributors who build this repository | The clone beside agentspaces-a2ui, the build steps, what the tests pin, and what to do when the catalogs change. |
| [Releasing](releasing.md) | maintainers who publish @agentspaces/a2ui-react to npm | The order after agentspaces-a2ui, the dry run, and the release. |
