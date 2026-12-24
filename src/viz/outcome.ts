/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// What came of a component's action, as its host writes it: the host that posts an action (a form's submit, a stepper's,
// a toolbar's press) puts the answer at /form/<component id>/_outcome as {state, message, n}, n growing with each
// answer. saved: it landed; awaiting: it waits for someone (an approval); refused: it did not run, and message says why;
// unknown: the host cannot tell yet; sending: the host is still sending it (it sends it again by itself, as when the
// application asks it to try again shortly), so the component keeps waiting, calm, and takes no second press. A component
// that waits for its answer reads it here; a host that writes none leaves the component to say only that it was sent.
import { useData, type Ctx } from '../renderer/implementation';

export type OutcomeState = 'saved' | 'awaiting' | 'refused' | 'unknown' | 'sending';
export interface Outcome { state: OutcomeState; message?: string; n: number }

const STATES: readonly string[] = ['saved', 'awaiting', 'refused', 'unknown', 'sending'];

/** Where a component's outcome lives. */
export const outcomePath = (componentId: string) => `/form/${componentId}/_outcome`;

/** An outcome as the host wrote it, or undefined when the value is not one. */
export function outcomeOf(v: unknown): Outcome | undefined {
  const o = v as { state?: unknown; message?: unknown; n?: unknown } | null | undefined;
  if (!o || typeof o !== 'object' || typeof o.state !== 'string' || !STATES.includes(o.state)) return undefined;
  return { state: o.state as OutcomeState, message: typeof o.message === 'string' && o.message.trim() ? o.message.trim() : undefined, n: typeof o.n === 'number' && Number.isFinite(o.n) ? o.n : 0 };
}

/** The latest outcome of a component's actions. */
export function useOutcome(ctx: Ctx, componentId: string): Outcome | undefined {
  return outcomeOf(useData<unknown>(ctx, outcomePath(componentId)));
}

/** The words a component shows for an outcome, and whether they are an alert (a refusal). */
export function outcomeLine(o: Outcome, saved: string): { text: string; alert: boolean } {
  if (o.state === 'saved') return { text: o.message && o.message !== 'saved' ? `${saved} ${o.message}` : saved, alert: false };
  if (o.state === 'awaiting') return { text: o.message ?? 'Sent, and waiting for approval.', alert: false };
  if (o.state === 'refused') return { text: o.message ?? 'Refused: nothing was saved.', alert: true };
  if (o.state === 'sending') return { text: o.message ?? 'Sending…', alert: false };
  return { text: o.message ?? 'Sent; the application has not confirmed it yet.', alert: false };
}
