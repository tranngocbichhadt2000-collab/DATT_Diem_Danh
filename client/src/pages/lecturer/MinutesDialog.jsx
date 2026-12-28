import { useState } from 'react';
import { Input } from '../../components/Field.jsx';
import { FormModal } from '../../components/FormModal.jsx';

// Asks for whole minutes. fields: [{ name, label, hint, initial, min }]
export function MinutesDialog({ title, submitLabel, fields, save, refresh, onSaved, onClose }) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map(({ name, initial }) => [name, String(initial)])),
  );
  return (
    <FormModal
      title={title}
      submitLabel={submitLabel}
      save={() =>
        save(Object.fromEntries(fields.map(({ name }) => [name, Number(values[name] || NaN)])))
      }
      refresh={refresh}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(errors) =>
        fields.map(({ name, label, hint, min }) => (
          <Input
            key={name}
            label={label}
            hint={hint}
            error={errors[name]}
            type="number"
            inputMode="numeric"
            min={min}
            max={180}
            required
            value={values[name]}
            onChange={(event) => setValues({ ...values, [name]: event.target.value })}
          />
        ))
      }
    </FormModal>
  );
}
