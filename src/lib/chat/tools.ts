import { z } from "zod";
import { LlmToolError, type LlmTool } from "@/lib/llm";
import { wrapUntrusted } from "@/lib/untrustedInput";
import { dayLoads, daySummary } from "@/lib/chat/context";
import { GetPlaceInput, placeFacts } from "@/lib/chat/placeFacts";

// The chat assistant's read-only tools (PLAN-007, ADR-0016): the model gets
// an overview of the trip and looks up the details it needs. They read the
// days already in memory, never the database or an outside API, and give
// back only what tripSummary would (no Google content, ADR-0008). Results
// carry city names the traveler typed, so they are wrapped as data (R7).
// An OpenStreetMap trip also gets get_place (PLAN-012, ADR-0036): one
// place's saved OSM facts. A Google trip never does: its fields can't reach
// the model.

const GetDayInput = z.object({
  dayNumber: z.number().int().describe("第幾天，從 1 開始"),
});
const CompareDaysInput = z.object({});

export function chatTools(
  days: unknown,
  departureDate: string,
  { osm = false }: { osm?: boolean } = {},
): LlmTool[] {
  const dayCount = Array.isArray(days) ? days.length : 0;
  const getDay: LlmTool<typeof GetDayInput> = {
    name: "get_day",
    description:
      "查某一天的細節：每一站的時段、停留時間、是否是城市間交通或旅客預訂的固定行程，以及餐點、住宿、天氣。回答某天的安排、某站在什麼時段之前先查。",
    input: GetDayInput,
    run: ({ dayNumber }) => {
      const section = daySummary(days, departureDate, dayNumber);
      if (!section)
        throw new LlmToolError(
          `沒有第${dayNumber}天，這趟行程共 ${dayCount} 天`,
        );
      return wrapUntrusted(section);
    },
  };
  const compareDays: LlmTool<typeof CompareDaysInput> = {
    name: "compare_days",
    description:
      "列出每一天的景點數（不含城市間交通）與總停留分鐘，數字由程式計算。問哪天最趕、最輕鬆、哪天景點最多時用這個，不要自己加總。",
    input: CompareDaysInput,
    run: () => {
      const lines = dayLoads(days, departureDate).map(
        (d) => `${d.heading}：${d.stops} 站，總停留 ${d.stayMinutes} 分鐘`,
      );
      return wrapUntrusted(lines.join("\n") || "這趟行程沒有任何一天");
    },
  };
  const getPlace: LlmTool<typeof GetPlaceInput> = {
    name: "get_place",
    description:
      "查行程裡一個地點本身的資料：介紹、料理種類、營業時間，以及行程那一天有沒有營業（由程式判斷）。旅客問某一站、某一餐或住宿是什麼地方、幾點開、那天有沒有開時用這個；一次查一個地點，問好幾個就呼叫好幾次。",
    input: GetPlaceInput,
    run: (input) => wrapUntrusted(placeFacts(days, departureDate, input)),
  };
  return (
    osm ? [getDay, compareDays, getPlace] : [getDay, compareDays]
  ) as LlmTool[];
}
