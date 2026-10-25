import { useState } from 'react';
import { Link } from 'react-router';
import { getLanguage } from '@pocketcode/shared';
import { usePrefs, useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import type { ProjectRecord } from '../../data/db';
import { useLiveQuery } from '../../data/live';
import { projectsRepo } from '../../data/projectsRepo';
import type { RepoError } from '../../data/results';
import { relativeTime } from '../../i18n';
import { useLongPress } from '../../lib/useLongPress';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FormSheet } from '../../ui/FormSheet';
import { inputClass } from '../../ui/styles';
import { MoreIcon, PlusIcon } from '../../ui/icons';
import { IconButton } from '../../ui/IconButton';
import { Menu } from '../../ui/Menu';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { NewProjectSheet } from './NewProjectSheet';

export function ProjectsScreen() {
  const t = useT();
  const projects = useLiveQuery(() => projectsRepo.list(), []);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ProjectRecord | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<RepoError | null>(null);

  const startRename = (p: ProjectRecord) => {
    setRenaming(p);
    setName(p.name);
    setError(null);
  };
  const submitRename = async () => {
    if (!renaming) return;
    const res = await projectsRepo.rename(renaming.id, name);
    if (!res.ok) setError(res.error);
    else setRenaming(null);
  };

  return (
    <>
      <ScreenHeader title={t('projects.title')} />
      <main className="relative min-h-0 flex-1 overflow-y-auto">
        {projects && projects.length === 0 ? (
          <EmptyState
            title={t('projects.empty')}
            action={<Button onClick={() => setCreating(true)}>{t('projects.emptyAction')}</Button>}
          />
        ) : (
          <ul className="divide-y divide-line" data-testid="project-list">
            {projects?.map((p) => (
              <ProjectRow key={p.id} project={p} onRename={() => startRename(p)} />
            ))}
          </ul>
        )}
        {projects && projects.length > 0 ? (
          <div className="pointer-events-none sticky bottom-0 flex justify-end p-4">
            <Button className="pointer-events-auto shadow-lg" onClick={() => setCreating(true)}>
              <PlusIcon width={18} height={18} />
              {t('projects.new')}
            </Button>
          </div>
        ) : null}
      </main>

      <NewProjectSheet open={creating} onOpenChange={setCreating} />
      <FormSheet
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
        title={t('projects.renameTitle')}
        submitLabel={t('common.rename')}
        onSubmit={() => void submitRename()}
        error={error ? t(`error.${error}`) : null}
      >
        <label className="flex flex-col gap-1 text-sm">
          {t('projects.nameLabel')}
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </label>
      </FormSheet>
    </>
  );
}

function ProjectRow({ project, onRename }: { project: ProjectRecord; onRename: () => void }) {
  const t = useT();
  const { locale } = usePrefs();
  const toast = useUiStore((s) => s.toast);
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));

  const remove = async () => {
    const res = await projectsRepo.remove(project.id);
    if (!res.ok) return;
    toast({
      message: t('projects.deleted', { name: project.name }),
      action: { label: t('common.undo'), run: () => void projectsRepo.restore(project.id) },
    });
  };

  return (
    <li className="flex items-center pr-2">
      <Link
        to={`/projects/${project.id}`}
        {...longPress}
        className="flex min-h-16 min-w-0 flex-1 flex-col justify-center px-4 py-2"
        data-testid="project-row"
      >
        <span className="truncate font-medium">{project.name}</span>
        <span className="truncate text-xs text-muted">
          {getLanguage(project.defaultLanguage).displayName} ·{' '}
          {t('projects.edited', { time: relativeTime(locale, project.updatedAt) })}
        </span>
      </Link>
      <Menu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        trigger={
          <IconButton label={t('projects.menu', { name: project.name })}>
            <MoreIcon />
          </IconButton>
        }
        items={[
          { label: t('common.rename'), onSelect: onRename },
          { label: t('common.delete'), onSelect: () => void remove(), danger: true },
        ]}
      />
    </li>
  );
}
