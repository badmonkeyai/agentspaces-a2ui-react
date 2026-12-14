/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Containment for a surface and for each component node. A component that throws while it renders, or in one of its
// hooks or effects, draws a short notice in its place. The notice names the component's id and type. Its siblings,
// the page's navigation and the other surfaces keep working (audit F2: one throwing Chart used to blank the page).
// A new version of the component's properties gets a fresh try, so an agent's corrected update draws again.
import { Component, createElement, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  /** The component's id, or the surface's id for a surface. */
  id: string;
  /** The component's type (its catalog name), or "surface". */
  type: string;
  /** When this changes after a fault, the boundary tries the children again. */
  resetKey?: unknown;
  /** Hears each fault, for the page's problem list. */
  onError?: (error: Error, id: string, type: string) => void;
  children?: ReactNode;
}

interface State { error: Error | null; resetKey: unknown }

/** The words of the fallback: what failed to draw, by type and id. */
export function faultText(type: string, id: string): string {
  return type === 'surface' ? `The surface ${id} could not be drawn.` : `The ${type} ${id} could not be drawn.`;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: State): Partial<State> | null {
    // a new version of the properties clears the fault and draws the children again
    if (props.resetKey !== state.resetKey) return { resetKey: props.resetKey, error: null };
    return null;
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    this.props.onError?.(error, this.props.id, this.props.type);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children ?? null;
    const { id, type } = this.props;
    return createElement('div', {
      className: type === 'surface' ? 'as-fault as-fault-surface' : 'as-fault',
      role: 'alert',
      'data-fault-id': id,
      'data-fault-type': type,
    }, faultText(type, id));
  }
}
