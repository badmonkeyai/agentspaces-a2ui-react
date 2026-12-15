/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/EmptyState: what an empty view says (a heading and a line) and the one thing to do next, an action.
import { define } from '../../renderer/implementation';
import type { EmptyStateProps } from '../../generated/props';
import { useText } from './Badge';

export const EmptyState = define<EmptyStateProps>('EmptyState', ({ props, ctx }) => {
  const text = useText(ctx, props.text);
  return (
    <div className="as-empty-state" data-component="EmptyState">
      <h3 className="as-empty-title">{props.title}</h3>
      {text ? <p className="bma-muted">{text}</p> : null}
      {props.action && props.actionLabel ? <button type="button" className="bma-btn primary" onClick={() => { void ctx.act(props.action); }}>{props.actionLabel}</button> : null}
    </div>
  );
});
