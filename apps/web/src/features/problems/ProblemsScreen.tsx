import { useT } from '../../app/prefs';
import { EmptyState } from '../../ui/EmptyState';
import { ScreenHeader } from '../../ui/ScreenHeader';

/** Placeholder until Stage 4 (problems, submissions, verdicts). */
export function ProblemsScreen() {
  const t = useT();
  return (
    <>
      <ScreenHeader title={t('problems.title')} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState title={t('problems.title')} body={t('problems.soon')} />
      </main>
    </>
  );
}
