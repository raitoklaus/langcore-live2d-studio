import React from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import { createPortal } from 'react-dom';

interface PromptDialogProps {
  titleId: string;
  descriptionId?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

/** Keep the prompt and its next steps reachable on short screens and trap focus while copying. */
export function PromptDialog({ titleId, descriptionId, onClose, children, wide }: PromptDialogProps) {
  const ref = useModalDialog(true);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="studio-prompt"
      style={{ width: wide ? '560px' : '392px' }}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="hig-material-elevated p-4 flex flex-col gap-3 palette-enter">{children}</div>
    </dialog>,
    document.body
  );
}
