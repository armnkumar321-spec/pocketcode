import { Link } from 'react-router';
import { useT } from '../../app/prefs';
import type { FileRecord } from '../../data/db';
import { CloseIcon } from '../../ui/icons';

/** Horizontal chip strip of open files under the top bar (Blueprint §11). */
export function FileTabs({
  projectId,
  files,
  activeId,
  onClose,
}: {
  projectId: string;
  files: FileRecord[];
  activeId: string | undefined;
  onClose: (fileId: string) => void;
}) {
  const t = useT();
  if (files.length === 0) return null;
  return (
    <nav aria-label={t('editor.tabs')} className="shrink-0 border-b border-line bg-surface">
      <ul className="no-scrollbar flex gap-1 overflow-x-auto px-1 py-1">
        {files.map((f) => {
          const active = f.id === activeId;
          return (
            <li
              key={f.id}
              className={`flex shrink-0 items-center rounded-full border ${active ? 'border-accent bg-surface-2' : 'border-line'}`}
            >
              <Link
                to={`/projects/${projectId}/files/${f.id}`}
                replace
                aria-current={active ? 'page' : undefined}
                className={`flex h-9 max-w-44 items-center truncate pl-3 font-mono text-[13px] ${active ? 'text-fg' : 'text-muted'}`}
                data-testid="file-tab"
              >
                <span className="truncate">{f.name}</span>
              </Link>
              <button
                type="button"
                aria-label={t('editor.closeTab', { name: f.name })}
                onClick={() => onClose(f.id)}
                className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-fg"
              >
                <CloseIcon width={14} height={14} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
