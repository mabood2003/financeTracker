import { useApp } from '../lib/app.jsx';
import { formatDate } from '../lib/dates.js';
import TransactionForm from './TransactionForm.jsx';
import { Modal, useToast } from './ui.jsx';

export default function TransactionModal({ open, onClose, initial }) {
  const toast = useToast();
  const { fmt } = useApp();
  return (
    <Modal open={open} onClose={onClose} title="Add transaction" subtitle="The form stays open after saving so you can add several in a row." size="lg">
      {open && (
        <TransactionForm
          initial={initial}
          layout="modal"
          onCancel={onClose}
          onSaved={(t) => toast(`Added ${t.description} · ${fmt(t.amount)} on ${formatDate(t.date)}`)}
        />
      )}
    </Modal>
  );
}
