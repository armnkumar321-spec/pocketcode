import type { ReactNode } from 'react';

export function EmptyState({
  title,
  body,
  action,
  heading = false,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  /** The screen's only heading (an error screen with no header): render the title as its h1. */
  heading?: boolean;
}) {
  const Title = heading ? 'h1' : 'p';
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-6 py-12 text-center">
      <Title className="text-base font-semibold">{title}</Title>
      {body ? <p className="text-sm text-muted">{body}</p> : null}
      {action}
    </div>
  );
}
