import { useState, useCallback } from "react";
import type { Itinerary, Day } from "@/types/itinerary";
import type { FlightInfo, TripPreferences } from "@/lib/schemas";

type StreamingState =
  "idle" | "connecting" | "streaming" | "complete" | "error";

// Rule-engine path preview (plan/hybrid-rule-engine-scheduling.md Phase 5(c))
// — sent as a "plan" SSE event once planTrip() resolves, well before the
// itinerary itself is ready. Defined locally rather than imported from
// @/lib/assembleItineraryDays to keep this client hook decoupled from that
// server-only module.
export type TripPlanPreview = {
  title: string;
  currency: string;
  cities: Array<{ name: string; days: number }>;
  /** Where the trip's places come from; the preview's attribution follows it (#479). */
  placeSource?: "google" | "osm";
};

export function useStreamingGenerate() {
  const [state, setState] = useState<StreamingState>("idle");
  const [partialData, setPartialData] = useState<string>("");
  const [plan, setPlan] = useState<TripPlanPreview | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [result, setResult] = useState<Itinerary | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [retryInfo, setRetryInfo] = useState<{
    attempt: number;
    maxAttempts: number;
  } | null>(null);

  const generate = useCallback(
    async (
      prompt: string,
      flightInfo: FlightInfo,
      preferences?: TripPreferences,
      turnstileToken?: string,
    ) => {
      setState("connecting");
      setPartialData("");
      setPlan(null);
      setDays([]);
      setResult(null);
      setId(null);
      setError("");
      setRetryInfo(null);

      try {
        const response = await fetch("/api/v1/generate-stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            flightInfo,
            preferences,
            turnstileToken,
          }),
        });

        if (response.status === 400) {
          throw new Error("輸入的行程資料不符合限制，請檢查日期與風格描述");
        }
        if (response.status === 403) {
          const body = await response.json().catch(() => null);
          throw new Error(
            body?.error || "人機驗證沒有通過，請重新整理頁面後再試一次。",
          );
        }
        if (response.status === 401) {
          throw new Error("請先用右上角的「用 Google 登入」，才能生成行程");
        }
        if (response.status === 429) {
          // Another generation still running, a usage quota (plan/access-control.md
          // §2), or the per-IP burst limit.
          const body = await response.json().catch(() => null);
          throw new Error(
            body?.code === "quota_exceeded"
              ? body.error // already a user-facing message saying which limit was hit
              : body?.error === "A generation is already in progress"
                ? "已有一個行程正在生成，請等它完成後再試"
                : "今天的生成次數已達上限，請稍後再試",
          );
        }
        if (!response.ok) {
          throw new Error("Failed to connect to streaming API");
        }

        if (!response.body) {
          throw new Error("Response body is null");
        }

        setState("streaming");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();

          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          // 最後一行可能不完整，留在 buffer 等下一個 chunk
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const data = JSON.parse(line.substring(6));

              if (data.type === "chunk") {
                setPartialData(data.content);
              } else if (data.type === "plan") {
                setPlan({
                  title: data.title,
                  currency: data.currency,
                  cities: data.cities,
                  placeSource: data.placeSource === "osm" ? "osm" : "google",
                });
              } else if (data.type === "day") {
                setDays((prev) => [...prev, data.day]);
              } else if (data.type === "retry") {
                // Server found an issue with the previous attempt and is
                // regenerating from scratch — clear stale partial content
                // (both the old chunk-based preview and the rule-engine
                // path's plan/day preview, whichever was in use) so nothing
                // shows a mix of two attempts.
                setPartialData("");
                setPlan(null);
                setDays([]);
                setRetryInfo({
                  attempt: data.attempt,
                  maxAttempts: data.maxAttempts,
                });
              } else if (data.type === "complete") {
                setResult(data.data);
                setId(data.id || null);
                setState("complete");
              } else if (data.type === "error") {
                // `details` only carries validation codes for the generated
                // itinerary; unexpected failures carry a requestId instead,
                // which matches the server log line.
                setError(
                  data.error +
                    (data.details ? `：${data.details}` : "") +
                    (data.requestId ? `（錯誤代碼 ${data.requestId}）` : ""),
                );
                setState("error");
              }
            } catch {
              // 略過無法解析的行（不完整的 chunk 殘留）
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "發生未知錯誤");
        setState("error");
      }
    },
    [],
  );

  const reset = useCallback(() => {
    setState("idle");
    setPartialData("");
    setPlan(null);
    setDays([]);
    setResult(null);
    setId(null);
    setError("");
    setRetryInfo(null);
  }, []);

  return {
    state,
    partialData,
    plan,
    days,
    result,
    id,
    error,
    retryInfo,
    generate,
    reset,
    isLoading: state === "connecting" || state === "streaming",
  };
}
