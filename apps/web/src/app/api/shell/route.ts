import { NextResponse, type NextRequest } from 'next/server';
import { getBillingSummary } from '@/app/billing/actions';
import { getUnreadEmailCount } from '@/app/emails/actions';
import { listTrashedOpportunities } from '@/app/funil/actions';
import { getSessionContext } from '@/lib/org/session-context';

const headers = { 'Cache-Control': 'private, no-store' };

/**
 * Leituras de fundo do menu. Não entram na fila de Server Actions do Next 15:
 * um clique de aba no meio de uma action deixa o roteador preso até recarregar.
 */
export async function GET(request: NextRequest) {
  const { user, org } = await getSessionContext();
  if (!user || !org) return NextResponse.json(null, { status: 401, headers });

  const query = request.nextUrl.searchParams;
  switch (query.get('resource')) {
    case 'billing':
      return NextResponse.json(await getBillingSummary(), { headers });
    case 'unread':
      return NextResponse.json(await getUnreadEmailCount(), { headers });
    case 'trash': {
      const funnelId = query.get('funnelId');
      if (!funnelId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(funnelId)) {
        return NextResponse.json(null, { status: 400, headers });
      }
      const rows = await listTrashedOpportunities(funnelId);
      return NextResponse.json(rows.length, { headers });
    }
    default:
      return NextResponse.json(null, { status: 400, headers });
  }
}
