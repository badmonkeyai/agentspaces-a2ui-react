/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The code pack: a fenced block in any language drawn with its syntax highlighted by highlight.js (its common
// languages, loaded the first time a block needs them), as plain text until then. highlight.js escapes the code and
// adds only <span class="hljs-..."> around it; that markup is sanitized again to spans with a class before it enters the page.
import { createElement, useEffect, useState } from 'react';
import type { BlockProps } from './registry';
import { useReach } from './reach';

type Highlighter = (code: string, lang: string) => string;
let loading: Promise<Highlighter> | undefined;

/** The highlighter, loaded once: highlight.js's common languages and DOMPurify, both on first use. */
export function highlighter(): Promise<Highlighter> {
  loading ??= Promise.all([import('highlight.js/lib/common'), import('dompurify')]).then(([h, p]) => {
    const hljs = (h as unknown as { default: { highlight(c: string, o: { language: string; ignoreIllegals: boolean }): { value: string }; highlightAuto(c: string): { value: string }; getLanguage(l: string): unknown } }).default;
    const purify = ((p as unknown as { default: unknown }).default ?? p) as { sanitize(html: string, cfg: Record<string, unknown>): string };
    return (code: string, lang: string) => {
      const html = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value : hljs.highlightAuto(code).value;
      return purify.sanitize(html, { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'] });
    };
  });
  return loading;
}

/** A code block with its syntax highlighted and a Copy button. */
export function CodePack({ code, lang }: BlockProps) {
  const [html, setHtml] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const box = useReach<HTMLPreElement>(lang && lang !== 'code' ? `Code in ${lang}` : 'Code');
  useEffect(() => {
    let gone = false;
    highlighter().then(h => { if (!gone) setHtml(h(code, lang === 'code' ? '' : lang)); }, () => undefined);
    return () => { gone = true; };
  }, [code, lang]);
  const copy = () => {
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clip) void clip.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => undefined);
  };
  return createElement('div', { className: 'as-code as-block-highlighted', 'data-lang': lang },
    createElement('button', { type: 'button', className: 'bma-btn as-code-copy', onClick: copy, 'aria-label': 'Copy the code' }, copied ? 'Copied' : 'Copy'),
    createElement('pre', { ref: box }, html === undefined
      ? createElement('code', null, code)
      : createElement('code', { className: 'hljs', dangerouslySetInnerHTML: { __html: html } })));
}
