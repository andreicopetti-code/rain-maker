'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  parseStageConfig,
  resolveStageId,
  stageLabel,
  type FunnelStageConfig,
} from '@/lib/funnel/stage-config';
import { getOrgPlanContext } from '@/lib/billing/org-plan-limits';
import { getSessionContext } from '@/lib/org/session-context';
import { assertCanModifyOpportunity } from '@/lib/org/deal-access';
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
import { isActiveStage, isLostStage, isWonStage } from '@/lib/ceo/stage-utils';
import { isMissingActionableValue } from '@/lib/funnel/value-deferred';
import {
  computeRevenueGoalsFromOpps,
  type OrgRevenueGoals,
  type RevenueGoalsProgress,
} from '@/lib/goals/revenue-goals';
import { suggestChallengeDeadlineLabel } from '@/lib/ceo/challenge';
import { buildDealLinks, groundAiResponse, type DealLink } from '@/lib/ceo/deal-links';
import {
  DEFAULT_DEEPSEEK_MODEL,
  GROQ_ACTION_MODELS,
  GROQ_ANALYSIS_MODELS,
  extractVisibleChoice,
  isModelUnavailableError,
  looksLikeReasoningDump,
  stitchContinuation,
} from '@/lib/ceo/ai-response';
import {
  buildActionExtractorMessages,
  parseStructuredActionsResponse,
  type ProposedCeoAction,
} from '@/lib/ceo/action-cards';
import { APPOINTMENT_TIPOS, type AppointmentTipo } from '@/components/board/types';
import {
  createCalendarEvent,
  toggleCalendarEventDone,
  updateCalendarEvent,
} from '@/app/agenda/actions';
import { APP_TIMEZONE, normalizeScheduledAt } from '@/lib/appointments/datetime';
import { profileDisplayName, profileInitials } from '@/lib/auth/display';

export type ChatMessage = { role: 'user' | 'assistant' | 'system'; content: string };

export type CeoAskMode = 'chat' | 'briefing' | 'challenge';

/** Provedores de IA suportados pelo proxy-ai. Default: Groq (não confundir com xAI Grok). */
export type AiProvider = 'deepseek' | 'groq';

export type AskResult =
  | {
      content: string;
      incomplete: boolean;
      usage?: { prompt_tokens: number; completion_tokens: number };
      aiUsed: number;
      aiLimit: number;
    }
  | { error: string };

export type ConfirmCeoActionResult =
  | { ok: true; summary: string }
  | { ok: false; error: string };

export type ProactiveSummary = {
  overdueCount: number;
  upcomingCount: number;
  missingValueCount: number;
  withoutApptCount: number;
  discardCount: number;
};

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

/** Mensagens amigáveis — não expor chaves/segredos, mas incluir código curto em erros inesperados. */
function toUserFacingAiError(raw: string, codeHint?: string): string {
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
  if (msg.includes('groq_api_key') || msg.includes('proxy-ai')) {
    return 'O RainMaker IA está temporariamente indisponível. Tente novamente em alguns minutos.';
  }
  if (msg.includes('quota') || msg.includes('limit_reached')) {
    return 'Você atingiu o limite de consultas de IA do seu plano neste mês.';
  }
  if (msg.includes('sessão') || msg.includes('session') || msg.includes('autenticado')) {
    return 'Sua sessão expirou. Faça login novamente para continuar.';
  }
  if (msg.includes('timeout') || msg.includes('abort')) {
    return 'A IA demorou mais que o esperado para responder. Tente novamente ou alterne o agente (Nexus ↔ Quantum).';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('conexão') || msg.includes('conectar')) {
    return 'Não foi possível conectar ao RainMaker IA. Verifique sua internet e tente novamente.';
  }
  if (msg.includes('empty_content') || msg.includes('sem resposta')) {
    return 'A IA não retornou conteúdo. Tente novamente ou alterne o agente (Nexus ↔ Quantum).';
  }

  return codeHint
    ? `Não foi possível gerar a resposta agora (${codeHint}). Tente novamente ou alterne o agente (Nexus ↔ Quantum).`
    : 'Não foi possível gerar a resposta agora. Tente novamente em instantes.';
}

type ProxyAiOptions = {
  provider?: 'groq' | 'deepseek';
  model?: string;
  maxTokens?: number;
  responseFormat?: Record<string, unknown>;
  timeoutMs?: number;
};

type ProxyAiCallResult =
  | { ok: true; data: Record<string, unknown>; model: string }
  | { ok: false; error: string; rawError: string; status: number };

async function callProxyAi(
  functionUrl: string,
  token: string,
  messages: ChatMessage[],
  maxAttempts = 2,
  temperature = 0.4,
  opts: ProxyAiOptions = {},
): Promise<ProxyAiCallResult> {
  let lastRaw = '';
  let lastStatus = 500;
  const timeoutMs = opts.timeoutMs ?? 12000;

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
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          messages,
          temperature,
          provider: opts.provider,
          model: opts.model,
          max_tokens: opts.maxTokens ?? 4096,
          ...(opts.responseFormat ? { response_format: opts.responseFormat } : {}),
        }),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      console.error('[ceo] proxy-ai fetch failed:', {
        provider: opts.provider,
        model: opts.model,
        isTimeout,
        message: err instanceof Error ? err.message : String(err),
      });
      return {
        ok: false,
        error: toUserFacingAiError(isTimeout ? 'timeout' : 'conexão'),
        rawError: isTimeout ? 'timeout' : 'network_error',
        status: isTimeout ? 504 : 0,
      };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (res.ok) {
      const usedModel =
        (typeof data.model === 'string' && data.model) || opts.model || '';
      return { ok: true, data, model: usedModel };
    }

    const msg = typeof data?.error === 'string' ? data.error : `Erro ${res.status}`;
    lastRaw = msg;
    lastStatus = res.status;

    console.error('[ceo] proxy-ai error:', {
      status: res.status,
      provider: opts.provider,
      model: opts.model,
      error: msg.slice(0, 300),
    });

    const codeHint = `HTTP ${res.status}`;

    if (msg.includes('GROQ_API_KEY') || msg.includes('DEEPSEEK_API_KEY')) {
      return { ok: false, error: toUserFacingAiError(msg, codeHint), rawError: msg, status: res.status };
    }

    // Model unavailable / forbidden / not found → return immediately so fallback switches model
    if (isModelUnavailableError(res.status, msg)) {
      return { ok: false, error: toUserFacingAiError(msg, codeHint), rawError: msg, status: res.status };
    }

    const isRateLimit =
      res.status === 429 ||
      data?.rate_limited === true ||
      /rate[_\s-]?limit|tokens per minute|\btpm\b/i.test(msg);

    if (isRateLimit && attempt < maxAttempts) {
      const retrySec = Math.min(parseRetrySeconds(msg) ?? attempt * 2, 4);
      await new Promise((resolve) => setTimeout(resolve, retrySec * 1000));
      continue;
    }

    return { ok: false, error: toUserFacingAiError(msg, codeHint), rawError: msg, status: res.status };
  }

  return {
    ok: false,
    error: toUserFacingAiError(lastRaw || 'erro desconhecido', `HTTP ${lastStatus}`),
    rawError: lastRaw || 'erro desconhecido',
    status: lastStatus,
  };
}

/**
 * Calls proxy-ai across a prioritized list of models.
 * Automatically falls back on model-unavailable (403/404/400), payload limit (413),
 * or per-model rate limit (429) without failing the user request.
 */
async function callWithModelFallback(
  functionUrl: string,
  token: string,
  messages: ChatMessage[],
  models: readonly string[],
  temperature: number,
  opts: Omit<ProxyAiOptions, 'model'> & { maxAttemptsPerModel?: number },
): Promise<ProxyAiCallResult> {
  let lastResult: ProxyAiCallResult = {
    ok: false,
    error: toUserFacingAiError('erro desconhecido'),
    rawError: 'no_models',
    status: 500,
  };

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const hasMore = i < models.length - 1;
    const res = await callProxyAi(
      functionUrl,
      token,
      messages,
      // When fallback models exist, don't burn time waiting on retries for a broken/throttled model
      hasMore ? 1 : (opts.maxAttemptsPerModel ?? 2),
      temperature,
      { ...opts, model },
    );

    if (res.ok) return res;
    lastResult = res;

    // Auth / missing API key errors won't be fixed by switching models on the same provider
    if (
      res.status === 401 ||
      res.rawError.includes('GROQ_API_KEY') ||
      res.rawError.includes('DEEPSEEK_API_KEY')
    ) {
      return res;
    }

    const canFallback =
      isModelUnavailableError(res.status, res.rawError) ||
      res.status === 429 ||
      res.status === 413 ||
      res.status >= 500;

    if (!canFallback) return res;
  }

  return lastResult;
}

/** Remove briefing do histórico para a IA não copiar o formato em chips/perguntas. */
function trimChatHistory(history: ChatMessage[]): ChatMessage[] {
  return history.filter((m) => {
    if (m.role !== 'assistant') return m.role === 'user';
    const c = m.content;
    return !(c.includes('⏰ HOJE') && c.includes('🧭 DIAGNÓSTICO'));
  }).slice(-8);
}

export type CeoPageData = {
  orgId: string;
  context: FunnelContext;
  classif: DealClassification;
  health: HealthScore;
  deals: DealLink[];
  stageConfig: FunnelStageConfig[];
  proactiveSummary: ProactiveSummary;
  planName: string;
  aiUsed: number;
  aiLimit: number;
  quotaExceeded: boolean;
  ceoBrainEnabled: boolean;
  userInitials: string;
  userAvatarUrl: string | null;
  userDisplayName: string;
};

// ── Auth + Data Loader ─────────────────────────────────────────────────────────

async function loadCeoData() {
  const { supabase, user, org } = await getSessionContext();
  if (!user) throw new Error('Não autenticado');
  if (!org) throw new Error('Organização não encontrada');

  const orgId: string = org.organization_id;

  const [{ data: funnelRows }, planCtx, { data: orgGoalsRow }, { data: profile }] = await Promise.all([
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
    supabase
      .from('profiles')
      .select('full_name, avatar_url')
      .eq('id', user.id)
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
          contact:contacts(name, company, email, phone, custom_fields)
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

  const now = new Date();
  const plus7d = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as unknown as any;

  const [apptFutureRes, agendaRes, overdueRes, overdueCountRes] = await Promise.all([
    oppIds.length
      ? sb
          .from('appointments')
          .select('opportunity_id, scheduled_at, tipo')
          .in('opportunity_id', oppIds)
          .eq('done', false)
          .gte('scheduled_at', now.toISOString())
          .order('scheduled_at', { ascending: true })
      : Promise.resolve({
          data: [] as Array<{ opportunity_id: string; scheduled_at: string; tipo: string }>,
        }),

    sb
      .from('appointments')
      .select('id, title, tipo, scheduled_at, opportunity_id, opportunities(title, stage)')
      .eq('organization_id', orgId)
      .eq('done', false)
      .gte('scheduled_at', now.toISOString())
      .lte('scheduled_at', plus7d.toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(20),

    sb
      .from('appointments')
      .select('id, title, tipo, scheduled_at, opportunity_id, opportunities(title, stage)')
      .eq('organization_id', orgId)
      .eq('done', false)
      .lt('scheduled_at', now.toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(20),

    sb
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('done', false)
      .lt('scheduled_at', now.toISOString()),
  ]);

  const nextApptMap = new Map<string, { scheduledAt: string; tipo: string }>();
  for (const a of (apptFutureRes.data ?? []) as Array<{
    opportunity_id: string;
    scheduled_at: string;
    tipo: string;
  }>) {
    if (!nextApptMap.has(a.opportunity_id)) {
      nextApptMap.set(a.opportunity_id, { scheduledAt: a.scheduled_at, tipo: a.tipo });
    }
  }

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
  const agendaEvents: AgendaEvent[] = ((agendaRes.data ?? []) as Array<Record<string, any>>).map(
    mapApptRow,
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overdueEvents: AgendaEvent[] = ((overdueRes.data ?? []) as Array<Record<string, any>>).map(
    mapApptRow,
  );
  const compromissosAtrasados: number =
    (overdueCountRes as { count?: number }).count ?? overdueEvents.length;

  const funnelRow = (
    funnelRows as Array<{ id: string; stages?: string[]; stage_config?: unknown }> | null
  )?.[0];
  const stageConfig: FunnelStageConfig[] = funnelRow
    ? parseStageConfig(funnelRow.stage_config, funnelRow.stages ?? [])
    : parseStageConfig(null);

  const opps: OppRow[] = rawOpps.map((o) => {
    const appt = nextApptMap.get(o.id as string);
    const contact = o.contact as {
      name?: string | null;
      company?: string | null;
      email?: string | null;
      phone?: string | null;
      custom_fields?: { setor?: string | null } | null;
    } | null;
    return {
      id: o.id,
      title: o.title,
      stage: o.stage,
      value: o.value,
      probability: o.probability,
      description: o.description,
      custom_fields: o.custom_fields,
      updated_at: o.updated_at,
      tags: o.tags,
      expected_close_date: o.expected_close_date,
      lost_reason: o.lost_reason ?? null,
      contact_name: contact?.name ?? null,
      contact_company: contact?.company ?? null,
      contact_email: contact?.email ?? null,
      contact_phone: contact?.phone ?? null,
      contact_setor: contact?.custom_fields?.setor ?? null,
      next_appointment: appt?.scheduledAt ?? null,
      next_appt_tipo: appt?.tipo ?? null,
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
  const meta = user.user_metadata as { full_name?: string; avatar_url?: string } | undefined;
  const userProfile = {
    fullName: profile?.full_name ?? meta?.full_name ?? null,
    email: user.email ?? '',
  };

  return {
    supabase,
    user,
    org,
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
    userInitials: profileInitials(userProfile),
    userAvatarUrl: profile?.avatar_url ?? meta?.avatar_url ?? null,
    userDisplayName: profileDisplayName(userProfile),
  };
}

// ── Page Data (called from server component) ───────────────────────────────────

export async function getCeoPageData(): Promise<CeoPageData | { error: string }> {
  try {
    const {
      opps,
      stageConfig,
      planName,
      aiUsed,
      aiLimit,
      ceoBrainEnabled,
      orgId,
      agendaEvents,
      compromissosAtrasados,
      userInitials,
      userAvatarUrl,
      userDisplayName,
    } = await loadCeoData();

    const context = buildFunnelContext(opps, stageConfig);
    const classif = classifyDeals(opps, stageConfig);
    const health = calcHealthScore(opps, context, stageConfig);

    const active = opps.filter((o) => isActiveStage(o.stage, stageConfig));
    const missingValueCount = active.filter((o) =>
      isMissingActionableValue(o.value, o.custom_fields),
    ).length;
    const withoutApptCount = active.filter(
      (o) => !o.next_appointment || new Date(o.next_appointment) <= new Date(),
    ).length;

    const proactiveSummary: ProactiveSummary = {
      overdueCount: compromissosAtrasados,
      upcomingCount: agendaEvents.length,
      missingValueCount,
      withoutApptCount,
      discardCount: classif.descartar.length,
    };

    return {
      orgId,
      context,
      classif,
      health,
      deals: buildDealLinks(opps),
      stageConfig,
      proactiveSummary,
      planName,
      aiUsed,
      aiLimit,
      quotaExceeded: aiUsed >= aiLimit,
      ceoBrainEnabled,
      userInitials,
      userAvatarUrl,
      userDisplayName,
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

    const context = buildFunnelContext(opps, stageConfig);
    const dealsParados = buildDealsParados(opps, stageConfig);
    const classif = classifyDeals(opps, stageConfig);
    const health = calcHealthScore(opps, context, stageConfig);

    const deadlineLabel = suggestChallengeDeadlineLabel();
    const chatHistory = mode === 'chat' ? trimChatHistory(history) : [];
    const question = chatHistory.findLast((message) => message.role === 'user')?.content ?? '';

    const systemContent =
      mode === 'briefing'
        ? buildBriefingPrompt(
            opps,
            context,
            dealsParados,
            classif,
            health,
            stageConfig,
            agendaEvents,
            compromissosAtrasados,
            goalsProgress,
            overdueEvents,
          )
        : mode === 'challenge'
          ? buildChallengePrompt(
              opps,
              context,
              dealsParados,
              classif,
              health,
              stageConfig,
              agendaEvents,
              compromissosAtrasados,
              deadlineLabel,
            )
          : buildSystemPrompt(
              opps,
              context,
              dealsParados,
              classif,
              health,
              stageConfig,
              agendaEvents,
              compromissosAtrasados,
              chipFocus,
              goalsProgress,
              overdueEvents,
              question,
            );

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
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;

    if (!sessionUser || !token) return { error: 'Sessão expirada. Faça login novamente.' };

    const functionUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/proxy-ai`;
    const temperature =
      mode === 'briefing' ? 0.25 : mode === 'challenge' ? 0.3 : chipFocus ? 0.3 : 0.35;
    const startedAt = Date.now();
    const resolvedProvider: AiProvider = provider === 'deepseek' ? 'deepseek' : 'groq';
    const analysisModels: readonly string[] =
      resolvedProvider === 'deepseek' ? [DEFAULT_DEEPSEEK_MODEL] : GROQ_ANALYSIS_MODELS;

    // ── Call 1 ONLY: Fast, clean executive analysis (action cards load via separate Server Action) ──
    const proxyResult = await callWithModelFallback(
      functionUrl,
      token,
      finalMessages,
      analysisModels,
      temperature,
      {
        provider: resolvedProvider,
        maxTokens: 4096,
        maxAttemptsPerModel: 1,
        timeoutMs: 9000,
      },
    );

    if (!proxyResult.ok) {
      return { error: proxyResult.error };
    }

    let data = proxyResult.data;
    let usedModel = proxyResult.model || analysisModels[0];
    let extracted = extractVisibleChoice(data);

    // Retry once (switching model) if content came back empty or leaked English CoT
    if ((!extracted.content || looksLikeReasoningDump(extracted.content)) && Date.now() - startedAt < 6500) {
      const altModels = analysisModels.filter((m) => m !== usedModel);
      const retryModels = altModels.length > 0 ? altModels : [usedModel];
      const retry = await callWithModelFallback(
        functionUrl,
        token,
        finalMessages,
        retryModels,
        Math.min(temperature + 0.1, 0.55),
        { provider: resolvedProvider, maxTokens: 4096, maxAttemptsPerModel: 1, timeoutMs: 8000 },
      );
      if (retry.ok) {
        data = retry.data;
        usedModel = retry.model || usedModel;
        extracted = extractVisibleChoice(data);
      }
    }

    let rawContent = extracted.content;
    if (!rawContent || looksLikeReasoningDump(rawContent)) {
      return { error: toUserFacingAiError('empty_content') };
    }

    // Auto-continue once when the provider truncated mid-response (only if enough time budget remains)
    let incomplete = extracted.finishReason === 'length';
    if (incomplete && Date.now() - startedAt < 5500) {
      const contMessages: ChatMessage[] = [
        ...finalMessages,
        { role: 'assistant', content: rawContent },
        {
          role: 'user',
          content:
            'A resposta anterior foi cortada. Complete o item em andamento e só os itens essenciais que faltam. Use os mesmos dados e formato, sem repetir seções nem introduzir hipóteses novas.',
        },
      ];
      const contRes = await callProxyAi(functionUrl, token, contMessages, 1, temperature, {
        provider: resolvedProvider,
        model: usedModel,
        maxTokens: 2048,
        timeoutMs: 7000,
      });
      if (contRes.ok) {
        const contExtracted = extractVisibleChoice(contRes.data);
        if (contExtracted.content && !looksLikeReasoningDump(contExtracted.content)) {
          const combined = stitchContinuation(rawContent, contExtracted.content);
          incomplete = combined === rawContent || contExtracted.finishReason === 'length';
          rawContent = combined;
        }
      }
    }

    const content = groundAiResponse(rawContent, buildDealLinks(opps));
    const usage = data.usage as { prompt_tokens: number; completion_tokens: number } | undefined;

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
      incomplete,
      usage,
      aiUsed: quota.used,
      aiLimit: quota.limit,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro desconhecido';
    console.error('[ceo] askCeo exception:', raw);
    return { error: toUserFacingAiError(raw, 'server') };
  }
}

// ── Decoupled Action Extractor (separate Server Action so Call 1 never times out) ─

export async function proposeCeoActions(
  userQuestion: string,
  assistantReply: string,
  provider: AiProvider = 'groq',
): Promise<{ actions: ProposedCeoAction[] }> {
  try {
    if (!assistantReply.trim()) return { actions: [] };

    const {
      supabase,
      opps,
      stageConfig,
      ceoBrainEnabled,
      agendaEvents,
      overdueEvents,
    } = await loadCeoData();

    if (!ceoBrainEnabled || opps.length === 0) return { actions: [] };

    const {
      data: { user: sessionUser },
    } = await supabase.auth.getUser();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!sessionUser || !token) return { actions: [] };

    const functionUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/proxy-ai`;
    const resolvedProvider: AiProvider = provider === 'deepseek' ? 'deepseek' : 'groq';
    const actionModels: readonly string[] =
      resolvedProvider === 'deepseek' ? [DEFAULT_DEEPSEEK_MODEL] : GROQ_ACTION_MODELS;

    const extractorMessages = buildActionExtractorMessages({
      userQuestion,
      assistantReply,
      deals: opps,
      upcomingAppointments: agendaEvents,
      overdueAppointments: overdueEvents,
      stageConfig,
    });

    let actionRes = await callWithModelFallback(
      functionUrl,
      token,
      extractorMessages,
      actionModels,
      0.1,
      {
        provider: resolvedProvider,
        maxTokens: 1200,
        responseFormat: { type: 'json_object' },
        maxAttemptsPerModel: 1,
        timeoutMs: 8000,
      },
    );

    let actionChoice = actionRes.ok ? extractVisibleChoice(actionRes.data) : null;
    if (actionRes.ok && !actionChoice?.content) {
      const failedModel = actionRes.model;
      const nextActionModels = actionModels.filter((m) => m !== failedModel);
      if (nextActionModels.length > 0) {
        actionRes = await callWithModelFallback(
          functionUrl,
          token,
          extractorMessages,
          nextActionModels,
          0.1,
          {
            provider: resolvedProvider,
            maxTokens: 1200,
            responseFormat: { type: 'json_object' },
            maxAttemptsPerModel: 1,
            timeoutMs: 7000,
          },
        );
        actionChoice = actionRes.ok ? extractVisibleChoice(actionRes.data) : null;
      }
    }

    if (!actionChoice?.content) return { actions: [] };

    const actions = parseStructuredActionsResponse(
      actionChoice.content,
      {
        deals: opps,
        appointments: [...overdueEvents, ...agendaEvents],
        stageConfig,
      },
      4,
    );

    return { actions };
  } catch (err) {
    console.error('[ceo] proposeCeoActions failed (non-fatal):', err);
    return { actions: [] };
  }
}

// ── Confirmed CRM Execution (human-in-the-loop only) ───────────────────────────

const TIPO_OK = new Set(APPOINTMENT_TIPOS.map((t) => t.id));

function isValidTipo(value: unknown): value is AppointmentTipo {
  return typeof value === 'string' && TIPO_OK.has(value as AppointmentTipo);
}

function revalidateCrmPaths() {
  revalidatePath('/ceo');
  revalidatePath('/funil');
  revalidatePath('/agenda');
  revalidatePath('/dashboard');
}

/** Executa uma ação proposta pela IA no CRM — somente após confirmação explícita do usuário. */
export async function confirmCeoAction(
  action: ProposedCeoAction,
): Promise<ConfirmCeoActionResult> {
  try {
    const { supabase, user, org } = await getSessionContext();
    if (!user || !org) {
      return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
    }
    const orgId = org.organization_id;

    if (action.kind === 'draft_message') {
      return { ok: true, summary: 'Rascunho pronto para envio.' };
    }

    // ── Agenda: agendar ──
    if (action.kind === 'schedule_appointment') {
      if (!action.opportunityId || !action.title?.trim() || !action.scheduledAt) {
        return { ok: false, error: 'Preencha título, data e hora para agendar.' };
      }
      if (!isValidTipo(action.tipo)) {
        return { ok: false, error: 'Tipo de compromisso inválido.' };
      }

      await assertCanModifyOpportunity(supabase, action.opportunityId, orgId, user.id, org.role);

      await createCalendarEvent({
        tipo: action.tipo,
        title: action.title.trim(),
        scheduled_at: normalizeScheduledAt(action.scheduledAt),
        note: action.note?.trim() || undefined,
        opportunity_id: action.opportunityId,
      });

      await supabase
        .from('opportunities')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', action.opportunityId)
        .eq('organization_id', orgId);

      revalidateCrmPaths();
      return { ok: true, summary: 'Compromisso criado na agenda.' };
    }

    // ── Agenda: remarcar ou concluir ──
    if (action.kind === 'reschedule_appointment' || action.kind === 'complete_appointment') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: appt } = await (supabase as any)
        .from('appointments')
        .select('id, tipo, title, scheduled_at, opportunity_id, location, note')
        .eq('id', action.appointmentId)
        .eq('organization_id', orgId)
        .maybeSingle();

      if (!appt) return { ok: false, error: 'Compromisso não encontrado.' };
      if (appt.opportunity_id) {
        await assertCanModifyOpportunity(
          supabase,
          appt.opportunity_id as string,
          orgId,
          user.id,
          org.role,
        );
      }

      if (action.kind === 'complete_appointment') {
        await toggleCalendarEventDone(action.appointmentId, true);
        revalidateCrmPaths();
        return { ok: true, summary: 'Compromisso marcado como concluído.' };
      }

      if (!action.scheduledAt) {
        return { ok: false, error: 'Informe a nova data e hora.' };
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
      revalidateCrmPaths();
      return { ok: true, summary: 'Compromisso remarcado na agenda.' };
    }

    // ── Funil: ações sobre negócio ──
    await assertCanModifyOpportunity(supabase, action.opportunityId, orgId, user.id, org.role);

    const [{ data: oppRow }, { data: funnelRows }] = await Promise.all([
      supabase
        .from('opportunities')
        .select('id, stage, value, description, custom_fields')
        .eq('id', action.opportunityId)
        .eq('organization_id', orgId)
        .is('deleted_at', null)
        .maybeSingle(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('funnels')
        .select('stages, stage_config')
        .eq('organization_id', orgId)
        .is('deleted_at', null)
        .limit(1),
    ]);

    if (!oppRow) return { ok: false, error: 'Negócio não encontrado na sua organização.' };

    const funnelRow = (
      funnelRows as Array<{ stages?: string[]; stage_config?: unknown }> | null
    )?.[0];
    const stageConfig = funnelRow
      ? parseStageConfig(funnelRow.stage_config, funnelRow.stages ?? [])
      : parseStageConfig(null);

    if (action.kind === 'update_deal_value') {
      const won = isWonStage(oppRow.stage, stageConfig);
      if (action.valueDeferred && won) {
        return {
          ok: false,
          error: 'Negócio ganho precisa de valor contratado, não pós-fechamento.',
        };
      }
      if (!action.valueDeferred && !(typeof action.value === 'number' && action.value > 0)) {
        return { ok: false, error: 'Informe um valor em R$ maior que zero ou marque pós-fechamento.' };
      }

      const prevCf =
        oppRow.custom_fields && typeof oppRow.custom_fields === 'object'
          ? (oppRow.custom_fields as Record<string, unknown>)
          : {};
      const nextCf = {
        ...prevCf,
        value_deferred: action.valueDeferred ? true : null,
      };

      const { error } = await supabase
        .from('opportunities')
        .update({
          value: action.valueDeferred ? null : action.value,
          custom_fields: nextCf,
          updated_at: new Date().toISOString(),
        })
        .eq('id', action.opportunityId)
        .eq('organization_id', orgId);

      if (error) return { ok: false, error: error.message };
      revalidateCrmPaths();
      return {
        ok: true,
        summary: action.valueDeferred
          ? 'Marcado como valor pós-fechamento.'
          : `Valor atualizado para R$ ${(action.value ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}.`,
      };
    }

    if (action.kind === 'move_deal_stage') {
      const resolvedId = resolveStageId(action.targetStage, stageConfig);
      const targetCfg = stageConfig.find((s) => s.id === resolvedId);
      if (!targetCfg) return { ok: false, error: 'Etapa de destino inválida.' };

      const movingToWon = isWonStage(targetCfg.id, stageConfig);
      if (movingToWon && !(oppRow.value && oppRow.value > 0)) {
        return {
          ok: false,
          error: 'Cadastre o valor contratado antes de marcar o negócio como ganho.',
        };
      }

      const movingToLost = isLostStage(targetCfg.id, stageConfig);
      const reason = action.lostReason?.trim() ?? '';
      if (movingToLost && !reason) {
        return { ok: false, error: 'Informe o motivo da perda para mover para Perdido.' };
      }

      const { error } = await supabase
        .from('opportunities')
        .update({
          stage: targetCfg.id,
          probability: targetCfg.prob ?? 50,
          lost_reason: movingToLost ? reason : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', action.opportunityId)
        .eq('organization_id', orgId);

      if (error) return { ok: false, error: error.message };

      await supabase.from('activity_logs').insert({
        organization_id: orgId,
        user_id: user.id,
        entity_type: 'opportunity',
        entity_id: action.opportunityId,
        type: 'stage_change',
        description: `Movido para ${stageLabel(stageConfig, targetCfg.id)}`,
        metadata: { from: oppRow.stage, to: targetCfg.id, via: 'rainmaker_ia' },
      });

      revalidateCrmPaths();
      return { ok: true, summary: `Movido para ${targetCfg.label}.` };
    }

    // add_deal_note
    const noteText = action.note?.trim();
    if (!noteText) return { ok: false, error: 'Escreva o texto da nota antes de salvar.' };

    const todayBr = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      timeZone: APP_TIMEZONE,
    });
    const stamped = `[${todayBr}] ${noteText}`;
    const existingDesc = oppRow.description?.trim() ?? '';
    const nextDescription =
      action.append && existingDesc ? `${existingDesc}\n\n${stamped}` : stamped;

    const { error } = await supabase
      .from('opportunities')
      .update({
        description: nextDescription,
        updated_at: new Date().toISOString(),
      })
      .eq('id', action.opportunityId)
      .eq('organization_id', orgId);

    if (error) return { ok: false, error: error.message };
    revalidateCrmPaths();
    return { ok: true, summary: 'Nota salva no negócio.' };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao aplicar ação';
    console.error('[ceo] confirmCeoAction failed:', raw);
    return {
      ok: false,
      error: raw.includes('permissão') || raw.includes('encontrado')
        ? raw
        : 'Não foi possível aplicar a ação. Tente novamente.',
    };
  }
}
