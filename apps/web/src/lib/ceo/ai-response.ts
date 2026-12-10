/**
 * Response extraction, reasoning-leak protection, and truncation stitching
 * for OpenAI-compatible chat completion responses (Groq / DeepSeek).
 */

export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-v4-flash';

export type ExtractedChoice = {
  content: string;
  finishReason: string | null;
};

const THINK_BLOCK_RE = /<think>[\s\S]*?<\/think>/gi;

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

  // Deduplicate small overlap if the model repeated the last few words/chars.
  const maxOverlap = Math.min(80, a.length, b.length);
  for (let len = maxOverlap; len >= 12; len--) {
    if (a.slice(-len) === b.slice(0, len)) {
      return a + b.slice(len);
    }
  }

  // Decide spacing: if `a` ended mid-word/sentence without punctuation/newline, join cleanly.
  const endsWithNewline = first.endsWith('\n');
  const startsWithBlock = /^([•\-*\d]|\*\*|[⏰🧭🔥⚠️📋🎯📅])/.test(b);
  if (endsWithNewline || startsWithBlock) {
    return `${a}\n${b}`;
  }
  const needsSpace = !/[\s(\["'-]$/.test(a) && !/^[,.;:!?)\]"']/.test(b);
  return needsSpace ? `${a} ${b}` : `${a}${b}`;
}
