import { NavLink } from 'react-router';
import type { MessageKey } from '../i18n';
import { FolderIcon, HomeIcon, PuzzleIcon, SettingsIcon } from '../ui/icons';
import { useT } from './prefs';

const ITEMS: { to: string; label: MessageKey; Icon: typeof HomeIcon; end?: boolean }[] = [
  { to: '/', label: 'nav.home', Icon: HomeIcon, end: true },
  { to: '/projects', label: 'nav.projects', Icon: FolderIcon },
  { to: '/problems', label: 'nav.problems', Icon: PuzzleIcon },
  { to: '/settings', label: 'nav.settings', Icon: SettingsIcon },
];

const itemClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium ${
    isActive ? 'text-accent' : 'text-muted hover:text-fg'
  }`;

/** Phones (< 600 px): bottom navigation, hidden in the editor (Blueprint §12). */
export function BottomNav() {
  const t = useT();
  return (
    <nav
      aria-label={t('nav.main')}
      className="bottom-nav safe-bottom z-[var(--z-nav)] shrink-0 border-t border-line bg-surface"
    >
      <ul className="grid grid-cols-4">
        {ITEMS.map(({ to, label, Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end ?? false} className={(s) => `${itemClass(s)} h-14`}>
              <Icon />
              {t(label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Tablets and up: a left rail. */
export function Rail() {
  const t = useT();
  return (
    <nav
      aria-label={t('nav.main')}
      className="safe-top z-[var(--z-nav)] w-20 shrink-0 border-r border-line bg-surface"
    >
      <ul className="flex flex-col gap-1 p-1 pt-2">
        {ITEMS.map(({ to, label, Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end ?? false} className={(s) => `${itemClass(s)} h-16`}>
              <Icon />
              {t(label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
