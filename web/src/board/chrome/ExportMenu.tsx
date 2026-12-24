import { Download, FileImage, FileText, FileType } from 'lucide-react';
import { useState } from 'react';
import { Dropdown, MenuItem } from '../../ui/Dropdown';
import { useBoard } from '../BoardContext';
import { exportBoard, exportErrorMessage, fileNameFor, type ExportFormat } from '../export/download';

const FORMATS: Array<{ format: ExportFormat; label: string; icon: typeof FileImage }> = [
  { format: 'png', label: 'PNG image', icon: FileImage },
  { format: 'svg', label: 'SVG vector', icon: FileType },
  { format: 'pdf', label: 'PDF document', icon: FileText },
];

export function ExportMenu() {
  const { board, session, notices } = useBoard();
  const [busy, setBusy] = useState(false);

  const run = async (format: ExportFormat) => {
    setBusy(true);
    try {
      session.store.flush();
      const exported = await exportBoard(session.store.getSnapshot(), format, fileNameFor(board.title));
      if (!exported) notices.show({ tone: 'info', message: 'The board is empty: add something before exporting.' });
    } catch (error) {
      notices.show({ tone: 'error', message: `Export to ${format.toUpperCase()} failed: ${exportErrorMessage(error)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dropdown
      trigger={({ open, toggle }) => (
        <button type="button" className="icon-btn" aria-label="Export board" title="Export" aria-expanded={open} disabled={busy} onClick={toggle}>
          <Download size={18} />
        </button>
      )}
    >
      {(close) =>
        FORMATS.map(({ format, label, icon: Icon }) => (
          <MenuItem
            key={format}
            icon={<Icon size={16} />}
            label={label}
            onSelect={() => {
              close();
              void run(format);
            }}
          />
        ))
      }
    </Dropdown>
  );
}
