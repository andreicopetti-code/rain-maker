'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { BillingSummary } from '@/app/billing/actions';
import { fetchShellStatus } from '@/lib/nav/shell-status';

export function SubscriptionBanner() {
  const [summary, setSummary] = useState<BillingSummary | null>(null);

  useEffect(() => {
    const request = new AbortController();
    void fetchShellStatus<BillingSummary | null>('billing', { signal: request.signal })
      .then((summary) => {
        if (!request.signal.aborted) setSummary(summary);
      })
      .catch(() => {
        /* O aviso de plano não pode travar a troca de tela. */
      });
    return () => request.abort();
  }, []);

  if (!summary) return null;

  if (!summary.hasAccess && summary.blockReason) {
    return (
      <div className="subscription-banner subscription-banner--danger">
        <span className="subscription-banner-text">{summary.blockReason}</span>
        {summary.canManageBilling ? (
          <Link href="/billing" className="subscription-banner-btn" prefetch={false}>
            Assinar agora
          </Link>
        ) : (
          <span className="subscription-banner-text" style={{ fontSize: 12 }}>
            Fale com o admin da conta.
          </span>
        )}
      </div>
    );
  }

  if (summary.isPastDue) {
    return (
      <div className="subscription-banner subscription-banner--danger">
        <span className="subscription-banner-text">
          Pagamento pendente — atualize seu cartão para evitar interrupção.
        </span>
        {summary.canManageBilling && (
          <Link href="/billing" className="subscription-banner-btn" prefetch={false}>
            Regularizar
          </Link>
        )}
      </div>
    );
  }

  if (summary.showUpgradeBanner && summary.isTrial) {
    const days = summary.daysLeftInTrial ?? 0;
    return (
      <div className="subscription-banner">
        <span className="subscription-banner-text">
          {days === 0
            ? 'Seu trial expira hoje.'
            : `Seu trial expira em ${days} dia${days === 1 ? '' : 's'}.`}
          {' '}Assine para não perder seus deals.
        </span>
        {summary.canManageBilling && (
          <Link href="/billing" className="subscription-banner-btn" prefetch={false}>
            Ver planos
          </Link>
        )}
      </div>
    );
  }

  return null;
}
