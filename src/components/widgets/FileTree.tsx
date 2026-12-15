/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-widgets/FileTree: the files of the rows at
// `reads` as a tree over <agentspaces-tree>, the WAI-ARIA tree element of this package. Folders come from each row's
// `path` (SharedFile version 2), else its name. A file carries a badge when an agent holds it (the WorkingOn rows at
// `working`), when an agent wrote it, and when it is new or changed since this person looked: the marks stay in the
// browser (local storage), and a browser's first look marks what is there as seen. Upload by the Upload button or by a
// drop on the tree (a drop on a folder lands under its path); download by the file's link. A file's context menu (a
// right press, Shift+F10 or the ContextMenu key) offers Ask about (attaches it to the Chat named by `chat`), Download,
// Share (the file.share action, and the link copied), Rename (file.rename with the new name) and Remove (file.remove,
// after a confirmation); the host applies the three actions. Choosing a file opens it in the FilePreview named by
// `preview`. FileShare draws through it as a flat list, with its notice and its attestation box.
//
// The tree draws from a chunk of its own (../../files/tree-view), loaded the first time a page draws a FileTree or a
// FileShare, or ahead by a page that calls loadFileTree; until it arrives the tree's place shows a loading status.
import { define, type Ctx } from '../../renderer/implementation';
import type { FileTreeProps } from '../../generated/props';
import { lazyModule } from '../../renderer/lazy';
import { Pending } from '../../viz/deprecated/load';

/** What a tree takes from its properties; FileShare maps its own onto these. */
export interface TreeOptions {
  reads?: string; working?: string; label?: string; upload?: boolean; preview?: string; chat?: string; actions?: unknown[]; badges?: unknown[];
  agents?: unknown[]; flat?: boolean; accept?: unknown[]; maxBytes?: number; notice?: string; attest?: string; multiple?: boolean;
}

const tree = lazyModule(() => import('../../files/tree-view'));

/** Loads the tree's drawing ahead; resolves at once when it is loaded. */
export const loadFileTree = tree.load;

/** The files of the rows at `reads` as a tree, once its chunk loads (../../files/tree-view has the drawing). */
export function FileTreeView({ o, ctx }: { o: TreeOptions; ctx: Ctx }) {
  const { views, failed } = tree.use();
  return views ? <views.FileTreeView o={o} ctx={ctx} /> : <Pending component="FileTree" what="files" failed={failed} />;
}

export const FileTree = define<FileTreeProps>('FileTree', ({ props, ctx }) => <FileTreeView o={props as TreeOptions} ctx={ctx} />);
