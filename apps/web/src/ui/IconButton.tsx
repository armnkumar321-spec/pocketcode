import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name; icons themselves are aria-hidden. */
  label: string;
  children: ReactNode;
}

/** 44×44 px touch target (Blueprint §2). */
export const IconButton = forwardRef<HTMLButtonElement, Props>(function IconButton(
  { label, children, className = '', type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2 active:bg-line disabled:opacity-50 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});
