import type { ReactNode } from 'react';

export function ScreenHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="safe-top shrink-0 border-b border-line bg-surface">
      <div className="flex h-14 items-center gap-2 px-4">
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        {actions}
      </div>
    </header>
  );
}
