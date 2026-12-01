'use client';

import { useEffect, useId, useRef } from 'react';
import type { StageStyle } from '@/lib/funnel/stages';
import type { OpportunityItem } from './types';

type Props = {
  open: boolean;
  opportunity: OpportunityItem | null;
  stages: StageStyle[];
  currentStageId: string;
  onClose: () => void;
  onSelect: (stageId: string) => void;
};

export function MobileMoveStageSheet({
  open,
  opportunity,
  stages,
  currentStageId,
  onClose,
  onSelect,
}: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const name =
    opportunity?.contact?.company ||
    opportunity?.contact?.name ||
    opportunity?.title ||
    'Deal';

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !opportunity) return null;

  return (
    <div className="mobile-more-root mobile-move-root" role="presentation">
      <button
        type="button"
        className="mobile-more-backdrop"
        aria-label="Fechar"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className="mobile-more-sheet mobile-move-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="mobile-more-handle" aria-hidden />
        <div className="mobile-more-header">
          <div>
            <h2 id={titleId} className="mobile-more-title">
              Mover deal
            </h2>
            <p className="mobile-move-subtitle">{name}</p>
          </div>
          <button type="button" className="mobile-more-close" onClick={onClose}>
            Fechar
          </button>
        </div>
        <div className="mobile-move-list" role="listbox" aria-label="Estágios">
          {stages.map((stage) => {
            const selected = stage.id === currentStageId;
            return (
              <button
                key={stage.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`mobile-move-option${selected ? ' current' : ''}`}
                style={{ borderLeftColor: stage.color }}
                disabled={selected}
                onClick={() => onSelect(stage.id)}
              >
                <span className="mobile-move-option-label">{stage.label}</span>
                {selected ? (
                  <span className="mobile-move-option-badge">Atual</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
