import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { ProblemScreen } from './ProblemScreen';
import { ProblemsListScreen } from './ProblemsListScreen';

/** Lazy routes: the problem chunk carries TanStack Query, Markdown and the editor. */
export function ProblemsListRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <ProblemsListScreen />
    </QueryClientProvider>
  );
}

export function ProblemRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <ProblemScreen />
    </QueryClientProvider>
  );
}
