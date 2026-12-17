/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The CommonMark a RichEditor stores, sanitized: raw HTML taken out (comments, and the tags of elements the browser
// knows or custom elements, whose words read as their attributes) and every link, image or autolink destination that is
// not http(s), mailto or relative neutralized. Text that only looks like a tag (a<b and c>d, <name>) and autolinks
// (<https://example.com>, <ada@example.com>) stay as written. The main entry's, so a host can sanitize what it stores the
// same way, and the editor's chunk stays small.
const ELEMENTS = new Map<string, Element | null>();
/**
 * The element a tag's name makes, or null for a name that is no element's: one the browser does not know (an
 * HTMLUnknownElement, such as <name>) or cannot make, unless it is SVG's or MathML's root or image (an img). A custom
 * element's name (with a dash) is an element's. Inside SVG or MathML (foreign) every name is an element's. With no
 * document (a server), every name is one.
 */
function elementOf(name: string, foreign: boolean): Element | null {
  if (foreign || typeof document === 'undefined' || typeof HTMLUnknownElement === 'undefined') return /^[a-z][a-z0-9:-]*$/i.test(name) ? {} as Element : null;
  if (!ELEMENTS.has(name)) {
    let el: Element | null = null;
    try { el = document.createElement(name); if (el instanceof HTMLUnknownElement && !/^(svg|math|image)$/.test(name)) el = null; } catch { /* no element's name */ }
    if (ELEMENTS.size < 512) ELEMENTS.set(name, el);
    return el;
  }
  return ELEMENTS.get(name)!;
}
/** A tag as a browser reads one: <, a name up to a space, a slash or >, then anything up to > (the innermost first). */
const TAG = /<(\/?)([A-Za-z][^\s/<>]*)([^<>]*)>/g;
/** An attribute as a browser reads one: a name, maybe = a quoted or bare value. */
const ATTRIBUTE = /([^\s/>"'=][^\s/>=]*)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;

/**
 * CommonMark with its raw HTML removed (comments, and the tags of elements) and every link, image or autolink destination
 * that is not http(s), mailto or relative neutralized. A tag is markup when its name is an element's and its words read
 * as attributes (a name = a value, a property of the element such as async or disabled, data-* or aria-*; none at all),
 * when it carries an event handler (on... = a value), which runs on a made-up element too, or when it closes one taken
 * out. Words that are no attribute (a<b and c>d), a name no element has (<name>) and autolinks stay as written.
 */
export function sanitizeCommonMark(text: string): string {
  let out = text.replace(/<!--[\s\S]*?-->/g, '');
  // a tag inside a tag comes out first, then the one around it: until no markup is left
  for (let i = 0, was = ''; i < 8 && was !== out; i++) {
    was = out;
    const foreign = /<(svg|math)[\s/>]/i.test(out);
    const taken = new Set<string>();
    out = out.replace(TAG, (m, close: string, tag: string, rest: string) => {
      const name = tag.toLowerCase();
      const attrs = [...rest.matchAll(ATTRIBUTE)];
      const el = elementOf(name, foreign);
      const markup = attrs.some(a => /^on[a-z]/i.test(a[1]) && a[2]) || (close ? taken.has(name) || (!!el && !attrs.length)
        : !!el && attrs.every(a => a[2] || /^(data|aria)-/i.test(a[1]) || a[1].toLowerCase() in el));
      if (markup && !close) taken.add(name);
      return markup ? '' : m;
    });
  }
  // an autolink to another scheme (javascript:, data:) loses its brackets, so it stays text and is never a link
  out = out.replace(/<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/g, (m, link: string) => (safeHref(link) === '#' ? link : m));
  // a link or an image destination: ](dest) or ]: dest
  // the whole destination up to its closing parenthesis, whitespace and all: a scheme split by a tab is still read as one
  out = out.replace(/(\]\(\s*<?)([^)>]*)/g, (m, lead: string, dest: string) => lead + safeHref(dest));
  out = out.replace(/^(\s{0,3}\[[^\]]+\]:\s*<?)(\S*)/gm, (m, lead: string, dest: string) => lead + safeHref(dest));
  return out;
}
function safeHref(dest: string): string {
  const clean = dest.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(clean)?.[1]?.toLowerCase();
  return scheme && !['http', 'https', 'mailto'].includes(scheme) ? '#' : dest;
}

