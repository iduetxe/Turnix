/**
 * Clases comunes de los controles de formulario (`Input`, `Select`, `Textarea`): borde accesible
 * (3:1), anillo de foco sólido, borde de error con `aria-invalid="true"` y aspecto atenuado al
 * deshabilitarse (design D2 y D4).
 */
export const CONTROL_CLASSES =
  'block w-full rounded-xl border border-control-border bg-white px-3 text-base text-abyss placeholder:text-muted-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2 aria-invalid:border-danger-border disabled:cursor-not-allowed disabled:bg-neutral-gray disabled:opacity-60';

/** Une las clases comunes con las que añade quien usa el control. */
export function controlClassName(extra: string, className: string | undefined): string {
  return [CONTROL_CLASSES, extra, className].filter(Boolean).join(' ');
}
