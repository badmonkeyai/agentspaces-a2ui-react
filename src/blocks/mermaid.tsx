/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The diagram pack: a ```mermaid block drawn by Mermaid (loaded the first time a block needs it) at its strict security
// level, with no HTML labels, no click handlers, at most 500 edges, and its SVG sanitized by DOMPurify's SVG profile
// before it enters the page. Its source is its text, in a disclosure under it. A source that does not parse draws as
// code with Mermaid's reason.
import { createElement, useEffect, useState } from 'react';
import { AsCode, type BlockProps } from './registry';

type Draw = (id: string, source: string) => Promise<string>;
let loading: Promise<Draw> | undefined;
let seq = 0;

/** The settings every diagram draws under: Mermaid's strict level, no HTML labels, bounded text and edges. */
/** The font Mermaid measures labels in and the stylesheet draws them in (.as-block-mermaid in a2ui-react.css). */
export const MERMAID_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
export const MERMAID_SETTINGS = Object.freeze({
  startOnLoad: false, securityLevel: 'strict', htmlLabels: false, maxTextSize: 20480, maxEdges: 500,
  // Mermaid's own layout: the ELK layout is not shipped (tools/no-elk.mjs), so a diagram asking for it draws as code with the reason
  layout: 'dagre',
  flowchart: { htmlLabels: false }, deterministicIds: true,
  // the sanitizer drops Mermaid's own <style> (a diagram could carry CSS in), so the page's stylesheet draws it
  // (.as-block-mermaid); Mermaid sizes each shape to its label in this font, so the stylesheet names the same one
  fontFamily: MERMAID_FONT, themeVariables: { fontFamily: MERMAID_FONT, fontSize: '14px' },
});

type Purify = { sanitize(html: string, cfg: Record<string, unknown>): string };
/** What an SVG keeps on its way into the page: DOMPurify's SVG profile, with no script, no foreign HTML and no event handler. */
export const SVG_SANITIZE = Object.freeze({ USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'script', 'style'], FORBID_ATTR: ['style'] });

/** An SVG sanitized for the page (DOMPurify, loaded on first use). */
export async function sanitizeSvg(svg: string): Promise<string> {
  const p = await import('dompurify');
  const purify = ((p as unknown as { default: unknown }).default ?? p) as Purify;
  return purify.sanitize(svg, { ...SVG_SANITIZE });
}

/**
 * The diagram at its own width: Mermaid sizes its SVG with a max-width style, which the sanitizer drops, so a small diagram
 * grew to the width of the chat. The root's width becomes its viewBox's (a number read from the sanitized SVG); the
 * stylesheet's max-width: 100% still shrinks it on a narrow page.
 */
export function naturalWidth(svg: string): string {
  const root = /^<svg\b[^>]*>/.exec(svg);
  const box = root && /\sviewBox="[-\d.]+ [-\d.]+ ([\d.]+) [\d.]+"/.exec(root[0]);
  if (!root || !box) return svg;
  const tag = root[0].replace(/\swidth="[^"]*"/, '').replace(/^<svg\b/, `<svg width="${Math.ceil(Number(box[1]))}"`);
  return tag + svg.slice(root[0].length);
}

/** The drawing function, loaded once: Mermaid at the settings above, its SVG through {@link sanitizeSvg}. */
export function mermaidDraw(): Promise<Draw> {
  loading ??= import('mermaid').then(m => {
    const mermaid = (m as unknown as { default: { initialize(c: unknown): void; render(id: string, s: string): Promise<{ svg: string }> } }).default;
    mermaid.initialize({ ...MERMAID_SETTINGS });
    return async (id: string, source: string) => naturalWidth(await sanitizeSvg((await mermaid.render(id, source)).svg));
  });
  return loading;
}

/** For tests and hosts: a drawing function in place of Mermaid's; its SVG still passes {@link sanitizeSvg}. */
export function useMermaidDraw(draw: Draw): void { loading = Promise.resolve(async (id: string, source: string) => naturalWidth(await sanitizeSvg(await draw(id, source)))); }

export function DiagramPack({ code }: BlockProps) {
  const [svg, setSvg] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let gone = false;
    setSvg(undefined); setFailed('');
    mermaidDraw().then(d => d('as-mermaid-' + (++seq), code)).then(s => { if (!gone) setSvg(s); }, e => { if (!gone) setFailed(String((e as Error)?.message ?? e).split('\n')[0]); });
    return () => { gone = true; };
  }, [code]);
  if (failed) return createElement(AsCode, { code, why: 'This diagram could not be drawn: ' + failed });
  return createElement('figure', { className: 'as-block as-block-diagram' },
    svg === undefined
      ? createElement('p', { className: 'bma-muted', 'aria-busy': 'true' }, 'Drawing the diagram…')
      : createElement('div', { className: 'as-block-svg as-block-mermaid', role: 'img', 'aria-label': 'A diagram; its source follows', dangerouslySetInnerHTML: { __html: svg } }),
    createElement('details', { className: 'as-block-source' }, createElement('summary', null, 'Diagram source'), createElement('pre', null, createElement('code', null, code))));
}
