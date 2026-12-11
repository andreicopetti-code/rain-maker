import type { SupabaseClient } from '@supabase/supabase-js';
import { getOrgPlanContext } from '@/lib/billing/org-plan-limits';
import {
  buildCopilotTasks, COPILOT_ENTITY, copilotDay, copilotWindowStart, dailyCopilotQueue,
  isCopilotActiveDeal, parseCopilotRecord, summarizeCopilot,
  type CopilotAppointment, type CopilotDeal, type CopilotRecord, type CopilotTask,
} from '@/lib/ceo/copilot';
import { buildScheduledAt } from '@/lib/appointments/datetime';
import { parseStageConfig } from '@/lib/funnel/stage-config';
import { getSessionContext } from '@/lib/org/session-context';
import { loadOrgMembers, memberDisplayName } from '@/lib/org/team-members';

export function copilotPilotEnabled(orgId: string) {
  const allowed = process.env.RM_COPILOT_ORG_IDS?.split(',').map((id) => id.trim()).filter(Boolean);
  if (allowed?.length) return allowed.includes(orgId);
  return process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development';
}

export async function getCopilotAccess() {
  const { supabase, user, org } = await getSessionContext();
  if (!user || !org || !copilotPilotEnabled(org.organization_id)) return null;
  const plan = await getOrgPlanContext(supabase, org.organization_id);
  return plan.limits.ceo_brain_enabled ? { supabase, user, org } : null;
}

type Summary = ReturnType<typeof summarizeCopilot>;
export type CopilotPageData = {
  day: string;
  tasks: CopilotTask[];
  todayCount: number;
  canRecord: boolean;
  history: (CopilotRecord & { title: string })[];
  team: {
    summary: Summary;
    feedback: { dealId: string; day: string; title: string; reason: string }[];
    sellers: {
      id: string;
      name: string;
      pending: number;
      summary: Summary;
      priority: { signal: CopilotTask['signal']; dealId: string; title: string } | null;
    }[];
  } | null;
};

const PAGE = 500;
const BATCH = 100;

async function collectRows<T>(read: (from: number, to: number) => PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export async function loadCopilotPage(access: NonNullable<Awaited<ReturnType<typeof getCopilotAccess>>>, now = new Date()): Promise<CopilotPageData> {
  const { supabase, user, org } = access;
  const orgId = org.organization_id;
  const admin = org.role === 'admin';
  const day = copilotDay(now);
  const cutoff = buildScheduledAt(copilotWindowStart(day), '00:00');
  // Follow the same primary funnel as /funil and the RM IA chat.
  const db: SupabaseClient = supabase; // appointments/stage_config are not in the checked-in generated types.
  const { data: funnel, error: funnelError } = await db
    .from('funnels').select('id, stages, stage_config')
    .eq('organization_id', orgId).is('deleted_at', null).limit(1).maybeSingle();
  if (funnelError) throw new Error(funnelError.message);
  const stages = parseStageConfig(funnel?.stage_config, funnel?.stages);
  const rows = funnel ? await collectRows((from, to) => {
    let query = supabase.from('opportunities')
      .select('id, title, stage, owner_id, value, expected_close_date, contact:contacts(email, phone)')
      .eq('organization_id', orgId).eq('funnel_id', funnel.id).is('deleted_at', null);
    if (!admin) query = query.eq('owner_id', user.id);
    return query.order('id').range(from, to);
  }) : [];
  const deals: CopilotDeal[] = rows.map((row) => ({
    id: row.id, title: row.title, ownerId: row.owner_id, stage: row.stage, value: row.value,
    expectedCloseDate: row.expected_close_date,
    contactEmail: row.contact?.email ?? null, contactPhone: row.contact?.phone ?? null,
  }));
  const appointments: CopilotAppointment[] = [];
  const records: CopilotRecord[] = [];
  const nowIso = now.toISOString();

  for (let start = 0; start < deals.length; start += BATCH) {
    const batch = deals.slice(start, start + BATCH);
    const ids = batch.map((deal) => deal.id);
    const activeIds = batch.filter((deal) => isCopilotActiveDeal(deal, stages)).map((deal) => deal.id);
    const [appointmentRows, logRows] = await Promise.all([
      activeIds.length
        ? collectRows<CopilotAppointment>((from, to) => db.from('appointments')
          .select('id, opportunity_id, tipo, scheduled_at')
          .eq('organization_id', orgId).eq('done', false).in('opportunity_id', activeIds)
          .or(`scheduled_at.gte.${nowIso},tipo.eq.followup`).order('id').range(from, to))
        : [],
      collectRows((from, to) => supabase.from('activity_logs')
        .select('entity_id, metadata')
        .eq('organization_id', orgId).eq('entity_type', COPILOT_ENTITY).in('entity_id', ids)
        .or(`created_at.gte.${cutoff},metadata->>nextStepDate.gte.${day}`).order('id').range(from, to)),
    ]);
    appointments.push(...appointmentRows);
    for (const log of logRows) {
      const record = parseCopilotRecord(log.entity_id, log.metadata);
      if (record) records.push(record);
    }
  }

  const byId = new Map(deals.map((deal) => [deal.id, deal]));
  const windowStart = copilotWindowStart(day);
  const allTasks = buildCopilotTasks(deals, appointments, records, stages, now);
  const mine = records.filter((row) => byId.get(row.dealId)?.ownerId === user.id);
  const { tasks, todayCount } = dailyCopilotQueue(
    allTasks.filter((task) => task.deal.ownerId === user.id), mine, day,
  );
  const history = mine.filter((row) => row.day >= windowStart && row.day <= day)
    .sort((a, b) => b.day.localeCompare(a.day) || a.dealId.localeCompare(b.dealId))
    .slice(0, 7)
    .map((row) => ({ ...row, title: byId.get(row.dealId)?.title ?? 'Negócio' }));

  let team: CopilotPageData['team'] = null;
  if (admin) {
    const members = await loadOrgMembers(orgId).catch(() => []);
    const names = new Map(members.map((member) => [member.user_id, memberDisplayName(member)]));
    const owners = new Map<string, { tasks: CopilotTask[]; records: CopilotRecord[] }>();
    const ownerEntry = (ownerId: string) => {
      const entry = owners.get(ownerId) ?? { tasks: [], records: [] };
      owners.set(ownerId, entry);
      return entry;
    };
    for (const task of allTasks) ownerEntry(task.deal.ownerId).tasks.push(task);
    for (const record of records) {
      const ownerId = byId.get(record.dealId)?.ownerId;
      if (ownerId && record.day >= windowStart && record.day <= day) ownerEntry(ownerId).records.push(record);
    }
    team = {
      summary: summarizeCopilot(records, day),
      feedback: records
        .filter((record) => record.outcome === 'not_relevant' && record.day >= windowStart && record.day <= day)
        .sort((a, b) => b.day.localeCompare(a.day) || a.dealId.localeCompare(b.dealId))
        .slice(0, 7)
        .map((record) => ({
          dealId: record.dealId, day: record.day,
          title: byId.get(record.dealId)?.title ?? 'Negócio', reason: record.reason ?? '',
        })),
      sellers: [...owners].map(([id, entry]) => {
        const priority = entry.tasks[0];
        return {
          id, name: id === user.id ? 'Você' : names.get(id) ?? 'Vendedor',
          pending: entry.tasks.length,
          summary: summarizeCopilot(entry.records, day),
          priority: priority ? { signal: priority.signal, title: priority.deal.title, dealId: priority.deal.id } : null,
        };
      }).sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name, 'pt-BR')),
    };
  }
  return { day, tasks, todayCount, canRecord: org.role !== 'viewer', history, team };
}
