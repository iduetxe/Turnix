import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { controlClassName } from './controlClasses';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Área de texto nativa con el estilo de Turnix. Acepta las props de `<textarea>` y reenvía `ref`. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} className={controlClassName('min-h-24 py-2', className)} {...props} />;
});
