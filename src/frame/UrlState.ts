/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The URL state of a shell: the page's values a design names (shell.urlState.keys) mirrored in the URL fragment beside
// the current page, so a link opens the page as it was and Back and Forward move through it without a reload.
//
//   #page=cases&selectedId=c-42&filter.peril=~%5B%22Fire%22%5D
//
// A key k mirrors the page's value /_page/k (as k=) and its filter /_page/filters/k (as filter.k=). A text value is
// written as it is; any other value as ~ and its JSON. A filter changes the entry in place (replaceState); any other key,
// and the page, adds an entry (pushState), so Back undoes a selection. Nothing here leaves the browser.
import { useEffect } from 'react';
import { pageGet, pageSet, pageSubscribe } from '../renderer/implementation';

export interface UrlStateSpec { keys: readonly string[] }

/** A URL state key: a name, as a design writes it. */
const KEY = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;

/** The fragment's parameters, in order. */
export function readFragment(hash: string = typeof location === 'undefined' ? '' : location.hash): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of hash.replace(/^#/, '').split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = decodeURIComponent(i < 0 ? part : part.slice(0, i));
    const v = i < 0 ? '' : part.slice(i + 1);
    try { out.set(k, decodeURIComponent(v)); } catch { out.set(k, v); }
  }
  return out;
}

/** The fragment for parameters: the page first, then the rest in order. */
export function writeFragment(params: ReadonlyMap<string, string>): string {
  const parts: string[] = [];
  const page = params.get('page');
  if (page !== undefined) parts.push('page=' + encodeURIComponent(page));
  for (const [k, v] of params) if (k !== 'page') parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
  return parts.length ? '#' + parts.join('&') : '';
}

/** A value as the URL carries it: text as it is, anything else as ~ and its JSON; undefined for nothing to carry. */
export function encodeValue(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return undefined;
  if (typeof v === 'string' && !v.startsWith('~')) return v;
  return '~' + JSON.stringify(v);
}

/** A value from the URL: ~ and JSON, else the text. */
export function decodeValue(s: string): unknown {
  if (!s.startsWith('~')) return s;
  try { return JSON.parse(s.slice(1)); } catch { return s; }
}

/** Writes the fragment: a new entry (push) or in place. */
export function setFragment(params: ReadonlyMap<string, string>, push: boolean): void {
  if (typeof history === 'undefined' || typeof location === 'undefined') return;
  const next = writeFragment(params);
  if (next === (location.hash || '')) return;
  const url = location.pathname + location.search + next;
  if (push) history.pushState(null, '', url); else history.replaceState(null, '', url);
}

/** Sets one parameter of the fragment (the page, or any other), keeping the rest. */
export function setFragmentParam(key: string, value: string | undefined, push: boolean): void {
  const params = readFragment();
  if (value === undefined) params.delete(key); else params.set(key, value);
  setFragment(params, push);
}

/** The page values the keys name, from the fragment, written into the page's state; returns what changed. */
export function restoreFromFragment(keys: readonly string[], hash?: string): number {
  const params = readFragment(hash);
  let changed = 0;
  for (const k of keys.filter(x => KEY.test(x))) {
    for (const [param, at] of [[k, '/_page/' + k], ['filter.' + k, '/_page/filters/' + k]] as const) {
      const raw = params.get(param);
      const want = raw === undefined ? undefined : decodeValue(raw);
      if (encodeValue(pageGet(at)) !== encodeValue(want)) { pageSet(at, want); changed++; }
    }
  }
  return changed;
}

/**
 * Mirrors the keys in the URL while the shell is drawn: restores them on load, writes each change, and follows Back
 * and Forward. Keys that are not names are left out.
 */
export function useUrlState(spec: UrlStateSpec | undefined): void {
  const keys = (spec?.keys ?? []).filter(k => typeof k === 'string' && KEY.test(k));
  const joined = keys.join('\u0000');
  useEffect(() => {
    if (!keys.length || typeof window === 'undefined') return undefined;
    let applying = false;
    const apply = () => { applying = true; try { restoreFromFragment(keys); } finally { applying = false; } };
    apply();
    const offs: Array<() => void> = [];
    for (const k of keys) {
      for (const [param, at, push] of [[k, '/_page/' + k, true], ['filter.' + k, '/_page/filters/' + k, false]] as const) {
        offs.push(pageSubscribe(at, v => { if (!applying) setFragmentParam(param, encodeValue(v), push); }));
      }
    }
    window.addEventListener('popstate', apply);
    window.addEventListener('hashchange', apply);
    return () => { offs.forEach(off => off()); window.removeEventListener('popstate', apply); window.removeEventListener('hashchange', apply); };
  }, [joined]); // eslint-disable-line react-hooks/exhaustive-deps
}
