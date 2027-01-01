/**
 * Iniciales de un nombre: la primera letra de sus dos primeras palabras, en mayúsculas
 * («Ana García» → «AG», «ana» → «A»). Un nombre vacío no tiene iniciales.
 */
export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase('es');
}
