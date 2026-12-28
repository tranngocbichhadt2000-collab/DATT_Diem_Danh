import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { Button } from './Button.jsx';
import { fieldErrors } from './Field.jsx';
import { FormError, Modal } from './Modal.jsx';

// A dialog with one form. children receives { fieldName: message } after a rejected save.
export function FormModal({
  title,
  save,
  refresh,
  onSaved,
  onClose,
  children,
  submitLabel = 'Lưu',
}) {
  const formId = useId();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: refresh });
      onSaved(result);
    },
  });
  const errors = fieldErrors(mutation.error);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" form={formId} busy={mutation.isPending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        {children(errors)}
        {Object.keys(errors).length === 0 && <FormError error={mutation.error} />}
      </form>
    </Modal>
  );
}

// Runs a request, refreshes lists and reports the outcome.
export function useAction({ run, refresh, onDone }) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result, input) => {
      client.invalidateQueries({ queryKey: refresh });
      onDone?.(result, input);
    },
  });
}
