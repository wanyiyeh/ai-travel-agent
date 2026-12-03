import { formatDuration } from "@/types/itinerary";

export { formatDuration };

/** 0 is free; otherwise "JPY 1,400", or "JPY 2,000 起" when the amount is a floor. */
export function formatCost(amount: number, currency?: string, { from = false }: { from?: boolean } = {}) {
  if (amount === 0) return "免費";
  return [currency, amount.toLocaleString(), from ? "起" : undefined].filter(Boolean).join(" ");
}

export const TIME_OF_DAY_LABELS = {
  morning: "早上",
  afternoon: "下午",
  evening: "晚上",
} as const;

export type TimeOfDay = keyof typeof TIME_OF_DAY_LABELS;
