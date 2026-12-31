import { useId, type ReactNode } from 'react';
import { Field, type FieldControlProps } from '@/components/Field';

export type ControlStateLabels = {
  title: string;
  normal: string;
  hint: string;
  hintText: string;
  error: string;
  errorText: string;
  required: string;
  disabled: string;
};

/** Props que recibe el control de cada estado: las de `Field` y, en su caso, `disabled`. */
export type ControlStateProps = FieldControlProps & { disabled?: boolean };

type ControlStatesProps = {
  labels: ControlStateLabels;
  /** Pinta el control (`Input`, `Select` o `Textarea`) con las props del estado. */
  renderControl: (control: ControlStateProps) => ReactNode;
};

/** Un control de formulario en sus estados normal, con ayuda, con error, obligatorio y deshabilitado. */
export function ControlStates({ labels, renderControl }: ControlStatesProps) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h2 id={titleId} className="text-xl font-semibold">
        {labels.title}
      </h2>
      <div className="grid gap-4 rounded-xl border border-control-border bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={labels.normal}>{(control) => renderControl(control)}</Field>
        <Field label={labels.hint} hint={labels.hintText}>
          {(control) => renderControl(control)}
        </Field>
        <Field label={labels.error} error={labels.errorText}>
          {(control) => renderControl(control)}
        </Field>
        <Field label={labels.required} required>
          {(control) => renderControl(control)}
        </Field>
        <Field label={labels.disabled}>
          {(control) => renderControl({ ...control, disabled: true })}
        </Field>
      </div>
    </section>
  );
}
