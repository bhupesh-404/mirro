import { LayoutTemplate, Route, Users } from 'lucide-react';
import { Dropdown, MenuItem } from '../../ui/Dropdown';
import type { BoardActions } from '../useBoardActions';

export function TemplateMenu({ actions }: { actions: BoardActions }) {
  return (
    <Dropdown
      placement="right"
      trigger={({ open, toggle }) => (
        <button type="button" className="icon-btn" aria-label="Insert template" title="Templates" aria-expanded={open} onClick={toggle}>
          <LayoutTemplate size={18} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            icon={<Users size={16} />}
            label="Retrospective"
            onSelect={() => {
              actions.insertTemplate('retro');
              close();
            }}
          />
          <MenuItem
            icon={<Route size={16} />}
            label="User journey"
            onSelect={() => {
              actions.insertTemplate('journey');
              close();
            }}
          />
        </>
      )}
    </Dropdown>
  );
}
