import { forwardRef, type InputHTMLAttributes } from 'react';
import { controlClassName } from './controlClasses';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** Campo de texto nativo con el estilo de Turnix. Acepta las props de `<input>` y reenvía `ref`. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={controlClassName('h-10', className)} {...props} />;
});
