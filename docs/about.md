# About the renderer

Written for: developers who draw A2UI surfaces with this package, and hosts that add their own catalogs.

AgentSpaces is a P2P framework to quickly discover and join P2P networks, where agents, software services, and people share assets, queries, results, and coordinate. The framework helps you build fleets of agents, tie in other software, and coordinate across them with a replicated tuple space, quorum building, and more. Agents post work, claim tasks, publish results, vote on decisions, and recover from each other's failures. There is no broker, no registry, no scheduler, and no server to keep alive. Coordination is peer-to-peer, secured end to end, and replicated across the fleet. AgentSpaces-A2UI-React is the open React renderer for Agent-to-User Interface (A2UI) 1.0 user interfaces and the AgentSpaces catalogs.

This page covers what the renderer draws, which catalogs it reads, and how a host adds its own.

## What it draws

The catalogs come from [agentspaces-a2ui](https://github.com/badmonkeyai/agentspaces-a2ui), the Java library whose records and `Surfaces` pen an agent writes with. `tools/generate.mjs` reads its `agentspaces-viz` and `agentspaces-widgets` catalogs, its look-and-feel schema, and its golden surfaces, and the build fails when this package's generated files no longer match them.

- The A2UI basic catalog, through `@a2ui/react` and `@a2ui/web_core`.
- Every component of `agentspaces-viz`: Chart, DataTable, Map, Graph, Timeline, Report, Notification, Form, Stat, Window, Conversation, Notice, Toolbar, KeyValue, Prose, TitleBar, Menu and Split.
- `Chat`, `FileTree` and `FilePreview` of `agentspaces-widgets`, with the old names `Conversation`, `ChatInput` and `FileShare` drawn as their aliases through 0.6.x.
- The components a host still draws are listed in `HOSTED`: `ApprovalCard` and `TimelineStrip`, which read a platform's own approvals and events.

A host adds its own catalog with `registerComponents(catalogId, implementations)`, and lets an old catalog id draw another catalog's components with `registerAlias(catalogId, [otherIds])`.

## The frame of a page

- `TitleBar` draws the app's name and status from `WorkingOn` rows in the A2A task words. The first `TitleBar` on a page claims the page's bar through `FrameContext`, so a page that provides `useFrameProvider(tools)` draws one bar.
- `Menu` follows the WAI-ARIA Menu Button and Menu patterns. `MenuView` is the popup alone, for a component with a menu of its own.
- `Split` wraps `<agentspaces-split>`, the WAI-ARIA Window Splitter. The arrows move a separator by 5 percent (1 with Shift), Home and End go to the limits, and Enter collapses a pane to its rail.
- `Pages` draws a Publish's `navigation` as tabs or a rail, with the current page in the URL fragment, or its `layout` as whole surfaces in the panes of a split. A conversation layout's `banner` draws as one line of plain text at the very top of the page and again at its foot; a screen reader reads it once, at the top, as a note.
- `CommandPalette` offers the title bars' actions and the menus' items on Ctrl or Cmd and K.

## The package's parts

- `Surfaces`: the renderer of a list of envelopes over the A2UI basic catalog, `agentspaces-viz`, `agentspaces-widgets`, `agentspaces-work`, `agentspaces-blocks` and `agentspaces-geo`. Actions go to `onAction`. An action that calls one of the agent's functions (A2UI 1.0's `callAgentFunction`) goes to `onFunctionCall`, its answer arrives among the envelopes, and a call with no answer in time is reported. `registerComponents` and `registerAlias` let a host add its own catalogs. `appendEnvelope(log, envelope)` keeps the log a page feeds it: a data write replaces the earlier writes it covers, so a page open for hours keeps what it draws.
- The frame, the layouts and the shell: `TitleBar`, `Menu` and `Split` (the WAI-ARIA Menu Button, Menu and Window Splitter patterns) and `CommandPalette` on Ctrl or Cmd and K. `Pages` draws a Publish's `navigation` and `layout`: `split` (whole surfaces in panes), `conversation` (a chat beside its areas), `workspace` (a menu, a chat and a details region), `geo` (a map with docked windows) and `portal` (a centred, branded page for visitors with a hero, pages, a footer and a bottom bar on a phone); these load on first use (`loadLayouts`, `loadPortal`). `Shell` composes a page from a `nav` (`tabs`, `rail`, `topbar` or `bottom-bar`, with the look's brand when it asks), a page's own layout (`GridLayout` or `MasterDetailLayout`), overlays, and URL state (`useUrlState`), so a link opens the same page, filter and selection.
- The work catalog, `agentspaces-work`: `Stepper` for guided intake, `Board` (cards in lanes, moved from a menu, the keyboard or a drag), `Calendar` (month, week, day, agenda, and by resource), `RichEditor`, which stores sanitized CommonMark with tables, never HTML, and `FlowCanvas`, typed nodes joined by edges between matching ports, stored as plain `{nodes, edges}`. Every move has a keyboard way. The client functions a component's action may call with no agent in the loop (`CLIENT_FUNCTIONS`: `setValue`, `toggleFilter`, `clearFilters`, `openPage`, `openOverlay`, `closeOverlay`, `copy`, `export` and `sequence`); nothing in a design runs as script.
- The application and geospatial components: `Chat` (progress, safe Markdown answers, attachment and citation chips, retry, stop, feedback), `FileTree` (the WAI-ARIA Tree View keyboard, badges, upload, a context menu), `FilePreview` (text, Markdown, CSV, PNG, JPEG, and PDF in a sandboxed frame), and `agentspaces-geo`'s `GeoMap`, `FeatureCard`, `FeatureSearch`, `Watchbox` and `LayerMenu`, loaded on first use (`loadGeo`); a basemap is a name, and a host adds names with `registerBasemap`.
- `<agentspaces-split>` and `<agentspaces-tree>` in `./elements`, the look and feel as CSS variables with the built-in looks (`BUILT_IN_LOOKS`: the default, Light, Metal and Clean, each passing the palette checks and `textContrast`; `validateLook` answers the six palette checks per mode with `ok` over them, and `text`, the text contrast per mode, as advice that never changes `ok`), a look's brand (a title, a mark drawn only as an image from its own origin or https, header colours at 4.5:1) and breakpoints (density, type scale and radius below and from 768 px), and `Gallery`, every golden surface with its code.

## Follow-ups, thumbs and a lit path

- **Follow-ups.** A `Chat` whose `suggestions` is a binding draws the rows the agent writes there (`{text, label, line}` or a string). A chip with a `line` draws only while that line is the newest line of the thread, so it hides when the person sends a line and the next answer brings its own; a row with no `line` always draws. At most 8 chips draw, and a tap sends the row's whole `text`, whatever the chip shows.
- **Thumbs.** The `feedback` control is a thumbs up "Helpful" and a thumbs down "Not helpful", each with `aria-pressed`. The chat keeps the choice per line while the page is open, and sends `chat.feedback` again only when the person changes it.
- **A lit path.** Rows with `lit: true` light a path: in `Graph` exactly the lit edges (and those a person hovers or focuses), in `GraphView` the lit nodes as selected and the lit edges in the accent. A lit row's accessible text adds ", on the path".
- **A row button's words.** A `DataTable` row button reads `rowActionLabel` and is named with the row's first column.
- **Text into an action.** A basic `TextField` bound to a path and a `Button` whose action context reads the same path send what the person typed with the press, so a page needs no form for a one-field box.

## Data a host keeps writing

A host such as an application feed writes a view's rows at a path and may write how they stand beside them. The renderer reads both.

- **Server paging.** A `DataTable` with `pageInfo` (the path of the page the host writes, `{after, more, total, afterPath}`) and an `afterPath` under `/_page/` shows one page of many. Next writes the page's `after` cursor to `afterPath`, so the host draws the next page. Back writes the cursor of the page before, since the table keeps the cursors it used. A change of the page filters starts again at the first page.
- **The source's state.** `DataTable`, `Visualize`, `Stat`, `Board` and `Calendar` read `<rows>Status` beside their rows. When the source is offline, has not answered lately, could not answer, or the rows were cut, each says so in one polite line, with how old the rows are. A healthy status, or none, says nothing.
- **A calendar's range.** A `Calendar` with `rangePath` writes the range it shows there, `{start, end}`, as RFC 3339 instants: the first visible day's start and the last one's end, in the viewer's zone. A binding that reads it reads the visible month, not the oldest rows.
- **A stepper's schema.** A `Stepper` with `schemaRef` takes its fields' labels, help, options, rules and kinds from the data card's schema at `/_schemas/<iri>`, as a `Form` does. A markdown field draws with the rich editor.
- **A form over a live record.** A `Form` whose `values` name a record the host writes keeps the person's edits in a draft at `/form/<id>`. A live update of the record never overwrites what they typed. The submit sends the record's `_key` and the `_rev` it had when the editing began, so a change by someone else meanwhile is refused as a stale revision. The draft clears when the save lands.

## A person's hands on the work components

- **A canvas of typed nodes (`FlowCanvas`, release 2).** A palette of node types (each with its ports, shape, size and inspector fields) adds a node at the middle of the view, snapped to the grid. Each node is a button: the arrow keys nudge it a grid step (Shift, four), N and Shift+N step between the nodes, Delete takes it out with its edges. An edge joins an output port to an input port of the same type, or of type any: a pointer presses an output and lets go on an input, and the inspector's **Connect** lists only the inputs that take the output. The inspector edits the selected node's label, position, size and its type's fields, or the selected edge's label, and lists and removes connections. Zoom and pan come from the tools, Ctrl or Cmd and the wheel, a drag on the empty canvas, and the arrow keys, + and -, and 0 (fit) on the focused canvas. It writes `{nodes, edges}` at its `value` (the catalog's `FlowGraph`: ids, numbers, strings and a node's plain `data`, never markup) and runs `changeAction` with them. The canvas is plain React over SVG with no diagram library, in a chunk loaded the first time one draws.
- **A calendar by resource (release 2).** With `resourceField`, the calendar offers a resource view: a row per resource (the declared `resources` in order, then the rows' own values, then **Unassigned**) and a column per day of the week. The arrow keys move between resources and days, Home and End to the week's ends (with Ctrl, the first and last resource), Page Up and Page Down a week. Enter on a cell runs `slotAction` with `{start, end, resource}`; a drop on a cell, or the **Move** control's date and resource, runs `moveAction` with `resource` as well.
- **Tables in notes (release 2).** The rich editor's **Table** inserts a GitHub Flavored Markdown pipe table on lines of its own; with the caret in a table, **Add row**, **Add column**, **Remove row** and **Remove column** edit it and write it back aligned, its alignment kept. Outside a table those tools are marked unavailable and say so when pressed. The table stays CommonMark text, sanitized like the rest; the preview draws it as a table, and the word count reads its cells, not its pipes.
- **A board's card.** A press selects a card and opens nothing, so a person on a touch screen picks a card and moves it with **Move to lane…** without leaving the page. `cardAction` runs from the **Open** button (for the selected card), a double click, or Enter.
- **Cross-filters from a board and a calendar.** With `laneAction`, a lane's head is a button that runs it with `{field, value, label}`; with `categoryAction`, each category of a calendar's legend is a button that runs it with `{field, value}`. `toggleFilter` there (its `field` written, its `value` bound with `{"@path": "value"}`) makes the other views of the page follow, and the lane or the category shows as pressed while its filter holds it.
- **Drags.** A dragged card or event carries its id as `text/plain` (Firefox starts no drag without data), and a drop reads it when the drag began elsewhere.
- **A calendar's week and day.** They are a grid of hour slots under an all-day row, loaded on first use: the arrow keys move a slot or a day, Home and End to the first and last day (with Ctrl, the first and last slot), Page Up and Page Down a week or a day, and Enter or a double click runs `slotAction` with the slot's `{start, end}`. A month day's "+N more" is a button that opens that day.
- **Exports.** A view's Export menu names its component, so PNG draws that view's chart, its computed styles inlined so the look's CSS variables resolve in the image. A CSV from the rows on the page leaves out the rows the view's `filterBy` filters do not admit.
- **Required ticks.** A required checkbox or switch is empty while it is unticked, after a tick and an untick too.
- **Notes.** The rich editor keeps autolinks (`<https://example.com>`, `<ada@example.com>`) and text that only looks like a tag (`a<b and c>d`, `<name>`), and takes out the tags of real and custom elements. `sanitizeCommonMark` is exported. The editor is built once, in the work entry; a form's markdown field draws it once the work entry is loaded (`registerRichEditorBody`), else a plain text area.
- **Faults in basic nodes.** A basic-catalog node (Text, Button, Column), which web_core's elements draw, that throws while it draws shows the same notice as a component's in its place, and `onProblem` names it.
- **Overlays and notices stay inside the page.** The confirm of a toolbar action sits over its surface, never fixed to the window, so a studio's preview or an app's frame keeps it. On a narrow shell, buttons, filter chips and a row's open link are at least 44 by 44 px.

## Actions and agent functions

- **Actions.** `Surfaces` hands every action a person takes to `onAction`, in A2UI 1.0's shape. The host posts it back to the agent that draws the surface.
- **Agent functions.** An action may call one of the drawing agent's functions: 1.0's `{"functionCall": {"@call": name, "args": {...}}}`, with a name the catalogs do not run and no `catalogId`.
  - On a press, the renderer resolves the arguments against the data model. It hands 1.0's `callAgentFunction` (`{version, callAgentFunction: {surfaceId, functionCallId, callFunction}}`) to `onFunctionCall`, and the host sends it.
  - The agent's `agentFunctionResponse` arrives among the envelopes. web_core matches it to the call by its `functionCallId`. An answer to no call of this page settles nothing.
  - `onFunctionResult` hears what came of each call: `{surfaceId, functionCallId, function, value}`, or `error` with a `code` and a `message`.
  - A call with no answer within `functionTimeoutMs` (`AGENT_FUNCTION_TIMEOUT_MS`, 30 s) ends with the code `TIMEOUT`, and `onProblem` reports it.
  - A call the host does not send ends at once with `SEND_FAILED`: the host returns `false` or rejects, or the page has no `onFunctionCall`.
  - A component calls a function itself with `ctx.call(fn, args)`, which resolves with the answer. A host may take only a function some component action of the surface names as a `functionCall`, so the agent says which of its functions a page may call. A call to any other is refused before it reaches the agent, and the component sees `SEND_FAILED`. So a surface whose custom component calls `tideAt` also draws an action that names `tideAt`, such as a button.
  - The renderer keeps its processor through React's StrictMode, which runs each effect's cleanup and setup twice in a development build. Calls still waiting when `Surfaces` unmounts end with `CANCELLED`.
- **Why a call becomes an event inside the renderer.** web_core runs a `functionCall` itself and knows only the catalogs' functions. So `withAgentCalls` rewrites such an action, as its envelope arrives, into an event whose name only this renderer makes. web_core then resolves the event's context on the press as it does for any action.

## Hiding a map's layer chips

A `GeoMap` with a `legendToggle` option draws a button that shows or hides the legend's layer chips, each layer's swatch, name and count, so a map of many layers keeps its foot clear.

- **The option.** `legendToggle: {label, hidden}`, both optional. `label` is the button's words, 1 to 24 characters, default "Layers". `hidden: true` starts the chips hidden.
- **Where it draws.** In a GeoLayout, as the last item of the bar's menu, its label under the chart icon. Elsewhere, as the legend's first item.
- **What a person gets.** A toggle button, pressed while the chips show, that names the chips it controls. The choice is kept per page in the browser, and wins over `hidden` on the next visit. While the chips are hidden, the button says how many layers are turned off.
- **What stays.** The Picked group, Home, Table and the legend's notes. A chip still hides or shows its own layer, and the layer menu still agrees with it.

## Drawing an area on a map

A `GeoMap` with a `draw` option shows a draw control over the map. The renderer adds only the drawing; what an area means is the agent's.

- **The option.** `draw: {action, shapes, label, maxVertices}`. Only `action` is required. `shapes` defaults to circle and polygon, `label` (the button's words) to "Draw an area", and `maxVertices` (3 to 200) to 100.
- **A circle.** Press at the centre and drag, or click a second point. The radius shows in m or km while drawing.
- **A polygon.** Click each corner. A double-click, Enter, Finish, or a click on the first corner closes it. Backspace removes the last corner.
- **From the keyboard.** With the map focused, D opens the shapes on "Circle at the map's centre", which asks for the radius in a field.
- **The name.** A drawn shape asks for a name: required, 1 to 80 characters after trimming, plain text. Save sends it; Escape or Cancel at any point sends nothing.
- **What the action carries.** `{shape, name, geometry, center?, radiusMeters?}`.
  - `geometry` is a GeoJSON `Polygon` with one closed, counter-clockwise ring, every coordinate rounded to 6 decimals.
  - A circle travels as a 64-vertex ring plus its `center` and `radiusMeters`.
- **While drawing,** the map does not pan, and the shape shows as an overlay. After Save the overlay clears; the feature the agent publishes is what stays.
- **Text, never markup.** A name with `<b>` in it is shown as the characters `<b>`.
- **Where the map cannot draw** (no WebGL), there is no control.
- **The agent still checks.** Everything a browser sends is untrusted, so the agent validates every field of the action (types, sizes, ranges) before it keeps an area.

The pure parts (`drawSpec`, `drawStep`, `drawContext`, `circleRing`, `polygonRing`) are exported, so a host's or an agent's tests can build the same context without a map.

## What a bound path holds

Visualize, GraphView and the geo components read their rows or features from a path of the data model, and draw one of four states from what the path holds:

- **A list or a table:** the data, or the empty state when it holds none.
- **Nothing at all:** loading, said in words ("Loading the features…") and marked `aria-busy`. The renderer cannot tell data that has not arrived from data that never will.
- **Any other value:** an error that names the path ("Unavailable: the features at /ships do not read as a list.").

So a host writes a list for every bound path, an empty one when there is nothing yet, as soon as it knows. A path the host never writes, such as a misspelt one, stays loading for as long as the page is open.

## View state

Split sizes, collapsed panes, the open menu and the current page stay in the browser. Split sizes are kept in `localStorage` under `agentspaces-split:<surface>/<persist>`. Nothing of the view reaches the fabric.

## The checks

- `tools/generate.mjs --check`: the generated files match the catalogs, and every drawn component has its implementation.
- `tools/import-check.mjs`: no file imports a platform module.
- `npm test`: the conformance of every golden surface, the keyboard tests of the split, the menu, the title bar, the palette and the pages, agent function calls and their answers, and the quick start.
- `npm run axe`: axe-core over the gallery and the layouts page in every built-in look and mode, as drawn and with every menu open, and at 1440 px with the hidden states opened too: a board's move menu, the forms and steppers in their error states, the calendars' week, day and agenda views, the case list's and the chart's Export menus, and an overlay drawer and modal. A state that did not open fails the run, and no finding of any impact is allowed.
- `npm run perf`: the frame-rate probe in Chrome: a GeoMap of 10,000 points and 500 polygons, and a GraphView of 2,000 nodes and 5,000 edges, each panned for several seconds in a 2560 × 1440 window. It needs 30 frames shown per second, and a graph layout under 2 s.

## The build

`dist/index.js` leaves React, web_core, markdown-it, zod, MapLibre and deck.gl to the page, and loads the map adapter as a chunk of its own, and GraphView's WebGL drawing (past 500 nodes) as another. `dist/elements.js` holds the custom elements alone. `dist/gallery.html` is the gallery page.

A page that bundles this package without MapLibre and deck.gl marks them external and keeps code splitting on (`--splitting --external:maplibre-gl --external:@deck.gl/*` in esbuild), so only the map's chunk and the graph's name them. Without splitting, a bundler hoists the map's imports into the page's own bundle, and the page fails to load.
