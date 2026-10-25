import { useRef, type ReactNode } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
}

/** Radix dropdown with 44 px rows. `trigger` must be a single focusable element. */
export function Menu({
  trigger,
  items,
  open,
  onOpenChange,
  align = 'end',
  restoreFocus = true,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'end';
  /** false when items move focus themselves (e.g. into the editor or its search box). */
  restoreFocus?: boolean;
}) {
  // Actions run after the menu has closed: while it is open its focus trap would undo any focus
  // an action moves elsewhere (the editor, its search box, a sheet).
  const pending = useRef<(() => void) | null>(null);
  const select = (item: MenuItem) => () => {
    pending.current = item.onSelect;
  };
  return (
    <DropdownMenu.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(e: Event) => {
            if (!restoreFocus) e.preventDefault();
            const action = pending.current;
            pending.current = null;
            action?.();
          }}
          className="z-50 min-w-48 rounded-xl border border-line bg-surface p-1 text-fg shadow-xl"
        >
          {items.map((item) =>
            item.checked === undefined ? (
              <DropdownMenu.Item
                key={item.label}
                disabled={item.disabled ?? false}
                onSelect={select(item)}
                className={`flex h-11 cursor-default select-none items-center rounded-lg px-3 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 ${
                  item.danger ? 'text-danger' : ''
                }`}
              >
                {item.label}
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.CheckboxItem
                key={item.label}
                checked={item.checked}
                onSelect={select(item)}
                className="flex h-11 cursor-default select-none items-center justify-between gap-4 rounded-lg px-3 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
                {item.label}
                <span aria-hidden className="text-accent">
                  {item.checked ? '✓' : ''}
                </span>
              </DropdownMenu.CheckboxItem>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
