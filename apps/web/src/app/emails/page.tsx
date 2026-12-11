import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getOrgPlanContext } from '@/lib/billing/org-plan-limits';
import { getSessionContext } from '@/lib/org/session-context';
import { PlanUpgradeGate } from '@/components/billing/PlanUpgradeGate';
import { EmailsView } from '@/components/emails/EmailsView';
import { getEmailsData } from './actions';
import './emails.css';

export default async function EmailsPage() {
  const { supabase, user, org } = await getSessionContext();
  if (!user || !org) redirect('/login');

  const planCtx = await getOrgPlanContext(supabase, org.organization_id);
  if (!planCtx.limits.emails_enabled) {
    return <PlanUpgradeGate feature="E-mails integrados" planName={planCtx.planName} />;
  }

  const data = await getEmailsData();
  if (!data) redirect('/login');

  return (
    <Suspense fallback={null}>
      <EmailsView data={data} />
    </Suspense>
  );
}
