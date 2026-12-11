'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { TrashPanel } from '@/components/funnel/TrashPanel';
import { fetchShellStatus } from '@/lib/nav/shell-status';
import { useFunnelChromeOptional } from '@/lib/funnel/funnel-chrome-context';

export function FunnelHeaderTools() {
  const visualPath = usePathname();
  const chrome = useFunnelChromeOptional();
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashCount, setTrashCount] = useState(0);

  useEffect(() => {
    if (!chrome?.active || !chrome.funnelId) {
      setTrashCount(0);
      return;
    }

    const request = new AbortController();
    void fetchShellStatus<number>('trash', { funnelId: chrome.funnelId, signal: request.signal })
      .then((count) => {
        if (!request.signal.aborted) setTrashCount(count);
      })
      .catch(() => {
        if (!request.signal.aborted) setTrashCount(0);
      });

    return () => request.abort();
  }, [chrome?.active, chrome?.funnelId, trashOpen]);

  if (!visualPath.startsWith('/funil') || !chrome?.active || chrome.stages.length === 0) {
    return null;
  }

  return (
    <>
      <div className="header-funnel-tools">
        <input
          type="search"
          className="header-search-box"
          placeholder="Buscar deals…"
          value={chrome.search}
          onChange={(e) => chrome.setSearch(e.target.value)}
          aria-label="Buscar deals"
        />
        <button
          type="button"
          className="btn-trash"
          onClick={() => setTrashOpen(true)}
          title="Lixeira"
          aria-label="Abrir lixeira"
        >
          🗑️
          {trashCount > 0 && <span className="btn-trash-badge">{trashCount}</span>}
        </button>
        <button type="button" className="btn-new-deal" onClick={chrome.openNewDeal}>
          <span className="btn-new-deal-full">+ Novo deal</span>
          <span className="btn-new-deal-short" aria-hidden="true">
            +
          </span>
        </button>
      </div>

      <TrashPanel
        open={trashOpen}
        funnelId={chrome.funnelId}
        stageConfig={chrome.stageConfig}
        userRole={chrome.userRole}
        currentUserId={chrome.currentUserId}
        onClose={() => setTrashOpen(false)}
        onCountChange={setTrashCount}
      />
    </>
  );
}
