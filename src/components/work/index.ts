/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// @agentspaces/a2ui-react/work: the agentspaces-work catalog (Stepper, Board, Calendar, RichEditor, FlowCanvas) as a bundle entry of
// its own. Importing it registers the components, so a surface on agentspaces-work, or a component of a viz page that
// names it through @catalogId, draws them; the main entry carries none of them. A work surface draws agentspaces-viz's
// components beside its own and runs its client functions.
import { registerAlias, registerComponents } from '../../renderer/catalogs';
import { ENTRY_IMPLEMENTATIONS } from '../../generated/work-registry';

export const WORK_ID = 'agentspaces-work';
registerComponents(WORK_ID, ENTRY_IMPLEMENTATIONS[WORK_ID]);
registerAlias(WORK_ID, ['agentspaces-viz']);

export { Stepper } from './Stepper';
export { Board, type BoardMove } from './Board';
export { Calendar, instantOf, movedTo, dayKey } from './Calendar';
export { RichEditor } from './RichEditor';
export { FlowCanvas } from './FlowCanvas';
