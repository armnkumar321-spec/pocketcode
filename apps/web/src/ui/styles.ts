type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonVariant = Variant;

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg',
  secondary: 'border border-line bg-surface-2 text-fg',
  ghost: 'text-accent',
  danger: 'bg-danger text-white',
};

/** Button look, also for links (navigation must stay a link, never a link inside a button). */
export function buttonClass(variant: Variant = 'primary', extra = ''): string {
  return `inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold disabled:opacity-60 ${VARIANTS[variant]} ${extra}`;
}

export const inputClass =
  'h-11 w-full rounded-lg border border-line bg-surface-2 px-3 text-base text-fg outline-offset-2 focus:outline-2 focus:outline-accent';

/** A link that stands on its own (not inside a sentence): a 44 px touch target (Blueprint §11). */
export const standaloneLink = 'inline-flex min-h-11 items-center';
