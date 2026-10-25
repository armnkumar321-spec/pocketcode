import { useMemo, useState } from 'react';
import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import type { FileRecord } from '../../data/db';
import { filesRepo } from '../../data/filesRepo';
import type { RepoError } from '../../data/results';
import { buildTree, visibleRows, type TreeNode } from '../../data/tree';
import { useLongPress } from '../../lib/useLongPress';
import { FormSheet } from '../../ui/FormSheet';
import { inputClass } from '../../ui/styles';
import {
  ChevronIcon,
  FileIcon,
  FilePlusIcon,
  FolderIcon,
  FolderPlusIcon,
  MoreIcon,
} from '../../ui/icons';
import { IconButton } from '../../ui/IconButton';
import { Menu } from '../../ui/Menu';
import { editorSession } from './editorSession';

type SheetState =
  | { mode: 'newFile' | 'newFolder'; parent: FileRecord | null }
  | { mode: 'rename'; target: FileRecord }
  | null;

/** Explorer: tree with indent guides, create / rename / delete (with undo), tap to open. */
export function FilesPanel({
  projectId,
  files,
  activeId,
  onOpen,
  onDeleted,
}: {
  projectId: string;
  files: FileRecord[];
  activeId: string | undefined;
  onOpen: (fileId: string) => void;
  /** Called with every removed id, so the screen can move off a deleted file. */
  onDeleted: (ids: string[]) => void;
}) {
  const t = useT();
  const toast = useUiStore((s) => s.toast);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [sheet, setSheet] = useState<SheetState>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<RepoError | null>(null);
  const rows = useMemo(() => visibleRows(buildTree(files), collapsed), [files, collapsed]);

  const openSheet = (next: NonNullable<SheetState>) => {
    setSheet(next);
    setName(next.mode === 'rename' ? next.target.name : '');
    setError(null);
  };

  const submit = async () => {
    if (!sheet) return;
    const res =
      sheet.mode === 'rename'
        ? await filesRepo.rename(sheet.target.id, name)
        : sheet.mode === 'newFile'
          ? await filesRepo.createFile(projectId, sheet.parent?.id ?? null, name)
          : await filesRepo.createFolder(projectId, sheet.parent?.id ?? null, name);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSheet(null);
    if (sheet.mode === 'newFile') onOpen(res.value.id);
    if (sheet.mode !== 'rename' && sheet.parent) {
      const parentId = sheet.parent.id;
      setCollapsed((c) => {
        const next = new Set(c);
        next.delete(parentId);
        return next;
      });
    }
  };

  const remove = async (file: FileRecord) => {
    // Unsaved keystrokes of the open file go to disk first, so Undo brings back all of them.
    await editorSession.autosaver.flush();
    const res = await filesRepo.remove(file.id);
    if (!res.ok) return;
    const ids = res.value;
    for (const id of ids) editorSession.forget(id);
    onDeleted(ids);
    toast({
      message: t('files.deleted', { name: file.name }),
      action: { label: t('common.undo'), run: () => void filesRepo.restore(ids) },
    });
  };

  const toggle = (id: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sheetTitle =
    sheet?.mode === 'rename'
      ? t('files.renameTitle')
      : sheet?.mode === 'newFolder'
        ? t('files.newFolder')
        : t('files.newFile');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line pl-4 pr-1">
        <h2 className="flex-1 text-sm font-semibold">{t('files.title')}</h2>
        <IconButton
          label={t('files.newFile')}
          onClick={() => openSheet({ mode: 'newFile', parent: null })}
        >
          <FilePlusIcon />
        </IconButton>
        <IconButton
          label={t('files.newFolder')}
          onClick={() => openSheet({ mode: 'newFolder', parent: null })}
        >
          <FolderPlusIcon />
        </IconButton>
      </div>
      {rows.length === 0 ? (
        <p className="p-4 text-sm text-muted">{t('files.empty')}</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto py-1" data-testid="file-tree">
          {rows.map((node) => (
            <FileRow
              key={node.file.id}
              node={node}
              active={node.file.id === activeId}
              expanded={!collapsed.has(node.file.id)}
              onActivate={() =>
                node.file.kind === 'folder' ? toggle(node.file.id) : onOpen(node.file.id)
              }
              onNewFile={() => openSheet({ mode: 'newFile', parent: node.file })}
              onNewFolder={() => openSheet({ mode: 'newFolder', parent: node.file })}
              onRename={() => openSheet({ mode: 'rename', target: node.file })}
              onDelete={() => void remove(node.file)}
            />
          ))}
        </ul>
      )}

      <FormSheet
        open={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        title={sheetTitle}
        {...(sheet && sheet.mode !== 'rename' && sheet.parent
          ? { description: t('files.newIn', { folder: sheet.parent.name }) }
          : {})}
        submitLabel={sheet?.mode === 'rename' ? t('common.rename') : t('common.create')}
        onSubmit={() => void submit()}
        error={error ? t(`error.${error}`) : null}
      >
        <label className="flex flex-col gap-1 text-sm">
          {t('files.nameLabel')}
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={sheet?.mode === 'newFolder' ? 'lib' : 'main.cpp'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={`${inputClass} font-mono`}
            aria-invalid={error ? true : undefined}
          />
        </label>
      </FormSheet>
    </div>
  );
}

function FileRow({
  node,
  active,
  expanded,
  onActivate,
  onNewFile,
  onNewFolder,
  onRename,
  onDelete,
}: {
  node: TreeNode;
  active: boolean;
  expanded: boolean;
  onActivate: () => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));
  const { file, depth } = node;
  const folder = file.kind === 'folder';

  return (
    <li className={`relative flex items-center pr-1 ${active ? 'bg-surface-2' : ''}`}>
      {/* Indent guides */}
      {Array.from({ length: depth }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute inset-y-0 border-l border-line"
          style={{ left: `${1.1 + i * 1}rem` }}
        />
      ))}
      <button
        type="button"
        onClick={onActivate}
        {...longPress}
        aria-expanded={folder ? expanded : undefined}
        aria-current={active ? 'true' : undefined}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm"
        style={{ paddingLeft: `${0.75 + depth * 1}rem` }}
        data-testid="tree-item"
      >
        {folder ? (
          <ChevronIcon
            width={16}
            height={16}
            className={`shrink-0 text-muted transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
        ) : (
          <span className="w-4 shrink-0" />
        )}
        {folder ? (
          <FolderIcon width={18} height={18} className="shrink-0 text-accent" />
        ) : (
          <FileIcon width={18} height={18} className="shrink-0 text-muted" />
        )}
        <span className="truncate font-mono">{file.name}</span>
      </button>
      <Menu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        trigger={
          <IconButton label={t('files.menu', { name: file.name })}>
            <MoreIcon />
          </IconButton>
        }
        items={[
          ...(folder
            ? [
                { label: t('files.newFile'), onSelect: onNewFile },
                { label: t('files.newFolder'), onSelect: onNewFolder },
              ]
            : []),
          { label: t('common.rename'), onSelect: onRename },
          { label: t('common.delete'), onSelect: onDelete, danger: true },
        ]}
      />
    </li>
  );
}
