/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// @agentspaces/a2ui-react: the open React renderer of the agentspaces-viz and agentspaces-widgets catalogs, and the
// open custom elements it wraps (the split and the tree), with the chat's
// thread and the files' helpers a page shares with them.
export { SurfacesInLooks, type SurfaceLook, type SurfacesInLooksProps } from './renderer/looks';
export { skeletonOf, SKELETONS } from './renderer/implementation';
export { ErrorBoundary, faultText, type ErrorBoundaryProps } from './renderer/ErrorBoundary';
export { Surfaces, withAgentCalls, AGENT_FUNCTION_TIMEOUT_MS, type SurfacesProps, type SurfaceActionEvent, type Envelope, type AgentFunctionCall, type AgentFunctionResult } from './renderer/surfaces';
export { appendEnvelope, SUPERSEDED } from './renderer/envelopes';
export { catalogs, declares, runsInRenderer, registerComponents, registerAlias, registerFunctions, catalogFromDocument, BASIC_ID } from './renderer/catalogs';
export { createFunctionImplementation, type FunctionImplementation } from '@a2ui/web_core/v1_0';
export { define, useData, usePaths, useRows, useArrived, fmt, FaultContext, bindScope, uploaders, fileSources, agentFunctions, PAGE_PATH, pageGet, pageSet, pageSubscribe, resetPageState, type Ctx, type ComponentProps, type Implementation, type UploadOptions, type UploadAnswer, type FileRef, type FileSource, type ChatFile, CHAT_FILE } from './renderer/implementation';
export { LookAndFeelProvider, useLook } from './look/provider';
export { cssVariables, stylesheet, modeTokens, withAlpha, sheens, isDarkSurface, SHEEN, DEFAULT_LOOK } from './look/css';
export { BUILT_IN_LOOKS, builtInLook, hasDarkMode } from './look/themes';
export { validatePalette, validateLook, textContrast, contrast, type PaletteReport, type PaletteCheck, type LookReport, type LookColours, type TextColours } from './look/palette';
export { Markdown } from './viz/Markdown';
export { WindowPanel, placementOf, type WindowPanelProps, type Placement } from './viz/WindowPanel';
export { bearing, headingOf, polygonOf, inside, iconUrl, iconName, ICON_NAMES, KeyOrder, TrailBook, trailOf, hueOf, layersOf, boundsOf, rowsOf, positioned, severityOf, labelOf, legendName, LAYER_KINDS, type LayerSpec, type MapLayer, type Row, type LayerKind } from './viz/geo';
export { MenuView, grouped, matchesShortcut, type MenuItem, type MenuViewProps } from './components/viz/Menu';
export { statusOf } from './components/viz/TitleBar';
export { AgentSpacesSplit, defineSplit, type PaneSpec } from './elements/split';
export { AgentSpacesTree, defineTree, ROW_HEIGHT, FILE_DRAG, type TreeRow } from './elements/tree';
export { chatWhen, chatTime, chatOrder, chatThread, chatDigest, chatSecret, SECRET_KEY, sha256, stepsOf, progressWords, stopReason, REASON_REF, lineState, TASK_STATES, type ChatLine, type Progress, type Step, type TaskState } from './chat/thread';
export { attachToChat, onAttach, previewPath } from './chat/links';
export { sizeText, accepts, refusalOf, dropFiles, treeRows, badgesOf, parseCsv, pathOf, type FileRow, type DropState, type DropOptions, type TreeNode, type Seen } from './files/files';
export { ChatView, PAGE_WRITE, registerChatExtra, askChat, scopedThread, type ChatOptions, type ChatExtra } from './components/widgets/Chat';
export { conversations, conversationOf, newConversationId, registerConversationMark, type ConversationItem, type ConversationMark, type ConversationSeen } from './components/widgets/ConversationList';
export { chipsOf, suggestionsPath, MAX_CHIPS, CHIP_TEXT, CHIP_LABEL, type Chip } from './chat/followups';
export { featureOf, styleOf, kindMatches, kindOf, featureLayers, freshFeatures, labelsSpecOf, featuresState, lookOf, positionsOf, featureBounds, anchorOf, clusterPoints, pointsOf, fold, searchFeatures, cardFields, ageOf, valueText, geoState, byId, capped, viewKey, legendKey, legendToggleOf, LEGEND_TOGGLE_MAX, LEGEND_TOGGLE_LABEL, areaOf, inArea, watchRows, sortOf, hexesSpecOf, propertyLine, staleText, watchboxDone, isWatchboxDone, watchboxDoneText, fitPadding, timeSpan, sliderGrid, inWindow, TIME_WINDOWS, MAX_PICKED, stackStep, CYCLE_PX, pickSpecOf, cleanPicks, keysOf, pickHue, pickKeyOf, applyPicks, pickedWords, relatedSpecOf, relatedFeatures, RELATED_NEAR_M, RELATED_MAX, type RelatedSpec, type RelatedHit, type PickSpec, type PickView, type WatchArea, type WatchboxDone, type MapInsets, type Feature, type FeatureKindRow, type FeatureLayer, type FeatureLayerSpec, type HexesSpec, type FeaturesState, type Cluster, type PointItem, type SearchHit, type Style } from './viz/features';
export { usePicks, type Picks } from './viz/pick';
export { animates, MovingLayers, TRANSITION_MAX_POINTS, TRANSITION_MAX_DRAWN } from './viz/transitions';
export { nameOf as chatMapName, mapNames as chatMapNames, mapLinks as chatMapLinks, MAX_MAP_LINKS } from './chat/maplinks';
export { registerBasemap, basemapNames, basemapStyle, plainStyle, type BasemapStyle } from './viz/basemaps';
export { loadGeo } from './components/geo/load';
// the deprecated Chart, Map and Graph draw from a chunk of their own, loaded on first use or ahead by a page that names them
export { loadDeprecatedViews } from './viz/deprecated/load';
// GeoMap's draw control (GEO-F-21): the design's option read with its defaults, the drawing's state machine, the geodesic
// circle and the action's context; pure, so a host or an agent's tests reach them without a map
export { drawSpec, drawStep, drawContext, sketchOf, circleRing, polygonRing, distanceMeters, destination, radiusText, nameOf, round6, wrapLon, IDLE as DRAW_IDLE, DRAW_LABEL, DRAW_MIN_VERTICES, DRAW_MAX_VERTICES, DRAW_DEFAULT_VERTICES, CIRCLE_VERTICES, NAME_MAX as DRAW_NAME_MAX, RADIUS_MIN_M, RADIUS_MAX_M, type DrawSpec, type DrawShape, type DrawState, type DrawEvent, type DrawStep, type DrawContext, type LonLat } from './geo/draw';
export type { DrawSurface, DrawPointer } from './geo/DrawControl';
export { hexOf, hexCell, hexId, parseHex, tryParseHex, hexCenter, hexBoundary, hexRing, hexNeighbours, hexDistance, roundAxial, HEX_PREFIX, HEX_R9, HEX_R8, HEX_RADIUS, HEX_MAX_LAT, HEX_MAX_SIZE, type HexCell } from './geo/hexgrid';
export { sequentialRamp, lookRamp, rampDomain, rampStep, rampColor, rampBounds, RAMP_STEPS, type RampDomain } from './viz/ramp';
export { rowFilterOf, rowTest, filterRows, type RowFilter } from './viz/filter';
export { heatOf, heatSpecOf, selects as heatSelects, cellKey as heatCellKey, MAX_FACETS, type Heat, type HeatSpec, type HeatCell, type HeatFacet } from './viz/heatmap';
// the heatmap, the file tree and the conversation, workspace and split layouts draw from chunks of their own too, loaded
// on first use or ahead by a page that names them
export { HeatmapView, loadHeatmap } from './viz/heatmap-load';
export { specOf, missingColumns, seriesOf, sortCategories, guessSpec, MAX_SERIES, OTHER, type VisualSpec, type VSeries, type VPoint, type Mark, type Aggregate } from './viz/visualize';
export { axisTicks, textWidth, AXIS_LABEL_MAX, type AxisTick } from './viz/scale';
export { graphOf, graphOfFeatures, layout as graphLayout, kindHues, graphDrawing, graphViewState, nearestNode, nodeOn, edgeOn, GRAPH_WEBGL_PAST, type Graph, type GNode, type GEdge, type GraphLayout, type Positions, type GraphCamera } from './viz/graph';
export { VisualizeView } from './components/viz/Visualize';
export { FileTreeView, loadFileTree, type TreeOptions } from './components/widgets/FileTree';
export { previewKind } from './components/widgets/FilePreview';
export { FrameContext, useFrame, useFrameProvider, useBarClaim, type Frame } from './frame/frame';
export { commands, onCommands, useCommands, type Command } from './frame/commands';
export { CommandPalette, opensPalette, filterCommands } from './frame/CommandPalette';
export { Pages, loadLayouts, currentPage, bannerOf, BANNER_MAX, workspaceWidth, WORKSPACE_WIDTHS, WORKSPACE_NARROW, type PagesProps, type Navigation, type NavPage, type Layout, type LayoutPane, type SplitLayout, type ConversationLayout, type WorkspaceLayout, type WorkspaceRegion, type Area } from './frame/Pages';
export { GeoPages, GeoWindow, GeoFrameContext, useGeoFrame, useWindowStates, useDetailsWindow, placeDocked, shareOut, dockInsets, dockedSize, fitStates, fitRect, tableNeed, contentHeight, MIN_W, MIN_H, NARROW_PX, TABLE_MIN_W, TABLE_MAX_W, TABLE_MAX_H_SHARE, FIT_MIN_H, DETAILS, type GeoLayout, type GeoWindowSpec, type GeoFrame, type GeoOverlay, type Dock, type PickCause, type DockedPlace, type DockLimits, type WindowState, type GeoWindowProps } from './frame/geo';
export { Shell, PageLayoutView, composedBy, isPageLayout, SHELL_NAV_KINDS, type ShellProps, type ShellSpec, type ShellNav, type ShellNavPage, type PageLayout } from './frame/Shell';
export { GridLayout, gridSpans, type GridLayoutSpec, type GridArea } from './frame/GridLayout';
export { MasterDetailLayout, selectionPathOf, masterSizeOf, MASTER_DETAIL_SPLIT_PX, type MasterDetailSpec } from './frame/MasterDetailLayout';
export { useUrlState, readFragment, writeFragment, encodeValue, decodeValue, restoreFromFragment, setFragmentParam, type UrlStateSpec } from './frame/UrlState';
export { useWidth, useNarrowerThan } from './frame/size';
export { PortalLayout, loadPortal, portalWidth, portalPages, portalSurfaces, isPortal, PORTAL_WIDTHS, type PortalLayoutSpec, type PortalPage, type PortalProps } from './frame/PortalLayout';
export { Brand, BrandBar } from './frame/Brand';
export { brandOf, safeMarkSrc, breakpointTokens, widthClass, BREAKPOINT_PX, BRAND_TITLE_MAX, type DrawnBrand } from './look/brand';
export { CLIENT_FUNCTIONS, CLIENT_FUNCTION_NAMES, CLIENT_FUNCTIONS_CATALOG, SEQUENCE_MAX, WRITABLE, setPageHost, exporters, toCsv, csvCell, download, chartPng, chartSvg, chartOf, type PageHost, type OverlaySpec, type Exporter, type ClientFunctionName } from './renderer/functions';
export { useFilters, useFilteredRows, filtersOn, admits, admitsValue, filtering, type Filters } from './viz/crossfilter';
export { sanitizeCommonMark } from './viz/commonmark';
export { FieldInput, registerRichEditorBody, FIELD_TYPES, instantOfLocal, localOfInstant, fieldOf, fieldsFromSchema, schemaPath, visible, checkField, checkAll, storedFile, type Field, type FieldType, type Option, type StoredFile, type RichEditorBodyType } from './viz/fields';
// what came of a component's action, as its host writes it at /form/<id>/_outcome; figures grouped by the locale
export { outcomeOf, outcomeLine, outcomePath, useOutcome, type Outcome, type OutcomeState } from './viz/outcome';
// how a view's source stands, as its host writes it beside the rows at <rows>Status (offline, stale and how old, failed)
export { SourceNote, statusWords, statusPathOf, ago, type SourceStatus } from './viz/status';
export { figure } from './viz/figures';
export { ExportControls } from './viz/ExportControls';
export { foldRows } from './components/viz/Stat';
export { Gallery, goldenTitle, type GalleryProps } from './frame/Gallery';
export { Icon, ICONS } from './frame/icons';
export { OPEN_CATALOGS, HOSTED, type OpenCatalogId } from './generated/catalogs';
// the golden surfaces are the gallery entry's (@agentspaces/a2ui-react/gallery), so a production page does not carry them
export type { GoldenSurface } from './generated/goldens';
export { LOOK_SCHEMA, type LookAndFeel, type ModeTokens, type LookBrand, type LookBreakpoint } from './generated/look';
export { OPEN_REQUIRED } from './generated/props';
export * from './generated/props';
// The blocks of an answer (the agentspaces-blocks catalog): the registry a host extends, and each pack's pure parts
export { registerBlockRenderer, blockRenderer, BlocksContext, BlockFence, AsCode, fenceLang, BlockError, type BlockProps, type BlockRenderer, type Blocks, type BlockFile, type BlockLine } from './blocks/registry';
export { CodePack, DiagramPack, GraphPack, ChartPack, TablePack, HostScreen } from './blocks';
export { highlighter } from './blocks/code';
export { MERMAID_SETTINGS, SVG_SANITIZE, sanitizeSvg, useMermaidDraw } from './blocks/mermaid';
export { parseGraph, columns as graphColumns, MAX_NODES as GRAPH_MAX_NODES } from './blocks/graph';
export { parseChart } from './blocks/chart';
export { parseTable } from './blocks/table';
