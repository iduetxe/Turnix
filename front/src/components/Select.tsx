import { forwardRef, type SelectHTMLAttributes } from 'react';
import { controlClassName } from './controlClasses';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/**
 * Selector nativo con el estilo de Turnix (en móvil abre el selector del sistema). Acepta las
 * props de `<select>` y reenvía `ref`.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, ...props },
  ref,
) {
  return <select ref={ref} className={controlClassName('h-10 pr-8', className)} {...props} />;
});
