/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// An a2ui block where no host draws one: an agent's A2UI Express block is a screen its host compiles and checks before it
// draws (the open renderer compiles no model output itself). Without such a host the block is a short note, never its
// markup, so the answer's words read on as they were written.
import { createElement } from 'react';
import type { BlockProps } from './registry';

/** The words a page shows in place of a screen it cannot draw. */
const NO_SCREEN = 'This answer holds a screen this page cannot show.';

export function HostScreen(_: BlockProps) {
  return createElement('p', { className: 'bma-muted bma-small as-block-screen-note', role: 'note' }, NO_SCREEN);
}
