/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The blocks of an answer: a fenced block of Markdown whose language a page enables draws with a reviewed component of
// the agentspaces-blocks catalog instead of as code. A renderer registers the fence languages it draws and the most
// bytes it takes; a block past them, one that does not read, or one whose drawing fails draws as code with the reason,
// so an answer always shows its text. The libraries a renderer needs load the first time a block asks for them.
import { Component, createContext, createElement, useContext, type ComponentType, type ReactNode } from 'react';
import { useReach } from './reach';

/** What a block renderer draws: the block's text and its fence language. */
export interface BlockProps { code: string; lang: string }

/** A registered renderer: the component, and the most bytes of source it draws. */
export interface BlockRenderer { Component: ComponentType<BlockProps>; maxBytes: number; pack: string }

const renderers = new Map<string, BlockRenderer>();

/** Registers a renderer for fence languages; a later registration of a language replaces the earlier. */
export function registerBlockRenderer(langs: readonly string[], renderer: BlockRenderer): void {
  for (const l of langs) renderers.set(l.toLowerCase(), renderer);
}

/** The renderer of a fence language, if any is registered. */
export function blockRenderer(lang: string): BlockRenderer | undefined {
  return renderers.get(lang.toLowerCase());
}

/** A file an image of an answer may name (file:<id>), and how the page reaches its bytes. */
export interface BlockFile { id?: unknown; name?: unknown; mediaType?: unknown; root?: unknown }

/**
 * The chat line a Markdown text belongs to: its id, who wrote it (agent or person) and the surface its chat is on, for a
 * host's renderer that asks its host about that line.
 */
export interface BlockLine { id: string; kind: string; surface: string }

/**
 * What the blocks of a Markdown text may draw: the fence languages enabled, the files images may name, and the line
 * the text is (a chat gives each answer its own; a block renderer reads it with useBlocks).
 */
export interface Blocks { enabled: ReadonlySet<string>; files?: readonly BlockFile[]; fileUrl?: (file: BlockFile) => string; line?: BlockLine }

/** The blocks a Markdown text inside it draws; none outside a page that enables them. */
export const BlocksContext = createContext<Blocks>({ enabled: new Set() });
export const useBlocks = () => useContext(BlocksContext);

/** A fence's language: the first word of its info string, lower case. */
export function fenceLang(info: string): string {
  return String(info ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
}

/** Kibibytes as a person reads them. */
const kib = (n: number) => `${Math.max(1, Math.round(n / 1024))} KiB`;

/** A block that draws as code with a line saying why it is not drawn. */
export function AsCode({ code, why }: { code: string; why?: string }) {
  const box = useReach<HTMLPreElement>('Code');
  return createElement('div', { className: 'as-block as-block-code' },
    why ? createElement('p', { className: 'bma-muted bma-small as-block-why', role: 'note' }, why) : null,
    createElement('pre', { ref: box }, createElement('code', null, code)));
}

class Boundary extends Component<{ code: string; children?: ReactNode }, { failed?: string }> {
  state: { failed?: string } = {};
  static getDerivedStateFromError(e: unknown) { return { failed: String((e as Error)?.message ?? e) }; }
  render() { return this.state.failed ? createElement(AsCode, { code: this.props.code, why: 'This block could not be drawn: ' + this.state.failed }) : this.props.children; }
}

/**
 * One fenced block: drawn by its renderer when the page enables its language and a renderer is registered, within the
 * renderer's size; as code otherwise. A drawing that throws draws as code with the error.
 */
export function BlockFence({ code, lang, fallback, use }: { code: string; lang: string; fallback: ReactNode; use?: string }) {
  const { enabled } = useBlocks();
  const key = use ?? lang;
  const r = enabled.has(key) ? blockRenderer(key) : undefined;
  if (!r) return createElement('div', null, fallback);
  const bytes = new TextEncoder().encode(code).length;
  if (bytes > r.maxBytes) return createElement(AsCode, { code, why: `This block is too large to draw (${kib(bytes)}; at most ${kib(r.maxBytes)}).` });
  return createElement(Boundary, { code }, createElement(r.Component, { code, lang }));
}

/** Errors a renderer reports while it reads a source; drawn as code with the message. */
export class BlockError extends Error {}
