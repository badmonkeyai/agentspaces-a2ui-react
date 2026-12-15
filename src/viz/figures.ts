/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// A figure as a person reads it: grouped in thousands and with the decimal mark of the reader's locale, at most two
// decimals (111161.93 reads 111,161.93 in English). A decimal kept as text (a data card's format decimal) reads the
// same as a number. Anything that is not a finite number reads as it is.
import { fmt } from '../renderer/implementation';

const isFigureText = (v: unknown): v is string => typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v);

/** A number, or a decimal written as text, with the locale's grouping; other values as fmt draws them. */
export function figure(v: unknown, locale?: string): string {
  const n = typeof v === 'number' ? v : isFigureText(v) ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fmt(v);
  try { return n.toLocaleString(locale, { maximumFractionDigits: 2 }); } catch { return fmt(v); }
}
