/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Registering a third-party catalog pack (@agentspaces/a2ui-react/pack-register): its catalog id and component names,
// and the loader of its code, which runs only when a surface first draws one of its components. The contract a pack
// is defined by (definePack, the property checks, the boundary and the shadow root) is ./thirdparty, which the pack's
// own code imports, so a host's start-up carries this registration alone.
import { createElement, useLayoutEffect, useState, type FC } from 'react';
import { define, type ComponentProps, type Implementation } from './implementation';
import { registerComponents } from './catalogs';
import type { Pack } from './thirdparty';

/** A component's name in a pack: a UAX #31 identifier, as A2UI 1.0 keys an extension, of at most 64 characters. */
export const PACK_NAME = /^[\p{XID_Start}_][\p{XID_Continue}]{0,63}$/u;
/** A pack's catalog id: 2 to 63 lower-case letters, digits and hyphens, starting with a letter. */
export const PACK_ID = /^[a-z][a-z0-9-]{1,62}$/;

/** A pack that breaks the contract, with every problem found. */
export class PackError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`the pack breaks the contract: ${problems.join('; ')}`);
    this.name = 'PackError';
  }
}

/** A pack module as a host's loader resolves it: the pack as its default export, or as `pack`. */
export type PackModule = { default?: Pack; pack?: Pack };

/**
 * Registers a pack's components with the renderer under its catalog id, its code loaded only when a surface first draws
 * one of them: until it arrives the component says it is loading; a pack that fails to load, or whose catalog id or
 * names differ from those registered, draws the component's fault notice. Call before the first draw.
 */
export function registerPack(catalogId: string, names: readonly string[], load: () => Promise<PackModule>): void {
  if (!PACK_ID.test(catalogId)) throw new PackError([`the catalog id ${catalogId} is 2 to 63 lower-case letters, digits and hyphens`]);
  const bad = names.filter(n => !PACK_NAME.test(n));
  if (bad.length) throw new PackError(bad.map(n => `the component name ${n} is not an identifier (UAX #31)`));
  let pack: Pack | undefined;
  let failure: Error | undefined;
  let pending: Promise<void> | undefined;
  const get = (): Promise<void> => (pending ??= load().then(m => {
    const p = m?.default ?? m?.pack;
    if (!p || p.catalogId !== catalogId) throw new Error(`the pack loaded for ${catalogId} is ${p?.catalogId ?? 'none'}`);
    const missing = names.filter(n => !p.hosts[n]);
    if (missing.length) throw new Error(`the pack ${catalogId} does not implement ${missing.join(', ')}`);
    pack = p;
  }).catch(e => { failure = e instanceof Error ? e : new Error(String(e)); pending = undefined; }));
  const impls: Record<string, Implementation> = {};
  for (const name of names) {
    const Lazy: FC<ComponentProps<Record<string, unknown> & { id: string; component: string }>> = ({ props, ctx }) => {
      const [, bump] = useState(0);
      useLayoutEffect(() => {
        if (pack || failure) return undefined;
        let alive = true;
        void get().then(() => { if (alive) bump(n => n + 1); });
        return () => { alive = false; };
      }, []);
      if (failure) throw failure;
      if (!pack) return createElement('span', { className: 'as-pack-loading', role: 'status' }, 'Loading…');
      return createElement(pack.hosts[name], { props, ctx });
    };
    impls[name] = define(name, Lazy as FC<ComponentProps<{ id: string; component: string }>>);
  }
  registerComponents(catalogId, impls);
}
