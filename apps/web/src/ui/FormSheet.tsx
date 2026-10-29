import { useId, type FormEvent, type ReactNode } from 'react';
import { Drawer } from 'vaul';
import { useT } from '../app/prefs';
import { Button } from './Button';
import type { ButtonVariant } from './styles';

/** A bottom sheet holding a small form (create/rename). Submitting with Enter works. */
export function FormSheet({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  submitVariant = 'primary',
  busy = false,
  onSubmit,
  error,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  submitVariant?: ButtonVariant;
  busy?: boolean;
  onSubmit: () => void;
  error?: string | null;
  children: ReactNode;
}) {
  const t = useT();
  const errorId = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    // autoFocus: let Radix move focus into the form. Vaul disables that by default, and a bare
    // `autoFocus` input loses to the focus trap of a sheet underneath (e.g. the files drawer).
    <Drawer.Root open={open} onOpenChange={onOpenChange} autoFocus>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-lg flex-col rounded-t-[var(--radius-sheet)] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] text-fg outline-none"
        >
          <Drawer.Handle className="mx-auto my-2 !h-1.5 !w-10 rounded-full !bg-line" />
          <form
            onSubmit={submit}
            className="flex flex-col gap-3 px-4 pb-4"
            aria-describedby={error ? errorId : undefined}
          >
            <Drawer.Title className="text-base font-semibold">{title}</Drawer.Title>
            {description ? (
              <Drawer.Description className="text-sm text-muted">{description}</Drawer.Description>
            ) : null}
            {children}
            {error ? (
              <p id={errorId} role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant={submitVariant} disabled={busy}>
                {submitLabel}
              </Button>
            </div>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
