-- Índices das consultas que a navegação faz em toda troca de tela.
-- Parciais, para bater com o filtro deleted_at IS NULL / done = false já usado no app.

CREATE INDEX IF NOT EXISTS idx_opportunities_funnel_active
  ON public.opportunities (funnel_id, sort_order, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_opportunities_owner_funnel_active
  ON public.opportunities (owner_id, funnel_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_funnels_org_active
  ON public.funnels (organization_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_contacts_org_active_name
  ON public.contacts (organization_id, name)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_opportunity_open
  ON public.appointments (opportunity_id, scheduled_at)
  WHERE done = false;

CREATE INDEX IF NOT EXISTS idx_appointments_org_open_schedule
  ON public.appointments (organization_id, scheduled_at)
  WHERE done = false;

CREATE INDEX IF NOT EXISTS idx_appointments_org_scheduled
  ON public.appointments (organization_id, scheduled_at);

CREATE INDEX IF NOT EXISTS idx_appointments_opportunity_scheduled
  ON public.appointments (opportunity_id, scheduled_at);
