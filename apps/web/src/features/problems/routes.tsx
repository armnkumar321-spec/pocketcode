import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../data/queryClient';
import { ProblemScreen } from './ProblemScreen';

/** The problem page's lazy chunk: TanStack Query, Markdown and the editor. */
export function ProblemRoute() {
  return (
    <QueryClientProvider client={queryClient}>
      <ProblemScreen />
    </QueryClientProvider>
  );
}
