/** Usuario, @ y dominio, sin espacios. Es solo una ayuda de UX: Firebase y el back deciden. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

/** Indica si el texto (sin espacios alrededor) tiene forma de email. */
export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}
