/**
 * Smoke test for CEO action-card parsing (mirrors lib/ceo/action-cards.ts).
 * Run: node apps/web/scripts/smoke-action-cards.mjs
 */

const UUID_A = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const UUID_B = '11111111-2222-3333-4444-555555555555';
const UUID_C = '99999999-8888-7777-6666-555555555555';

const ACTIONS_FENCE_RE = /```(?:rm-actions|json)?\s*\n([\s\S]*?)```/i;

function extract(raw) {
  const fence = raw.match(ACTIONS_FENCE_RE);
  if (!fence) return { body: raw.trim(), blob: null };
  return { body: raw.replace(fence[0], '').trim(), blob: fence[1].trim() };
}

const sample = `Organize a semana.

1. **Acme** [id:${UUID_A}]
→ Ligar até sexta

\`\`\`rm-actions
{"actions":[
  {"kind":"schedule","opportunityId":"${UUID_A}","tipo":"ligacao","title":"Ligar Acme","scheduledAt":"2026-12-12T10:00:00-03:00","dealName":"Acme"},
  {"kind":"complete","appointmentId":"${UUID_B}","title":"Reunião","dealName":"Beta"},
  {"kind":"reschedule","appointmentId":"${UUID_C}","scheduledAt":"2026-12-13","title":"Retorno"},
  {"kind":"schedule","opportunityId":"not-a-uuid","tipo":"ligacao","title":"Hack","scheduledAt":"2026-12-12T10:00:00-03:00"}
]}
\`\`\`
`;

const { body, blob } = extract(sample);
if (!blob) throw new Error('fence not found');
if (body.includes('rm-actions')) throw new Error('fence not stripped from body');

const parsed = JSON.parse(blob);
const dealIds = new Set([UUID_A]);
const appointmentIds = new Set([UUID_B, UUID_C]);

const actions = parsed.actions.filter((a) => {
  if (a.kind === 'schedule') return dealIds.has(a.opportunityId);
  return appointmentIds.has(a.appointmentId);
});

if (actions.length !== 3) throw new Error(`expected 3 grounded actions, got ${actions.length}`);
if (actions.some((a) => a.opportunityId === 'not-a-uuid')) throw new Error('invalid id leaked');

console.log('smoke-action-cards: ok', { actions: actions.length, bodyPreview: body.slice(0, 40) });
