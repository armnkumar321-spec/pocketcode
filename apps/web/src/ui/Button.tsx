import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { buttonClass, type ButtonVariant } from './styles';

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }
>(function Button({ variant = 'primary', className = '', type = 'button', ...rest }, ref) {
  return <button ref={ref} type={type} className={buttonClass(variant, className)} {...rest} />;
});
