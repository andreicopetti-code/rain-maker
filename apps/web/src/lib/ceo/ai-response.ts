/**
 * Response extraction, reasoning-leak protection, model fallback helpers,
 * and truncation stitching for OpenAI-compatible chat completion responses.
 */

/**
 * Active Groq Free/Developer-tier models (Dec 2026):
 * - qwen/qwen3.8-27b: zero reasoning tokens by default, 450 tps, 131K context.
 * - openai/gpt-oss-120b: production flagship, 500 tps (proven on standard keys).
 * - openai/gpt-oss-20b: 1,000 tps, separate 8K TPM bucket — fast for JSON action extraction.
 * Note: llama-3.3-70b-versatile moved to Enterprise ("Contact Sales") on GroqCloud.
 */
export const DEFAULT_GROQ_MODEL = 'qwen/qwen3.8-27b';
export const GROQ_ANALYSIS_MODELS = [
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
] as const;
export const GROQ_ACTION_MODELS = [
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
] as const;
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-v4-flash';

export type ExtractedChoice = {
  content: string;
  finishReason: string | null;
};

const THINK_BLOCK_RE = /<think>[\s\S]*?(?:<\/think>|$)/gi;

/** Detect upstream errors caused by model access/deprecation/unsupported model ID. */
export function isModelUnavailableError(status: number, rawError: string): boolean {
  const msg = rawError.toLowerCase();
  if (status === 404 || status === 403) return true;
  return (
    msg.includes('model_not_found') ||
    msg.includes('does not exist') ||
    msg.includes('do not have access') ||
    msg.includes('decommissioned') ||
    msg.includes('not supported') ||
    msg.includes('contact sales') ||
    (status === 400 && msg.includes('model'))
  );
}

/**
 * Extract ONLY visible assistant content — never fall back to reasoning_content
 * or reasoning fields, which contain internal English scratchpads.
 */
export function extractVisibleChoice(data: Record<string, unknown>): ExtractedChoice {
  const choices = data.choices as
    | Array<{
        finish_reason?: string | null;
        message?: {
          content?: string | null;
        };
        text?: string | null;
      }>
    | undefined;

  const first = choices?.[0];
  const raw =
    typeof first?.message?.content === 'string'
      ? first.message.content
      : typeof first?.text === 'string'
        ? first.text
        : '';

  const cleaned = raw.replace(THINK_BLOCK_RE, '').trim();
  const finishReason =
    typeof first?.finish_reason === 'string' ? first.finish_reason : null;

  return { content: cleaned, finishReason };
}

/** Detect English internal chain-of-thought dumps that must never be shown to users. */
export function looksLikeReasoningDump(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  const lower = t.toLowerCase();

  const cotSignals = [
    'we need to produce',
    'the user wants',
    'the user asks',
    'i need to',
    'let me check',
    "let's analyze",
    "let's check",
    'check the rules',
    'looking at the data',
    'first, let',
    'so today is',
    'chain of thought',
    'step by step',
    'from data:',
    'rm-actions',
  ];
  const hits = cotSignals.filter((s) => lower.includes(s)).length;
  if (hits >= 2) return true;

  const ptMarks = (
    t.match(/[áàâãéêíóôõúç]|negócio|compromisso|carteira|etapa|proposta|fechamento|semana/gi) ||
    []
  ).length;
  const enMarks = (
    t.match(/\b(the|and|with|from|that|this|have|need|looking|today|week|businesses|appointments)\b/gi) ||
    []
  ).length;
  return enMarks >= 8 && ptMarks <= 2;
}

/** Stitch a finish_reason=length continuation onto the partial first reply. */
export function stitchContinuation(first: string, continuation: string): string {
  const a = first.trimEnd();
  const b = continuation.trimStart();
  if (!a) return b;
  if (!b) return a;

  const maxOverlap = Math.min(80, a.length, b.length);
  for (let len = maxOverlap; len >= 12; len--) {
    if (a.slice(-len) === b.slice(0, len)) {
      return a + b.slice(len);
    }
  }

  const endsWithNewline = first.endsWith('\n');
  const startsWithBlock = /^([•\-*\d]|\*\*|[⏰🧭🔥⚠️📋🎯📅])/.test(b);
  if (endsWithNewline || startsWithBlock) {
    return `${a}\n${b}`;
  }
  const needsSpace = !/[\s(\["'-]$/.test(a) && !/^[,.;:!?)\]"']/.test(b);
  return needsSpace ? `${a} ${b}` : `${a}${b}`;
}
