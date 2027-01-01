import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Estilo del botón (por defecto `primary`). */
  variant?: ButtonVariant;
  /** Tamaño del botón (por defecto `md`). */
  size?: ButtonSize;
};

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-2 rounded-xl border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'border-abyss bg-abyss text-white hover:bg-abyss/90',
  secondary: 'border-turnix-blue-border bg-turnix-blue text-abyss hover:bg-turnix-blue-hover',
  outline: 'border-control-border bg-white text-abyss hover:bg-neutral-gray',
  danger: 'border-danger bg-danger text-white hover:bg-danger/90',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-base',
};

/**
 * Botón de Turnix. Acepta las props nativas de `<button>` y reenvía `ref`. Por defecto es
 * `type="button"`: solo envía un formulario si se pide `type="submit"`.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', type = 'button', className, ...props },
  ref,
) {
  const classes = [BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className]
    .filter(Boolean)
    .join(' ');

  return <button ref={ref} type={type} className={classes} {...props} />;
});
