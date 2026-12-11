'use client';

import { useState } from 'react';
import type { CeoPageData } from '@/app/ceo/actions';
import { useIsPaneActive } from '@/lib/nav/pane-activity';
import { CeoChat } from './CeoChat';
import { CeoCopilot } from './CeoCopilot';

export function CeoWorkspace({ pageData, startInPilot }: { pageData: CeoPageData; startInPilot: boolean }) {
  const [pilot, setPilot] = useState(startInPilot);
  const paneActive = useIsPaneActive();
  return (
    <>
      <div className="ceo-pilot-nav" role="group" aria-label="Modo do RainMaker IA">
        <button type="button" aria-pressed={!pilot} onClick={() => setPilot(false)}>Chat IA</button>
        <button type="button" aria-pressed={pilot} onClick={() => setPilot(true)}>Hoje</button>
      </div>
      <div className="ceo-pilot-chat" hidden={pilot}><CeoChat pageData={pageData} /></div>
      <CeoCopilot active={pilot && paneActive} />
    </>
  );
}
