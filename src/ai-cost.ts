// What a Claude call cost, from the usage block every Messages API response
// carries. Prices are Anthropic first-party API rates in US$ per million
// tokens (cache writes at 1.25x input for the default 5-minute cache).
// Update this table when Anthropic changes prices or we use a new model.

export interface ClaudePrice {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

export const CLAUDE_PRICES: Record<string, ClaudePrice> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
};

// Rupees per US$ for showing costs to the team. Rough on purpose.
export const USD_TO_INR = 88;

// The usage fields of a Messages API response (snake_case as the API sends them).
export interface ClaudeUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export interface AiCostLine {
  step: string; // e.g. "facts", "analysis"
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  usd: number;
  // true when the model isn't in CLAUDE_PRICES and usd is 0
  unpriced?: boolean;
}

// Dated ids ("claude-haiku-4-5-20251001") price as their base model.
export function claudePrice(model: string): ClaudePrice | null {
  if (CLAUDE_PRICES[model]) return CLAUDE_PRICES[model];
  const base = model.replace(/-\d{8}$/, "");
  return CLAUDE_PRICES[base] ?? null;
}

export function aiCostLine(step: string, model: string, usage: ClaudeUsage): AiCostLine {
  const p = claudePrice(model);
  const line: AiCostLine = {
    step,
    model,
    inputTokens: usage.input_tokens ?? 0,
    outputTokens: usage.output_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    usd: 0,
  };
  if (!p) return { ...line, unpriced: true };
  line.usd =
    (line.inputTokens * p.input +
      line.outputTokens * p.output +
      line.cacheWriteTokens * p.cacheWrite +
      line.cacheReadTokens * p.cacheRead) /
    1_000_000;
  return line;
}

export function totalUsd(lines: AiCostLine[]): number {
  return lines.reduce((s, l) => s + l.usd, 0);
}

export function formatInr(usd: number): string {
  const inr = usd * USD_TO_INR;
  return inr < 10 ? `₹${inr.toFixed(1)}` : `₹${Math.round(inr)}`;
}
