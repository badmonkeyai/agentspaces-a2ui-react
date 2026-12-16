/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The built-in looks (themes) beside the default: complete looks on the one look-and-feel mechanism, each validated by
// the palette's six checks and drawn at WCAG 2.2 AA text contrast in every mode it has (test/themes.test.mjs). A host
// offers them by id; a look with no dark mode draws its light tokens in either mode. The platform ships the same looks
// (bma-console-common looks/<id>.json), proven equal by bma-ui-react's test/themes.test.mjs.
import type { LookAndFeel } from '../generated/look';
import { DEFAULT_LOOK } from './css';

// Light: the default's neutral light counterpart, cool greys under the default's ink, one violet accent.
const LIGHT: LookAndFeel = {
  schemaVersion: 1, id: 'light', name: 'Light',
  tokens: {
    color: {
      surface: '#F5F5F7', ink: '#1E1F26', inkMuted: '#55576A', inkFaint: '#5E606C', accent: '#56568F', accentInk: '#FFFFFF', bar: '#FFFFFF', panel: '#FFFFFF', field: '#FFFFFF', highlight: '#E7E6F2', highlightInk: '#3E3E70', info: '#56568F', line: '#D5D5DC', lineStrong: '#83859A',
      categorical: ['#9C4246', '#228A8F', '#A16D40', '#0D76AD', '#728426', '#635A93', '#3D8E53', '#804F7C'],
      sequential: '#635A93', diverging: { warm: '#A16D40', neutral: '#B7B2BD', cool: '#0D76AD' },
      status: { good: '#146720', warning: '#786107', serious: '#7F4413', critical: '#E24947' },
    },
    type: { family: 'DM Sans', scale: [12, 14, 16, 20, 28] }, space: { unit: 8, density: 'comfortable' }, radius: 4, shadow: 'soft', finish: 'flat',
  },
  texture: { fill: 'diagonal' },
};

// Metal: an original palette in the spirit of Java Swing's Metal look (Ocean): cool blue-grey surfaces, steel-blue
// accents and selection, crisp one-pixel lines, a modest radius, a sans-serif face and a subtle top-lit gradient on
// controls, bars and headers (finish: 'gradient'); a light mode and a dark mode.
const METAL: LookAndFeel = {
  schemaVersion: 1, id: 'metal', name: 'Metal',
  tokens: {
    color: {
      surface: '#ECF0F4', ink: '#1B232C', inkMuted: '#46535F', inkFaint: '#52606D', accent: '#38648F', accentInk: '#FFFFFF', bar: '#D8E2EC', panel: '#F7F9FB', field: '#FFFFFF', highlight: '#C6D7E8', highlightInk: '#1B3A5A', info: '#38648F', line: '#A3B1BF', lineStrong: '#728396',
      categorical: ['#9C4246', '#228A8F', '#A16D40', '#0D76AD', '#728426', '#635A93', '#3D8E53', '#804F7C'],
      sequential: '#635A93', diverging: { warm: '#A16D40', neutral: '#B7B2BD', cool: '#0D76AD' },
      status: { good: '#146720', warning: '#786107', serious: '#7F4413', critical: '#E24947' },
    },
    type: { family: 'Lucida Grande, Lucida Sans Unicode, Segoe UI, Arial', scale: [12, 13, 15, 18, 24] }, space: { unit: 8, density: 'comfortable' }, radius: 3, shadow: 'soft', finish: 'gradient',
  },
  dark: {
    color: {
      surface: '#1A2027', ink: '#E2E8EE', inkMuted: '#A8B4C0', inkFaint: '#93A0AD', accent: '#86AED6', accentInk: '#0F151B', bar: '#29333E', panel: '#212932', field: '#131920', highlight: '#2C4966', highlightInk: '#DDE9F5', info: '#8FB5DB', line: '#3D4955', lineStrong: '#62738A',
      categorical: ['#5DDAE0', '#DA8282', '#53A3F2', '#CA924C', '#BF9BFC', '#B9D162', '#F4A8DB', '#59B387'],
      sequential: '#BF9BFC', diverging: { warm: '#CA924C', neutral: '#8B8894', cool: '#53A3F2' },
      status: { good: '#2AAF3D', warning: '#E7AD01', serious: '#EE5E23', critical: '#F05653' },
    },
    type: { family: 'Lucida Grande, Lucida Sans Unicode, Segoe UI, Arial', scale: [12, 13, 15, 18, 24] }, space: { unit: 8, density: 'comfortable' }, radius: 3, shadow: 'soft', finish: 'gradient',
  },
  texture: { fill: 'diagonal' },
};

// Clean: white space, a neutral palette, one teal accent, soft lines, a larger radius and a roomier space unit.
const CLEAN: LookAndFeel = {
  schemaVersion: 1, id: 'clean', name: 'Clean',
  tokens: {
    color: {
      surface: '#FFFFFF', ink: '#18181B', inkMuted: '#52525B', inkFaint: '#5F5F69', accent: '#0F6E86', accentInk: '#FFFFFF', bar: '#FFFFFF', panel: '#FAFAFA', field: '#FFFFFF', highlight: '#E8F3F6', highlightInk: '#0B5367', info: '#0F6E86', line: '#E4E4E7', lineStrong: '#8C8C96',
      categorical: ['#9C4246', '#228A8F', '#A16D40', '#0D76AD', '#728426', '#635A93', '#3D8E53', '#804F7C'],
      sequential: '#635A93', diverging: { warm: '#A16D40', neutral: '#B7B2BD', cool: '#0D76AD' },
      status: { good: '#146720', warning: '#786107', serious: '#7F4413', critical: '#E24947' },
    },
    type: { family: 'Inter, Helvetica Neue, Segoe UI, Arial', scale: [12, 14, 16, 20, 28] }, space: { unit: 10, density: 'comfortable' }, radius: 8, shadow: 'soft', finish: 'flat',
  },
  texture: { fill: 'diagonal' },
};

/** The built-in looks in the order a picker lists them: the default first, unchanged. */
export const BUILT_IN_LOOKS: readonly LookAndFeel[] = [DEFAULT_LOOK, LIGHT, METAL, CLEAN];

/** A built-in look by its id, or undefined. */
export function builtInLook(id: string | null | undefined): LookAndFeel | undefined {
  return id ? BUILT_IN_LOOKS.find(l => l.id === id) : undefined;
}

/** Whether a look has a dark mode of its own (a picker offers the light and dark switch only then); "dark": {} is none. */
export function hasDarkMode(look: Pick<LookAndFeel, 'dark'> | undefined): boolean {
  return !!look?.dark?.color;
}
