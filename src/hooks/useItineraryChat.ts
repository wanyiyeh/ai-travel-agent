"use client";

import { useCallback, useState } from "react";
import type { ChatMessageView } from "@/lib/chat/conversation";
import type { ChatAllowance } from "@/lib/quota";
import type { ShownName } from "@/lib/chat/context";
import type { PlaceChoice } from "@/lib/chat/changePlan";
import type { PickerRequest } from "@/lib/chat/proposals";
import type {
  CityPreview,
  RestructureRequest,
} from "@/lib/chat/restructureProposal";

// The chat panel's calls (PLAN-004): load the conversation, send a message,
// and confirm, cancel or report the pick for a proposal card.

export type ProposalStatus =
  "pending" | "applying" | "applied" | "cancelled" | "stale" | "failed";

/** What a new search for one step's places came to. */
export type SearchResult =
  { ok: true; notes: string[] } | { ok: false; error: string };

export interface DecisionResult {
  status?: ProposalStatus;
  /** A change that needs a pick: which picker to open. */
  picker?: PickerRequest;
  /** A restructure: what to send to the restructure route, and what it will do. */
  restructure?: { request: RestructureRequest; preview: CityPreview[] };
  /** A day whose transport lines to recalculate, as after a drag (an older one-step card). */
  recalculateDayId?: string | null;
  /** The days a change plan touched, whose transport lines to recalculate. */
  recalculateDayIds?: string[];
  /** What a confirmed change couldn't do: a must-see place left out (ADR-0037). */
  notes?: string[];
  error?: string;
}

// The server streams a reply as one JSON object per line (#408); see
// ChatStreamEvent in src/lib/chat/conversation.ts.
const STREAM_TYPE = "application/x-ndjson";
const TOO_FAST = "操作太頻繁了，請稍等一下再試。";
/** The card on screen isn't the stored one any more: reload, and say so. */
const OUT_OF_DATE: Record<string, string> = {
  proposal_resolved: "這個提案已經處理過了，已更新成最新的狀態。",
  proposal_changed: "選項剛剛在別處更新過，已換成最新的，請看過再確認。",
  invalid_choice: "選項剛剛在別處更新過，已換成最新的，請看過再確認。",
};
const UNAVAILABLE = "助理暫時無法回覆，請稍後再試。";

type SendResult = { messages: ChatMessageView[]; allowance: ChatAllowance };

/** Reads a streamed reply, handing each progress line on; resolves to its result. */
async function readStream(
  res: Response,
  onProgress: (text: string) => void,
): Promise<SendResult> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error(UNAVAILABLE);
  const decoder = new TextDecoder();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffered += decoder.decode(value, { stream: !done });
    const lines = buffered.split("\n");
    buffered = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as
        { progress: string } | { result: SendResult } | { error: string };
      if ("progress" in event) onProgress(event.progress);
      else if ("result" in event) return event.result;
      else throw new Error(event.error || UNAVAILABLE);
    }
    if (done) throw new Error(UNAVAILABLE);
  }
}

async function errorOf(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? fallback;
}

export function useItineraryChat(itineraryId: string) {
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [allowance, setAllowance] = useState<ChatAllowance | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  // What the assistant is doing while it answers, e.g. 「查第 2 天…」.
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signInRequired, setSignInRequired] = useState(false);
  // A public example's conversation, shown to someone other than its owner.
  const [readOnly, setReadOnly] = useState(false);
  // What each card said, names included, when it was confirmed: once the
  // change is applied its place may be gone from the trip. Kept for this
  // visit only; Google's names aren't stored (ADR-0004).
  const [confirmedLabels, setConfirmedLabels] = useState<
    Record<string, string>
  >({});
  const rememberLabel = useCallback((proposalId: string, label: string) => {
    setConfirmedLabels((prev) => ({ ...prev, [proposalId]: label }));
  }, []);

  const forgetLabel = useCallback((proposalId: string) => {
    setConfirmedLabels((prev) => {
      const next = { ...prev };
      delete next[proposalId];
      return next;
    });
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/itinerary/${itineraryId}/chat`);
      if (res.status === 403) {
        setSignInRequired(true);
        return;
      }
      if (!res.ok) throw new Error(await errorOf(res, "無法載入對話"));
      const body = (await res.json()) as {
        messages: ChatMessageView[];
        allowance: ChatAllowance | null;
        readOnly?: boolean;
      };
      setMessages(body.messages);
      setAllowance(body.allowance);
      setReadOnly(Boolean(body.readOnly));
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入對話");
    } finally {
      setLoaded(true);
    }
  }, [itineraryId]);

  /** Resolves true when the message went through; on failure the caller keeps the text for a retry. */
  const send = useCallback(
    async (message: string, shownNames: ShownName[]): Promise<boolean> => {
      setSending(true);
      setProgress(null);
      setError(null);
      try {
        const res = await fetch(`/api/v1/itinerary/${itineraryId}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: STREAM_TYPE },
          body: JSON.stringify({ message, shownNames }),
        });
        if (res.status === 429) {
          // Over the quota: nothing was charged; show the reason and refresh the counts.
          setError(await errorOf(res, "今天的聊天次數已用完"));
          void load();
          return false;
        }
        if (!res.ok) throw new Error(await errorOf(res, UNAVAILABLE));
        const body = res.headers.get("content-type")?.includes(STREAM_TYPE)
          ? await readStream(res, setProgress)
          : ((await res.json()) as SendResult);
        setMessages((prev) => [...prev, ...body.messages]);
        setAllowance(body.allowance);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : UNAVAILABLE);
        return false;
      } finally {
        setSending(false);
        setProgress(null);
      }
    },
    [itineraryId, load],
  );

  const updateProposal = useCallback(
    (proposalId: string, patch: { status?: string; params?: unknown }) => {
      setMessages((prev) =>
        prev.map((m) => ({
          ...m,
          proposals: m.proposals.map((p) =>
            p.id === proposalId ? { ...p, ...patch } : p,
          ),
        })),
      );
    },
    [],
  );

  const postProposal = useCallback(
    async <T extends object>(proposalId: string, payload: object) => {
      const res = await fetch(
        `/api/v1/itinerary/${itineraryId}/chat/proposals/${proposalId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = (await res.json().catch(() => ({}))) as Partial<T> & {
        status?: ProposalStatus;
        code?: string;
        error?: string;
      };
      if (body.status && body.status !== "pending")
        updateProposal(proposalId, { status: body.status });
      if (body.code && OUT_OF_DATE[body.code]) {
        body.error = OUT_OF_DATE[body.code];
        await load();
      }
      // The rate limit answers in English, before the route and without a code.
      if (res.status === 429 && !body.code) body.error = TOO_FAST;
      return { ok: res.ok, body };
    },
    [itineraryId, load, updateProposal],
  );

  const decide = useCallback(
    async (
      proposalId: string,
      decision: "confirm" | "cancel" | "picked",
      choices?: PlaceChoice[],
    ): Promise<DecisionResult> => {
      try {
        const { ok, body } = await postProposal<DecisionResult>(proposalId, {
          decision,
          ...(choices?.length && { choices }),
        });
        return ok
          ? body
          : { ...body, error: body.error ?? "沒辦法處理這個提案" };
      } catch {
        return { error: "沒辦法處理這個提案，請稍後再試" };
      }
    },
    [postProposal],
  );

  /** 「其他」: finds one step's places again and puts them on its card (PLAN-018). */
  const searchPlaces = useCallback(
    async (
      proposalId: string,
      step: number,
      request: string,
    ): Promise<SearchResult> => {
      const failed = "暫時無法重新找地點，請稍後再試。";
      try {
        const { ok, body } = await postProposal<{
          params: unknown;
          notes: string[];
          allowance: ChatAllowance;
        }>(proposalId, { decision: "search", step, request });
        // Shows today's limit on every card, not only this one.
        if (body.code === "quota_exceeded") void load();
        if (!ok || !body.params)
          return { ok: false, error: body.error ?? failed };
        updateProposal(proposalId, { params: body.params });
        if (body.allowance) setAllowance(body.allowance);
        return { ok: true, notes: body.notes ?? [] };
      } catch {
        return { ok: false, error: failed };
      }
    },
    [postProposal, load, updateProposal],
  );

  return {
    messages,
    allowance,
    loaded,
    sending,
    progress,
    error,
    signInRequired,
    readOnly,
    confirmedLabels,
    rememberLabel,
    forgetLabel,
    load,
    send,
    decide,
    searchPlaces,
    setError,
  };
}
