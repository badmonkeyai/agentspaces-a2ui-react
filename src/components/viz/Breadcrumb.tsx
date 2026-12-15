/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Breadcrumb: where the page sits, as a trail of links each opening its page through the openPage client
// function; the last item is the current page (aria-current), not a link.
import { define } from '../../renderer/implementation';
import type { BreadcrumbProps } from '../../generated/props';

export const Breadcrumb = define<BreadcrumbProps>('Breadcrumb', ({ props, ctx }) => {
  const items = Array.isArray(props.items) ? props.items.filter(i => i && typeof i.label === 'string') : [];
  return (
    <nav className="as-breadcrumb" aria-label="Breadcrumb" data-component="Breadcrumb">
      <ol>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i}>
              {last || !it.page ? <span aria-current={last ? 'page' : undefined}>{it.label}</span>
                : <a href={'#page=' + encodeURIComponent(it.page)} onClick={e => { e.preventDefault(); void ctx.act({ functionCall: { '@call': 'openPage', args: { page: it.page } } }); }}>{it.label}</a>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
});
