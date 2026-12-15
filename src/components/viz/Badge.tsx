/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Badge: a short status word with its tone; the word carries the meaning, the tone's colour only adds to it.
import { define, useData, type Ctx } from '../../renderer/implementation';
import type { BadgeProps } from '../../generated/props';

export const TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
const toneOf = (t: unknown) => ((TONES as readonly unknown[]).includes(t) ? t as string : 'neutral');

/** A text or the value at a binding. */
export function useText(ctx: Ctx, v: unknown): string {
  const path = v && typeof v === 'object' && typeof (v as { '@path'?: unknown })['@path'] === 'string' ? (v as { '@path': string })['@path'] : undefined;
  const bound = useData<unknown>(ctx, path);
  return path ? (bound === undefined || bound === null ? '' : String(bound)) : typeof v === 'string' ? v : '';
}

export const Badge = define<BadgeProps>('Badge', ({ props, ctx }) => {
  const text = useText(ctx, props.text);
  return <span className={'as-badge as-tone-' + toneOf(props.tone)} data-component="Badge">{text}</span>;
});
