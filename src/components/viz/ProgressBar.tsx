/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/ProgressBar: progress toward a total as a bar and its words ("4 of 10"), a progressbar with its label.
import { useId } from 'react';
import { define, fmt, useData } from '../../renderer/implementation';
import type { ProgressBarProps } from '../../generated/props';
import { TONES } from './Badge';

export const ProgressBar = define<ProgressBarProps>('ProgressBar', ({ props, ctx }) => {
  const id = useId();
  const path = typeof props.value === 'string' && props.value.startsWith('/') ? props.value : undefined;
  const bound = useData<unknown>(ctx, path);
  const raw = path ? bound : props.value;
  const value = Number(raw);
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 100;
  const known = raw !== undefined && raw !== null && raw !== '' && Number.isFinite(value);
  const share = known ? Math.max(0, Math.min(1, value / max)) : 0;
  const tone = (TONES as readonly unknown[]).includes(props.tone) ? props.tone : 'info';
  const words = known ? `${fmt(value)} of ${fmt(max)}` : 'Not known yet';
  return (
    <div className={'as-progress as-tone-' + tone} data-component="ProgressBar">
      <div className="as-progress-head">{props.label ? <span id={id}>{props.label}</span> : null}<span className="as-progress-words">{words}</span></div>
      <div className="as-progress-track" role="progressbar" aria-labelledby={props.label ? id : undefined} aria-label={props.label ? undefined : 'Progress'}
        aria-valuemin={0} aria-valuemax={max} aria-valuenow={known ? value : undefined} aria-valuetext={words}>
        <span className="as-progress-fill" style={{ width: `${(share * 100).toFixed(1)}%` }} />
      </div>
    </div>
  );
});
