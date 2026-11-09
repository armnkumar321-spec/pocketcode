import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { ProblemsListScreen } from './ProblemsListScreen';

/** The list's own lazy chunk: no Markdown, no editor (those belong to the problem page). */
export function ProblemsListRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <ProblemsListScreen />
    </QueryClientProvider>
  );
}
