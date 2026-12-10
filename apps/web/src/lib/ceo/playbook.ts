import type { FunnelStageConfig } from '@/lib/funnel/stage-config';
import { DEFAULT_COLUMNS } from '@ceo-brain/shared';
import { isLostStage, isWonStage } from './stage-utils';

export type StagePlaybookEntry = {
  proximoMovimento: string;
  tipoCompromisso: string;
  prazo: string;
};

const DEFAULT_PLAYBOOK: Record<string, StagePlaybookEntry> = {
  LEADS: { proximoMovimento: 'Validar necessidade, orçamento e prazo de decisão', tipoCompromisso: 'Ligação', prazo: '48h' },
  QUALIFICADO: { proximoMovimento: 'Confirmar quem decide e agendar uma conversa sobre o problema', tipoCompromisso: 'Reunião', prazo: '3 dias' },
  REUNIÃO: { proximoMovimento: 'Validar o escopo antes de enviar a proposta', tipoCompromisso: 'Proposta', prazo: '3 dias úteis' },
  REUNIAO: { proximoMovimento: 'Validar o escopo antes de enviar a proposta', tipoCompromisso: 'Proposta', prazo: '3 dias úteis' },
  PROPOSTA_ENVIADA: { proximoMovimento: 'Confirmar recebimento e pedir uma data para a decisão', tipoCompromisso: 'Retorno', prazo: '2 dias' },
  PROPOSTA: { proximoMovimento: 'Confirmar recebimento e pedir uma data para a decisão', tipoCompromisso: 'Retorno', prazo: '2 dias' },
  NEGOCIAÇÃO: { proximoMovimento: 'Resolver a pendência que impede a aprovação das condições', tipoCompromisso: 'Reunião', prazo: 'Esta semana' },
  NEGOCIACAO: { proximoMovimento: 'Resolver a pendência que impede a aprovação das condições', tipoCompromisso: 'Reunião', prazo: 'Esta semana' },
  FECHAMENTO: { proximoMovimento: 'Confirmar responsável e prazo para assinar o contrato', tipoCompromisso: 'Reunião', prazo: '48h' },
  GANHO: { proximoMovimento: 'Alinhar o início da entrega com o cliente', tipoCompromisso: '—', prazo: 'Imediato' },
  PERDIDO: { proximoMovimento: 'Registrar o motivo confirmado da perda, se conhecido', tipoCompromisso: '—', prazo: '24h' },
};

function defaultHint(stageId: string): string {
  return DEFAULT_COLUMNS.find((c) => c.id === stageId)?.hint ?? 'Valide a condição necessária antes de avançar';
}

export function getStagePlaybook(stageId: string, config: FunnelStageConfig[]): StagePlaybookEntry {
  const id = stageId.toUpperCase().replace(/\s+/g, '_');
  const direct = DEFAULT_PLAYBOOK[stageId] ?? DEFAULT_PLAYBOOK[id];
  if (direct) return direct;

  const hint = defaultHint(stageId);
  if (isWonStage(stageId, config)) return DEFAULT_PLAYBOOK.GANHO;
  if (isLostStage(stageId, config)) return DEFAULT_PLAYBOOK.PERDIDO;

  return {
    proximoMovimento: hint,
    tipoCompromisso: 'Compromisso',
    prazo: 'Esta semana',
  };
}

export function buildPlaybookSection(config: FunnelStageConfig[]): string {
  const stages = config.filter((s) => !s.hidden);
  const lines = stages.map((s) => {
    const pb = getStagePlaybook(s.id, config);
    return `• ${s.label} (prob ${s.prob}%): ${pb.proximoMovimento} → ${pb.tipoCompromisso} (${pb.prazo})`;
  });
  return lines.join('\n');
}
