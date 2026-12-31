import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Props que `Field` entrega a su control para asociarlo a la etiqueta, la ayuda y el error. */
export type FieldControlProps = {
  id: string;
  required?: boolean;
  'aria-invalid'?: 'true';
  'aria-describedby'?: string;
};

export type FieldProps = {
  /** Etiqueta visible del control (ya traducida). */
  label: string;
  /** Texto de ayuda (ya traducido). */
  hint?: string;
  /** Mensaje de error (ya traducido). Marca el control como inválido. */
  error?: string;
  /** Control obligatorio: la etiqueta lo indica con texto y el control recibe `required`. */
  required?: boolean;
  /** Pinta el control con las props de asociación (`<Input {...control} />`). */
  children: (control: FieldControlProps) => ReactNode;
};

/**
 * Etiqueta, ayuda y error de un control de formulario. El error se enlaza por
 * `aria-describedby` y no usa `role="alert"`: el aviso global al enviar es del formulario.
 */
export function Field({ label, hint, error, required = false, children }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasError = error !== undefined && error !== '';
  const hasHint = hint !== undefined && hint !== '';
  const describedBy = [hasHint ? hintId : null, hasError ? errorId : null]
    .filter((value) => value !== null)
    .join(' ');

  const control: FieldControlProps = { id };
  if (required) {
    control.required = true;
  }
  if (hasError) {
    control['aria-invalid'] = 'true';
  }
  if (describedBy !== '') {
    control['aria-describedby'] = describedBy;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-abyss">
        {label}
        {required ? (
          <>
            {' '}
            <span className="font-normal text-muted-ink">({t('form.required')})</span>
          </>
        ) : null}
      </label>
      {children(control)}
      {hasHint ? (
        <p id={hintId} className="text-sm text-muted-ink">
          {hint}
        </p>
      ) : null}
      {hasError ? (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
