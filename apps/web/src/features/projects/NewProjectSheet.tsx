import { useState } from 'react';
import { useNavigate } from 'react-router';
import { LANGUAGES, isLanguageId, type LanguageId } from '@pocketcode/shared';
import { useT } from '../../app/prefs';
import { projectsRepo } from '../../data/projectsRepo';
import type { RepoError } from '../../data/results';
import { FormSheet } from '../../ui/FormSheet';
import { inputClass } from '../../ui/styles';

/** Create a project (name + language) and jump straight into its starter file. */
export function NewProjectSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [languageId, setLanguageId] = useState<LanguageId>('cpp17');
  const [error, setError] = useState<RepoError | null>(null);

  // Fresh form each time it opens, also when it mounts already open (Home loads it lazily).
  // Adjusted during render when `open` changes (React's pattern for state that follows a prop).
  const [shownOpen, setShownOpen] = useState(false);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setName(t('projects.defaultName'));
      setError(null);
    }
  }

  const submit = async () => {
    const res = await projectsRepo.create({ name, languageId });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onOpenChange(false);
    navigate(`/projects/${res.value.project.id}/files/${res.value.file.id}`);
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('projects.new')}
      submitLabel={t('common.create')}
      onSubmit={() => void submit()}
      error={error ? t(`error.${error}`) : null}
    >
      <label className="flex flex-col gap-1 text-sm">
        {t('projects.nameLabel')}
        <input
          autoFocus
          value={name}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          aria-invalid={error ? true : undefined}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t('projects.languageLabel')}
        <select
          value={languageId}
          onChange={(e) => isLanguageId(e.target.value) && setLanguageId(e.target.value)}
          className={inputClass}
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.displayName}
            </option>
          ))}
        </select>
      </label>
    </FormSheet>
  );
}
