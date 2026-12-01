'use client';

import { useEffect, useRef } from 'react';
import type { StageStyle } from '@/lib/funnel/stages';
import { formatBRL } from '@/lib/funnel/stages';
import type { OpportunityItem } from './types';

type Props = {
  stages: StageStyle[];
  activeStageId: string;
  byStage: Map<string, OpportunityItem[]>;
  onSelect: (stageId: string) => void;
};

export function MobileStageRail({ stages, activeStageId, byStage, onSelect }: Props) {
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const active = rail.querySelector<HTMLElement>('.mobile-stage-pill.active');
    active?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeStageId]);

  return (
    <div className="mobile-stage-rail-wrap">
      <div
        ref={railRef}
        className="mobile-stage-rail"
        role="tablist"
        aria-label="Estágios do funil"
      >
        {stages.map((stage) => {
          const opps = byStage.get(stage.id) ?? [];
          const total = opps.reduce((s, o) => s + Number(o.value ?? 0), 0);
          const active = stage.id === activeStageId;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mobile-stage-pill${active ? ' active' : ''}`}
              style={
                active
                  ? {
                      borderColor: stage.color,
                      background: stage.bg,
                      color: stage.text,
                    }
                  : undefined
              }
              onClick={() => onSelect(stage.id)}
            >
              <span className="mobile-stage-pill-name">{stage.label}</span>
              <span className="mobile-stage-pill-meta">
                <span className="mobile-stage-pill-count">{opps.length}</span>
                {total > 0 ? (
                  <span className="mobile-stage-pill-value">{formatBRL(total)}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mobile-stage-swipe-hint">Deslize a tela para mudar de etapa</p>
    </div>
  );
}
