/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/RichEditor: notes in CommonMark. This is the light part the work entry carries: the editor's body
// (../../work/editor) is a chunk of its own, loaded the first time a RichEditor draws, so a page without one never
// fetches it. Until then the label and the text show, read-only and labelled as loading.
import { Suspense, lazy } from 'react';
import { define, useData } from '../../renderer/implementation';
import type { RichEditorProps } from '../../generated/props';

const Body = lazy(() => import('../../work/editor'));

export const RichEditor = define<RichEditorProps>('RichEditor', ({ props, ctx }) => {
  const text = useData<unknown>(ctx, props.value);
  const fallback = (
    <div className="as-richeditor" aria-busy="true">
      <span className="as-richeditor-label">{props.label}</span>
      <pre className="as-richeditor-loading">{typeof text === 'string' ? text : ''}</pre>
    </div>
  );
  return <div data-component="RichEditor"><Suspense fallback={fallback}><Body props={props} ctx={ctx} /></Suspense></div>;
});
