'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { COPILOT_ENTITY, OUTCOME_LABELS, copilotDay, validateCopilotInput } from '@/lib/ceo/copilot';
import { getCopilotAccess, loadCopilotPage, type CopilotPageData } from './copilot-data';

type SaveResult = { ok: true; alreadyRecorded: boolean } | { ok: false; error: string };

export async function getCopilotData(): Promise<{ data: CopilotPageData } | { error: string }> {
  try {
    const access = await getCopilotAccess();
    if (!access) return { error: 'O copiloto comercial não está disponível nesta organização.' };
    return { data: await loadCopilotPage(access) };
  } catch (error) {
    console.error('[ceo] Failed to load copilot data:', error);
    return { error: 'Não foi possível carregar a fila comercial. Tente novamente.' };
  }
}

export async function saveCopilotOutcome(input: unknown): Promise<SaveResult> {
  const parsed = validateCopilotInput(input, copilotDay(new Date()));
  if (!parsed) return { ok: false, error: 'Confira o resultado e a data. Se o dia mudou, atualize a fila.' };

  try {
    const access = await getCopilotAccess();
    if (!access || access.org.role === 'viewer') {
      return { ok: false, error: 'Seu acesso não permite registrar um resultado.' };
    }
    const { user, org, supabase } = access;
    const orgId = org.organization_id;
    // Even an admin only records their own queue. Team view is read-only.
    const { data: deal, error: dealError } = await supabase.from('opportunities')
      .select('id').eq('id', parsed.dealId).eq('organization_id', orgId)
      .eq('owner_id', user.id).is('deleted_at', null).maybeSingle();
    if (dealError) throw new Error(dealError.message);
    if (!deal) return { ok: false, error: 'Este negócio não está mais na sua carteira.' };

    // One result per day and opportunity, including concurrent or retried requests.
    const hash = createHash('sha256').update(`${COPILOT_ENTITY}/${orgId}/${deal.id}/${parsed.day}`).digest('hex');
    const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
    const { dealId, ...metadata } = parsed;
    const { data: inserted, error } = await supabase.from('activity_logs').upsert({
      id, organization_id: orgId, user_id: user.id, entity_id: dealId,
      entity_type: COPILOT_ENTITY, type: 'note', description: OUTCOME_LABELS[parsed.outcome],
      metadata: { ...metadata, version: 1 },
    }, { onConflict: 'id', ignoreDuplicates: true }).select('id').maybeSingle();
    if (error) throw new Error(error.message);

    revalidatePath('/ceo');
    return { ok: true, alreadyRecorded: !inserted };
  } catch (error) {
    console.error('[ceo] Failed to save copilot outcome:', error);
    return { ok: false, error: 'Não foi possível registrar o resultado. Tente novamente.' };
  }
}
