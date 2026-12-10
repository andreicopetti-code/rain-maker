'use server';

import { createClient } from '@/lib/supabase/server';
import { parseStageConfig } from '@/lib/funnel/stage-config';
import type { FunnelStageConfig } from '@/lib/funnel/stage-config';
import { getOrgPlanContext } from '@/lib/billing/org-plan-limits';
import { getSessionContext } from '@/lib/org/session-context';
import {
  buildFunnelContext,
  buildDealsParados,
  classifyDeals,
  calcHealthScore,
  buildSystemPrompt,
  buildBriefingPrompt,
  buildChallengePrompt,
  type OppRow,
  type AgendaEvent,
  type ChipFocus,
  type FunnelContext,
  type DealClassification,
  type HealthScore,
} from '@/lib/ceo/context';
import {
  computeRevenueGoalsFromOpps,
  type OrgRevenueGoals,
  type RevenueGoalsProgress,
} from '@/lib/goals/revenue-goals';

import { suggestChallengeDeadlineLabel } from '@/lib/ceo/challenge';
import { buildDealLinks, groundAiResponse, type DealLink } from '@/lib/ceo/deal-links';
import {
  buildAgendaFallbackContent,
  buildDeterministicAgendaActions,
  isThinAgendaResponse,
  mergeCeoActions,
  parseCeoActions,
  type ProposedCeoAction,
} from '@/lib/ceo/action-cards';
import { APPOINTMENT_TIPOS, type AppointmentTipo } from '@/components/board/types';
import {
  createCalendarEvent,
  toggleCalendarEventDone,
  updateCalendarEvent,
} from '@/app/agenda/actions';
import { normalizeScheduledAt } from '@/lib/appointments/datetime';
import { revalidatePath } from 'next/cache';

export type ChatMessage = { role: 'user' | 'assistant' | 'system'; content: string };

export type CeoAskMode = 'chat' | 'briefing' | 'challenge';

/** Provedores de IA suportados pelo proxy-ai. Default: Groq (não confundir com xAI Grok). */
export type AiProvider = 'deepseek' | 'groq';

export type AskResult =
  | {
      content: string;
      actions?: ProposedCeoAction[];
      usage?: { prompt_tokens: number; completion_tokens: number };
      aiUsed: number;
      aiLimit: number;
    }
  | { error: string };

export type ConfirmCeoActionResult =
  | { ok: true }
  | { ok: false; error: string };

type AiConsumeResult = {
  allowed: boolean;
  used: number;
  limit: number;
  remaining?: number;
  reason?: string;
};

async function consumeAiQuota(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
): Promise<{ ok: true; used: number; limit: number } | { ok: false; error: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('consume_ai_request', {
    p_org_id: orgId,
  });

  if (error) {
    console.error('[ceo] consume_ai_request RPC failed:', error.message);
    return { ok: false, error: 'Não foi possível verificar sua cota de IA. Tente novamente.' };
  }

  const result = data as AiConsumeResult;
  if (!result?.allowed) {
    if (result.reason === 'feature_disabled') {
      return { ok: false, error: 'RainMaker IA não está incluído no seu plano. Faça upgrade para usar.' };
    }
    return {
      ok: false,
      error: `Você atingiu o limite de ${result.limit} consultas de IA deste mês. Faça upgrade do plano para continuar.`,
    };
  }

  return { ok: true, used: result.used, limit: result.limit };
}

function parseRetrySeconds(message: string): number | null {
  const match = message.match(/try again in ([\d.]+)s/i);
  if (!match) return null;
  return Math.ceil(parseFloat(match[1])) + 1;
}

/** Mensagens amigáveis — não expor nomes técnicos de API ao usuário. */
function toUserFacingAiError(raw: string): string {
  const msg = raw.toLowerCase();

  if (msg.includes('rate limit') || msg.includes('rate_limit') || msg.includes('tokens per minute') || msg.includes('tpm')) {
    return 'Estamos com alto volume de análises no momento. Aguarde cerca de 1 minuto e tente novamente.';
  }
  if (
    msg.includes('insufficient') ||
    msg.includes('balance') ||
    msg.includes('billing') ||
    msg.includes('credit') ||
    msg.includes('payment') ||
    msg.includes('top up') ||
    msg.includes('top-up')
  ) {
    return 'Créditos da IA Quantum esgotados. Recarregue o saldo da API DeepSeek no painel do provedor, ou use Nexus.';
  }
  if (msg.includes('deepseek_api_key')) {
    return 'A chave da IA Quantum (DeepSeek) não está configurada no servidor. Configure DEEPSEEK_API_KEY ou use Nexus.';
  }
  if (msg.includes('groq') || msg.includes('proxy-ai') || msg.includes('groq_api_key') || msg.includes('deepseek')) {
    return 'O RainMaker IA está temporariamente indisponível. Tente novamente em alguns minutos.';
  }
  if (msg.includes('quota') || msg.includes('limit_reached')) {
    return 'Você atingiu o limite de consultas de IA do seu plano neste mês.';
  }
  if (msg.includes('sessão') || msg.includes('session') || msg.includes('autenticado')) {
    return 'Sua sessão expirou. Faça login novamente para continuar.';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('conexão') || msg.includes('conectar')) {
    return 'Não foi possível conectar ao RainMaker IA. Verifique sua internet e tente novamente.';
  }
  if (msg.includes('empty_content') || msg.includes('sem resposta')) {
    return 'A IA não retornou conteúdo. Tente novamente ou alterne o agente (Nexus ↔ Quantum).';
  }

  return 'Não foi possível gerar a resposta agora. Tente novamente em instantes.';
}

async function callProxyAi(
  functionUrl: string,
  token: string,
  messages: ChatMessage[],
  maxAttempts = 3,
  temperature = 0.4,
  opts: { provider?: 'groq' | 'deepseek'; model?: string; maxTokens?: number } = {},
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  let lastRaw = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(functionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        },
        body: JSON.stringify({
          messages,
          temperature,
          provider: opts.provider,
          model: opts.model,
          max_tokens: opts.maxTokens ?? 4096,
        }),
      });
    } catch {
      return {
        ok: false,
        error: toUserFacingAiError('conexão'),
      };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (res.ok) {
      return { ok: true, data };
    }

    const msg = typeof data?.error === 'string' ? data.error : `Erro ${res.status}`;
    lastRaw = msg;

    if (msg.includes('GROQ_API_KEY') || msg.includes('DEEPSEEK_API_KEY')) {
      return { ok: false, error: toUserFacingAiError(msg) };
    }

    const isRateLimit =
      res.status === 429 ||
      data?.rate_limited === true ||
      /rate[_\s-]?limit|tokens per minute|\btpm\b/i.test(msg);

    if (isRateLimit && attempt < maxAttempts) {
      const retrySec = parseRetrySeconds(msg) ?? attempt * 5;
      await new Promise((resolve) => setTimeout(resolve, retrySec * 1000));
      continue;
    }

    return { ok: false, error: toUserFacingAiError(msg) };
  }

  return { ok: false, error: toUserFacingAiError(lastRaw || 'erro desconhecido') };
}

/** Remove briefing do histórico para a IA não copiar o formato em chips/perguntas. */
function trimChatHistory(history: ChatMessage[]): ChatMessage[] {
  return history.filter((m) => {
    if (m.role !== 'assistant') return true;
    const c = m.content;
    return !(c.includes('⏰ HOJE') && c.includes('🧭 DIAGNÓSTICO'));
  });
}

/**
 * Visible answer only — never surface chain-of-thought / reasoning dumps
 * (gpt-oss often fills reasoning_content with English scratchpad).
 */
function extractAiMessageContent(data: Record<string, unknown>): string {
  const choices = data.choices as
    | Array<{
        message?: {
          content?: string | null;
          reasoning_content?: string | null;
          reasoning?: string | null;
        };
        text?: string | null;
      }>
    | undefined;
  const message = choices?.[0]?.message;
  const primary = typeof message?.content === 'string' ? message.content.trim() : '';
  if (primary) return primary;
  const text = typeof choices?.[0]?.text === 'string' ? choices[0].text.trim() : '';
  return text;
}

/** English CoT / scratchpad that must not reach the chat UI. */
function looksLikeReasoningDump(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  const lower = t.toLowerCase();
  const cotSignals = [
    'the user wants',
    'i need to',
    'let me',
    'looking at',
    'first,',
    'so today is',
    'chain of thought',
    'step by step',
    'i\'ll list',
    'i will list',
    'producing the',
    'at least 2 businesses',
    'rm-actions',
  ];
  const hits = cotSignals.filter((s) => lower.includes(s)).length;
  if (hits >= 2) return true;
  // Mostly English function words + almost no PT accents/structure
  const ptMarks = (t.match(/[áàâãéêíóôõúç]|negócio|compromisso|atrasad|agendar|remarcar/gi) || []).length;
  const enMarks = (t.match(/\b(the|and|with|from|that|this|have|need|looking|today|week)\b/gi) || []).length;
  if (enMarks >= 8 && ptMarks <= 2) return true;
  return false;
}

export type CeoPageData = {
  orgId: string;
  context: FunnelContext;
  classif: DealClassification;
  health: HealthScore;
  deals: DealLink[];
  planName: string;
  aiUsed: number;
  aiLimit: number;
  quotaExceeded: boolean;
  ceoBrainEnabled: boolean;
};

// ── Auth + Data Loader ─────────────────────────────────────────────────────────

async function loadCeoData() {
  const { supabase, user, org } = await getSessionContext();
  if (!user) throw new Error('Não autenticado');
  if (!org) throw new Error('Organização não encontrada');

  const orgId: string = org.organization_id;

  const [{ data: funnelRows }, planCtx, { data: orgGoalsRow }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('funnels')
      .select('id, stages, stage_config')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .limit(1),
    getOrgPlanContext(supabase, orgId),
    supabase
      .from('organizations')
      .select('goal_monthly, goal_annual')
      .eq('id', orgId)
      .maybeSingle(),
  ]);

  const funnelId = (funnelRows as Array<{ id: string }> | null)?.[0]?.id ?? '';

  const { data: oppRows } = funnelId
    ? await (async () => {
        let q = supabase
          .from('opportunities')
          .select(`
          id, title, stage, value, probability, description,
          custom_fields, updated_at, tags, expected_close_date, lost_reason,
          contact:contacts(name, company, custom_fields)
        `)
          .eq('funnel_id', funnelId)
          .is('deleted_at', null);
        if (org.role !== 'admin') {
          q = q.eq('owner_id', user.id);
        }
        return q;
      })()
    : { data: [] };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawOpps = (oppRows ?? []) as unknown as Array<Record<string, any>>;
  const oppIds: string[] = rawOpps.map((o) => o.id as string);

  const now    = new Date();
  const plus7d = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Fetch future appointments per deal (for next_appointment + tipo)
  // and agenda events for the next 7 days + overdue count
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as unknown as any;

  const [apptFutureRes, agendaRes, overdueRes, overdueCountRes] = await Promise.all([
    oppIds.length
      ? sb.from('appointments')
          .select('opportunity_id, scheduled_at, tipo')
          .in('opportunity_id', oppIds)
          .eq('done', false)
          .gte('scheduled_at', now.toISOString())
          .order('scheduled_at', { ascending: true })
      : Promise.resolve({ data: [] as Array<{ opportunity_id: string; scheduled_at: string; tipo: string }> }),

    // Agenda próximos 7 dias — all appointments (standalone + linked), with deal info
    sb.from('appointments')
      .select('id, title, tipo, scheduled_at, opportunity_id, opportunities(title, stage)')
      .eq('organization_id', orgId)
      .eq('done', false)
      .gte('scheduled_at', now.toISOString())
      .lte('scheduled_at', plus7d.toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(20),

    // Overdue appointments (details for action cards)
    sb.from('appointments')
      .select('id, title, tipo, scheduled_at, opportunity_id, opportunities(title, stage)')
      .eq('organization_id', orgId)
      .eq('done', false)
      .lt('scheduled_at', now.toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(20),

    sb.from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('done', false)
      .lt('scheduled_at', now.toISOString()),
  ]);

  // Map next appointment per opportunity
  const nextApptMap = new Map<string, { scheduledAt: string; tipo: string }>();
  for (const a of (apptFutureRes.data ?? []) as Array<{ opportunity_id: string; scheduled_at: string; tipo: string }>) {
    if (!nextApptMap.has(a.opportunity_id)) {
      nextApptMap.set(a.opportunity_id, { scheduledAt: a.scheduled_at, tipo: a.tipo });
    }
  }

  // Build agenda events
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapApptRow = (a: Record<string, any>): AgendaEvent => ({
    id: a.id as string,
    titulo: a.title ?? '(sem título)',
    tipo: a.tipo ?? 'compromisso',
    scheduledAt: a.scheduled_at,
    dealNome: a.opportunities?.title ?? null,
    dealEtapa: a.opportunities?.stage ?? null,
    opportunityId: (a.opportunity_id as string | null) ?? null,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const agendaEvents: AgendaEvent[] = ((agendaRes.data ?? []) as Array<Record<string, any>>).map(mapApptRow);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overdueEvents: AgendaEvent[] = ((overdueRes.data ?? []) as Array<Record<string, any>>).map(mapApptRow);
  const compromissosAtrasados: number =
    (overdueCountRes as { count?: number }).count ?? overdueEvents.length;

  const funnelRow = (funnelRows as Array<{ id: string; stages?: string[]; stage_config?: unknown }> | null)?.[0];
  const stageConfig: FunnelStageConfig[] = funnelRow
    ? parseStageConfig(funnelRow.stage_config, funnelRow.stages ?? [])
    : parseStageConfig(null);

  const opps: OppRow[] = rawOpps.map((o) => {
    const appt = nextApptMap.get(o.id as string);
    return {
      id:                 o.id,
      title:              o.title,
      stage:              o.stage,
      value:              o.value,
      probability:        o.probability,
      description:        o.description,
      custom_fields:      o.custom_fields,
      updated_at:         o.updated_at,
      tags:               o.tags,
      expected_close_date: o.expected_close_date,
      lost_reason:        o.lost_reason ?? null,
      contact_name:       (o.contact as { name?: string } | null)?.name ?? null,
      contact_company:    (o.contact as { company?: string } | null)?.company ?? null,
      contact_setor:      (o.contact as { custom_fields?: { setor?: string } } | null)?.custom_fields?.setor ?? null,
      next_appointment:   appt?.scheduledAt ?? null,
      next_appt_tipo:     appt?.tipo ?? null,
    };
  });

  const periodKey = new Date().toISOString().slice(0, 7);
  const { data: counterRow } = await supabase
    .from('usage_counters')
    .select('count')
    .eq('organization_id', orgId)
    .eq('kind', 'ai_request')
    .eq('period_key', periodKey)
    .maybeSingle();

  const aiUsed = counterRow?.count ?? 0;
  const aiLimit = planCtx.limits.ai_monthly;

  const goals: OrgRevenueGoals = {
    monthly: orgGoalsRow?.goal_monthly != null ? Number(orgGoalsRow.goal_monthly) : null,
    annual: orgGoalsRow?.goal_annual != null ? Number(orgGoalsRow.goal_annual) : null,
  };
  const goalsProgress: RevenueGoalsProgress = computeRevenueGoalsFromOpps(goals, opps, stageConfig);

  return {
    supabase,
    user,
    orgId,
    opps,
    stageConfig,
    planName: planCtx.planName,
    aiUsed,
    aiLimit,
    ceoBrainEnabled: planCtx.limits.ceo_brain_enabled,
    agendaEvents,
    overdueEvents,
    compromissosAtrasados,
    goalsProgress,
  };
}

// ── Page Data (called from server component) ───────────────────────────────────

export async function getCeoPageData(): Promise<CeoPageData | { error: string }> {
  try {
    const { opps, stageConfig, planName, aiUsed, aiLimit, ceoBrainEnabled, orgId } = await loadCeoData();

    const context = buildFunnelContext(opps, stageConfig);
    const classif = classifyDeals(opps, stageConfig);
    const health  = calcHealthScore(opps, context, stageConfig);

    return {
      orgId,
      context,
      classif,
      health,
      deals: buildDealLinks(opps),
      planName,
      aiUsed,
      aiLimit,
      quotaExceeded: aiUsed >= aiLimit,
      ceoBrainEnabled,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro desconhecido';
    return { error: toUserFacingAiError(raw) };
  }
}

// ── Main Server Action ─────────────────────────────────────────────────────────

export async function askCeo(
  history: ChatMessage[],
  mode: CeoAskMode = 'chat',
  chipFocus: ChipFocus = null,
  provider: AiProvider = 'groq',
): Promise<AskResult> {
  try {
    const {
      supabase,
      user,
      orgId,
      opps,
      stageConfig,
      ceoBrainEnabled,
      agendaEvents,
      overdueEvents,
      compromissosAtrasados,
      goalsProgress,
    } = await loadCeoData();

    if (!ceoBrainEnabled) {
      return { error: 'RainMaker IA não está incluído no seu plano. Faça upgrade para usar.' };
    }

    const quota = await consumeAiQuota(supabase, orgId);
    if (!quota.ok) {
      return { error: quota.error };
    }

    const context      = buildFunnelContext(opps, stageConfig);
    const dealsParados = buildDealsParados(opps, stageConfig);
    const classif      = classifyDeals(opps, stageConfig);
    const health       = calcHealthScore(opps, context, stageConfig);

    const deadlineLabel = suggestChallengeDeadlineLabel();

    const systemContent =
      mode === 'briefing'
        ? buildBriefingPrompt(opps, context, dealsParados, classif, health, stageConfig, agendaEvents, compromissosAtrasados, goalsProgress, overdueEvents)
        : mode === 'challenge'
          ? buildChallengePrompt(opps, context, dealsParados, classif, health, stageConfig, agendaEvents, compromissosAtrasados, deadlineLabel)
          : buildSystemPrompt(opps, context, dealsParados, classif, health, stageConfig, agendaEvents, compromissosAtrasados, chipFocus, goalsProgress, overdueEvents);

    const chatHistory = mode === 'chat' ? trimChatHistory(history) : history;

    const messages: ChatMessage[] =
      chatHistory.length === 0
        ? [{ role: 'system', content: systemContent }]
        : [{ role: 'system', content: systemContent }, ...chatHistory];

    const finalMessages: ChatMessage[] =
      mode === 'briefing' || mode === 'challenge'
        ? [{ role: 'user', content: systemContent }]
        : messages;

    const {
      data: { user: sessionUser },
    } = await supabase.auth.getUser();
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;

    if (!sessionUser || !token) return { error: 'Sessão expirada. Faça login novamente.' };

    const functionUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/proxy-ai`;
    const temperature =
      mode === 'briefing'
        ? 0.25
        : mode === 'challenge'
          ? 0.3
          : chipFocus
            ? 0.3
            : 0.35;
    const resolvedProvider: AiProvider = provider === 'deepseek' ? 'deepseek' : 'groq';
    const model =
      resolvedProvider === 'deepseek' ? 'deepseek-v4-flash' : 'openai/gpt-oss-120b';
    const proxyResult = await callProxyAi(functionUrl, token, finalMessages, 3, temperature, {
      provider: resolvedProvider,
      model,
      maxTokens: 4096,
    });

    if (!proxyResult.ok) {
      return { error: proxyResult.error };
    }

    let data = proxyResult.data;
    let rawContent = extractAiMessageContent(data);

    // gpt-oss / thinking models sometimes return empty content on the first try
    if (!rawContent) {
      const retry = await callProxyAi(functionUrl, token, finalMessages, 2, Math.min(temperature + 0.15, 0.6), {
        provider: resolvedProvider,
        model,
        maxTokens: 4096,
      });
      if (retry.ok) {
        data = retry.data;
        rawContent = extractAiMessageContent(data);
      }
    }

    if (!rawContent) {
      return { error: toUserFacingAiError('empty_content') };
    }
    const grounded = groundAiResponse(rawContent, buildDealLinks(opps));
    const dealIds = new Set(opps.map((o) => o.id.toLowerCase()));
    const appointmentIds = new Set(
      [...agendaEvents, ...overdueEvents].map((e) => e.id.toLowerCase()),
    );
    const grounding = { dealIds, appointmentIds };
    const parsed = parseCeoActions(grounded, grounding);

    const wantsAgendaActions =
      mode !== 'challenge' && (chipFocus === 'agenda' || mode === 'briefing' || parsed.actions.length > 0);

    const preferredIds = [
      ...classif.fechar.map((d) => d.id),
      ...classif.risco.map((d) => d.id),
    ];
    const deterministic = wantsAgendaActions
      ? buildDeterministicAgendaActions(overdueEvents, opps, preferredIds)
      : [];

    const actions =
      mode === 'challenge'
        ? []
        : mergeCeoActions(parsed.actions, deterministic, grounding, 5);

    let content = parsed.content.trim();
    const badAnswer =
      !content ||
      looksLikeReasoningDump(content) ||
      (wantsAgendaActions && isThinAgendaResponse(content));

    if (wantsAgendaActions && badAnswer) {
      content = buildAgendaFallbackContent(actions);
    } else if (!content && actions.length > 0) {
      content = buildAgendaFallbackContent(actions);
    } else if (looksLikeReasoningDump(content)) {
      // Non-agenda chips: never show English CoT either
      content = '';
    }
    if (!content.trim()) {
      return { error: toUserFacingAiError('empty_content') };
    }
    const usage = data.usage as { prompt_tokens: number; completion_tokens: number } | undefined;
    const usedModel =
      (typeof data.model === 'string' && data.model) || model;

    const { error: logError } = await supabase.from('ai_requests').insert({
      organization_id: orgId,
      user_id: user.id,
      model: usedModel,
      prompt_tokens: usage?.prompt_tokens ?? null,
      completion_tokens: usage?.completion_tokens ?? null,
    });
    if (logError) {
      console.error('[ceo] ai_requests insert failed:', logError.message);
    }

    return {
      content,
      actions: actions.length > 0 ? actions : undefined,
      usage,
      aiUsed: quota.used,
      aiLimit: quota.limit,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro desconhecido';
    return { error: toUserFacingAiError(raw) };
  }
}

const TIPO_OK = new Set(APPOINTMENT_TIPOS.map((t) => t.id));

function isValidTipo(value: unknown): value is AppointmentTipo {
  return typeof value === 'string' && TIPO_OK.has(value as AppointmentTipo);
}

/** Executa uma ação de agenda proposta pela IA — só após confirmação humana na UI. */
export async function confirmCeoAgendaAction(
  action: ProposedCeoAction,
): Promise<ConfirmCeoActionResult> {
  try {
    const { supabase, user, org } = await getSessionContext();
    if (!user || !org) return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
    const orgId = org.organization_id;

    if (action.kind === 'schedule') {
      if (!action.opportunityId || !action.title?.trim() || !action.scheduledAt) {
        return { ok: false, error: 'Dados incompletos para agendar.' };
      }
      if (!isValidTipo(action.tipo)) {
        return { ok: false, error: 'Tipo de compromisso inválido.' };
      }

      const { data: opp } = await supabase
        .from('opportunities')
        .select('id')
        .eq('id', action.opportunityId)
        .eq('organization_id', orgId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!opp) return { ok: false, error: 'Negócio não encontrado na sua organização.' };

      await createCalendarEvent({
        tipo: action.tipo,
        title: action.title.trim(),
        scheduled_at: normalizeScheduledAt(action.scheduledAt),
        note: action.note?.trim() || undefined,
        opportunity_id: action.opportunityId,
      });
      revalidatePath('/ceo');
      revalidatePath('/funil');
      revalidatePath('/agenda');
      return { ok: true };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: appt } = await (supabase as any)
      .from('appointments')
      .select('id, tipo, title, scheduled_at, opportunity_id, location, note')
      .eq('id', action.appointmentId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!appt) return { ok: false, error: 'Compromisso não encontrado.' };

    if (action.kind === 'complete') {
      await toggleCalendarEventDone(action.appointmentId, true);
      revalidatePath('/ceo');
      revalidatePath('/funil');
      revalidatePath('/agenda');
      return { ok: true };
    }

    if (!action.scheduledAt) {
      return { ok: false, error: 'Informe a nova data/hora.' };
    }
    const tipo = isValidTipo(action.tipo) ? action.tipo : (appt.tipo as AppointmentTipo);
    await updateCalendarEvent(action.appointmentId, {
      tipo,
      title: (action.title?.trim() || appt.title || 'Compromisso').trim(),
      scheduled_at: normalizeScheduledAt(action.scheduledAt),
      location: appt.location ?? undefined,
      note: action.note?.trim() || appt.note || undefined,
      opportunity_id: appt.opportunity_id ?? null,
    });
    revalidatePath('/ceo');
    revalidatePath('/funil');
    revalidatePath('/agenda');
    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao aplicar ação';
    console.error('[ceo] confirmCeoAgendaAction failed:', raw);
    return { ok: false, error: 'Não foi possível aplicar a ação. Tente novamente.' };
  }
}
