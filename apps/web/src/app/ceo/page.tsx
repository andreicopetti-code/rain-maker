import { redirect } from 'next/navigation';
import { PlanUpgradeGate } from '@/components/billing/PlanUpgradeGate';
import { getSessionContext } from '@/lib/org/session-context';
import { getCeoPageData } from './actions';
import { CeoChat } from '@/components/ceo/CeoChat';
import { CeoWorkspace } from '@/components/ceo/CeoWorkspace';
import { copilotPilotEnabled } from './copilot-data';

export const maxDuration = 60;

export default async function CeoPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const { user } = await getSessionContext();
  if (!user) redirect('/login');

  const result = await getCeoPageData();

  if ('error' in result) {
    return (
      <div className="board-page">
        <div style={{ margin: 24, padding: 20, borderRadius: 12, background: 'var(--red-bg)', color: 'var(--red)', border: '1px solid #FCA5A5', fontSize: 14 }}>
          <strong>Erro ao carregar o RainMaker IA:</strong> {result.error}
        </div>
      </div>
    );
  }

  if (!result.ceoBrainEnabled) {
    return <PlanUpgradeGate feature="RainMaker IA" planName={result.planName} />;
  }

  const pilot = copilotPilotEnabled(result.orgId);
  const startInPilot = pilot && (await searchParams).view === 'hoje';
  return (
    <div className="board-page">
      {pilot ? <CeoWorkspace pageData={result} startInPilot={startInPilot} /> : <CeoChat pageData={result} />}
    </div>
  );
}
