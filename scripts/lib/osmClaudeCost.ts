// The estimate osm-score and osm-access print before anything is paid for.

// claude-haiku-5-5 list prices per million tokens (claude-api reference,
// 2026-11).
const INPUT_USD_PER_MTOK = 0.1;
const OUTPUT_USD_PER_MTOK = 0.5;
// A Chinese, Japanese or Korean character is about a token, other text about
// three and a half characters a token.
const ASCII_CHARS_PER_TOKEN = 3.5;
/** A guess at the thinking a request adds, for the estimate's upper end. */
export const THINKING_TOKENS_GUESS = 4000;

export function estimateTokens(text: string): number {
  const cjk = (text.match(/[　-鿿가-힯]/g) ?? []).length;
  return Math.round(cjk + (text.length - cjk) / ASCII_CHARS_PER_TOKEN);
}

export const usd = (input: number, output: number) =>
  (input * INPUT_USD_PER_MTOK + output * OUTPUT_USD_PER_MTOK) / 1e6;
