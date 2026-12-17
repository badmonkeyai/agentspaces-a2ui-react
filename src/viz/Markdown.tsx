/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Markdown as the basic catalog's Text and a Report's section draw it: markdown-it with HTML off and links kept plain
// (nothing an agent writes executes). The rendered tree is built from markdown-it's tokens into React
// elements, never through innerHTML. A chat's answer draws its code blocks with a
// button that copies the code; a link opens only for http, https or mailto, with rel="noopener noreferrer", so a
// javascript: or data: link draws as its words.
import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { createElement, Fragment, useMemo, useState, type ReactNode } from 'react';
import { BlockFence, blockRenderer, fenceLang, useBlocks } from '../blocks/registry';
import { useReach } from '../blocks/reach';

const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
// an image may name one of the page's files as file:<id> (the blocks' image); markdown-it refuses file: by default, and
// a link with it still draws as its words, since a link opens only for http, https or mailto
const validate = md.validateLink.bind(md);
md.validateLink = (url: string) => /^file:[A-Za-z0-9._~-]{1,160}$/.test(url.trim()) || validate(url);
const TAGS: Record<string, string> = {
  paragraph: 'p', heading: 'h', bullet_list: 'ul', ordered_list: 'ol', list_item: 'li', strong: 'strong', em: 'em', s: 's',
  blockquote: 'blockquote', link: 'a', table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td', hr: 'hr',
};

/**
 * Markdown text as React elements; with {@code copy}, each code block carries a button that copies its code. The text is
 * parsed once per change of it, not on every redraw of the page around it (a chat redraws on each row and tick), and
 * a text that grows keeps the elements of its earlier blocks, so they are not drawn again.
 */
export function Markdown({ markdown, copy = false }: { markdown: string; copy?: boolean }) {
  const nodes = useMemo(() => render(md.parse(String(markdown ?? ''), {}), copy), [markdown, copy]);
  return createElement(Fragment, null, ...nodes);
}

/** A code block with a Copy button; the button says Copied for two seconds. */
function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const box = useReach<HTMLPreElement>('Code');
  const run = () => {
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (!clip) return;
    void clip.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => undefined);
  };
  return createElement('div', { className: 'as-code' },
    createElement('button', { type: 'button', className: 'bma-btn as-code-copy', onClick: run, 'aria-label': 'Copy the code' }, copied ? 'Copied' : 'Copy'),
    createElement('pre', { ref: box }, createElement('code', null, code)));
}

/** Code with no Copy button; a keyboard reaches it while it scrolls sideways. */
function PlainCode({ code }: { code: string }) {
  const box = useReach<HTMLPreElement>('Code');
  return createElement('pre', { ref: box }, createElement('code', null, code));
}

/**
 * A fenced block: drawn by the blocks catalog's component for its language when the page enables it (a Chat's blocks),
 * highlighted when the page enables code, else as before (a Copy button in a chat, plain code elsewhere).
 */
function Fence({ code, info, copy }: { code: string; info: string; copy: boolean }) {
  const { enabled } = useBlocks();
  const lang = fenceLang(info);
  const plain = copy ? createElement(CodeBlock, { code }) : createElement(PlainCode, { code });
  if (lang && enabled.has(lang) && blockRenderer(lang)) return createElement(BlockFence, { code, lang, fallback: plain });
  if (enabled.has('code') && blockRenderer('code')) return createElement(BlockFence, { code, lang: lang || 'code', use: 'code', fallback: plain });
  return plain;
}

/**
 * An image of the Markdown. Where the page enables images, an address file:<id> naming one of the page's files draws
 * that file through the page's file source; every other address stays words, the address beside them, so no remote
 * image is ever fetched. Elsewhere, an image is its words, as before.
 */
function Image({ src, alt }: { src: string; alt: string }) {
  const { enabled, files, fileUrl } = useBlocks();
  if (!enabled.has('image')) return createElement('span', { className: 'bma-md-image' }, alt || '(image)');
  if (src.startsWith('file:')) {
    const id = src.slice('file:'.length);
    const file = (files ?? []).find(f => String(f.id ?? '') === id);
    const url = file && fileUrl ? fileUrl(file) : '';
    if (url) return createElement('img', { className: 'as-block-image', src: url, alt: alt || String(file?.name ?? 'image'), loading: 'lazy' });
    return createElement('span', { className: 'bma-md-image', role: 'note' }, `${alt || 'An image'} (not one of this page's files: ${id})`);
  }
  return createElement('span', { className: 'bma-md-image' }, `${alt || 'An image'} (${src})`);
}

function render(tokens: Token[], copy = false): ReactNode[] {
  const out: ReactNode[] = [];
  const stack: { tag: string; children: ReactNode[]; attrs: Record<string, string> }[] = [];
  const push = (node: ReactNode) => (stack.length ? stack[stack.length - 1].children : out).push(node);
  let key = 0;
  for (const t of tokens) {
    if (t.type === 'inline' && t.children) { for (const n of render(t.children)) push(n); continue; }
    if (t.type === 'text') { push(t.content); continue; }
    // an inline code span is one token with its text (nesting 0), so it is drawn here, verbatim (audit F1)
    if (t.type === 'code_inline') { push(createElement('code', { key: key++ }, t.content)); continue; }
    if (t.type === 'softbreak' || t.type === 'hardbreak') { push(createElement('br', { key: key++ })); continue; }
    if (t.type === 'code_block' || t.type === 'fence') { push(createElement(Fence, { key: key++, code: t.content, info: t.type === 'fence' ? t.info : '', copy })); continue; }
    if (t.type === 'image') { push(createElement(Image, { key: key++, src: t.attrGet('src') ?? '', alt: t.content })); continue; }
    if (t.nesting === 1) {
      const base = t.type.replace(/_open$/, '');
      const tag = base === 'heading' ? t.tag : (TAGS[base] ?? 'span');
      const attrs: Record<string, string> = {};
      if (base === 'ordered_list') { const start = t.attrGet('start'); if (start && /^\d+$/.test(start) && start !== '1') attrs.start = start; }
      if (base === 'link') { const href = t.attrGet('href') ?? ''; if (/^(https?:|mailto:)/i.test(href)) { attrs.href = href; attrs.rel = 'noopener noreferrer'; attrs.target = '_blank'; } }
      stack.push({ tag, children: [], attrs });
    } else if (t.nesting === -1) {
      const top = stack.pop();
      if (top) push(createElement(top.tag, { key: key++, ...top.attrs }, ...top.children));
    } else if (t.type === 'hr') {
      push(createElement('hr', { key: key++ }));
    }
  }
  while (stack.length) { const top = stack.pop()!; push(createElement(top.tag, { key: key++ }, ...top.children)); }
  return out;
}
