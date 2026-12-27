"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import EditableItineraryCard from "@/components/EditableItineraryCard";
import ItineraryMap from "@/components/ItineraryMap";
import OsmTripMap from "@/components/OsmTripMap";
import TrashView from "@/components/TrashView";
import { UnplacedWantedCard } from "@/components/UnplacedWantedCard";
import GuestNotice from "@/components/GuestNotice";
import { signIn } from "next-auth/react";
import { calculateDayTotalCost, hasAnyStopCost } from "@/lib/costCalculations";
import {
  collectPlaceNames,
  daysMissingNames,
  withPlaceNames,
  type PlaceNameBook,
} from "@/lib/placeNamesClient";
import { AIRPORTS } from "@/lib/airports";
import { useAirportOptions } from "@/hooks/useAirportOptions";
import { ExchangeRateCredit } from "@/components/DataSourceCredits";
import MoreMenu, { type MoreMenuItem } from "@/components/MoreMenu";
import ResponsiveDialog from "@/components/ResponsiveDialog";
import { PlaceSourceProvider } from "@/components/PlaceSourceContext";
import ChatPanel from "@/components/chat/ChatPanel";
import { useItineraryChat } from "@/hooks/useItineraryChat";
import type { PickerRequest } from "@/lib/chat/proposals";

const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
  JPY: 0.21,
  KRW: 0.023,
  CNY: 4.4,
  HKD: 4.1,
  SGD: 24,
  AUD: 21,
  USD: 32,
  EUR: 35,
  GBP: 41,
  THB: 0.93,
  VND: 0.0013,
};

// How long "Download PDF" waits for lazy-loaded photos before printing anyway.
const PRINT_IMAGE_WAIT_MS = 5000;

interface ViewContentProps {
  id: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ItineraryData = any;

export default function ViewContent({ id }: ViewContentProps) {
  const [data, setData] = useState<ItineraryData>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  // A trip to an airport beyond the hand-kept list names it once the full list is in (PLAN-003).
  const tripCodes: string[] = (() => {
    const fi = data?.config?.flightInfo;
    return fi
      ? [fi.departureCity, fi.arrivalCity, fi.returnDepartureCity].filter(
          (c): c is string => Boolean(c),
        )
      : [];
  })();
  const airports = useAirportOptions({
    eager: tripCodes.some((code) => /^[A-Z]{3}$/.test(code) && !AIRPORTS[code]),
  });
  // Navigation links follow the trip's 交通方式: driving directions for a self-driver.
  const travelMode: "driving" | "transit" =
    data?.config?.preferences?.transport === "drive" ? "driving" : "transit";
  const withPet = Boolean(
    data?.config?.preferences?.companions?.includes("pets"),
  );
  const [exchangeRate, setExchangeRate] = useState(35);
  const [showTrash, setShowTrash] = useState(false);
  // Stable, because ResponsiveDialog re-binds its Escape listener when it changes.
  const closeTrash = useCallback(() => setShowTrash(false), []);
  // "Download PDF" = the browser's print dialog ("Save as PDF") over a print
  // layout (globals.css @media print). While printing, the list view is shown
  // with every day expanded, since collapsed days aren't rendered at all.
  const [printing, setPrinting] = useState(false);
  // The itinerary chat assistant (PLAN-004). Its state lives here, not in the
  // panel, so a picker it opens can report back after the panel closes.
  const chat = useItineraryChat(id);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPicker, setChatPicker] = useState<
    (PickerRequest & { token: number }) | null
  >(null);
  const chatPickerProposal = useRef<string | null>(null);

  const itineraryTitle: string | undefined = data?.data?.title;
  useEffect(() => {
    if (!printing) return;
    // The PDF's default file name comes from the page title.
    const previousTitle = document.title;
    if (itineraryTitle) document.title = itineraryTitle;
    const done = () => {
      document.title = previousTitle;
      setPrinting(false);
    };
    window.addEventListener("afterprint", done, { once: true });

    // Photos are lazy-loaded, so ones further down the page haven't loaded
    // yet and would print as blanks. Load them all first (capped, so one
    // slow image can't hold the dialog back indefinitely).
    let cancelled = false;
    const images = Array.from(
      document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]'),
    );
    images.forEach((img) => (img.loading = "eager"));
    const pending = images.filter((img) => !img.complete);
    const allLoaded = Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    );
    const timeout = new Promise<void>((resolve) =>
      setTimeout(resolve, PRINT_IMAGE_WAIT_MS),
    );
    Promise.race([allLoaded, timeout]).then(() => {
      if (!cancelled) window.print();
    });

    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", done);
    };
  }, [printing, itineraryTitle]);

  // Guests' itineraries carry an expiry; downloading is for signed-in users
  // (plan/access-control.md §2), so a guest is sent to sign in instead.
  const isGuestItinerary = typeof data?.expiresInHours === "number";
  // Someone else's itinerary that its (admin) owner published as an example:
  // shown read-only (plan/access-control.md §8).
  const isPublicView = data?.access === "public";
  // A public example shows its owner's conversation as a read-only demo; the
  // button only appears when there is one, so load it up front.
  const loadChat = chat.load;
  useEffect(() => {
    if (isPublicView) void loadChat();
  }, [isPublicView, loadChat]);
  const showChat = !isPublicView || chat.messages.length > 0;

  const [publishBusy, setPublishBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const togglePublic = async () => {
    setPublishBusy(true);
    try {
      const res = await fetch(`/api/v1/itinerary/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !data?.isPublic }),
      });
      if (res.ok) fetchData();
    } finally {
      setPublishBusy(false);
    }
  };
  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
    } catch {
      // Clipboard can be unavailable (permissions / non-HTTPS); the URL bar works too.
    }
  };
  // Place names (ADR-0004) arrive only for the days asked for: the first day
  // on load, then each day as it's opened. Kept for this visit, by place ID.
  const [placeNames, setPlaceNames] = useState<PlaceNameBook>({});
  const loadDayNames = async (dayNumbers: number[]) => {
    if (dayNumbers.length === 0) return;
    try {
      const res = await fetch(
        `/api/v1/itinerary/${id}?days=${dayNumbers.join(",")}`,
      );
      if (!res.ok) return;
      const body = await res.json();
      const found = collectPlaceNames(body?.data?.days ?? []);
      setPlaceNames((prev) => ({ ...prev, ...found }));
    } catch {
      // The names stay blank; everything else on the page still works.
    }
  };
  const daysWithoutNames = () =>
    daysMissingNames(withPlaceNames(data?.data?.days ?? [], placeNames));

  const handleDownload = async () => {
    if (isGuestItinerary) {
      signIn("google", { redirectTo: window.location.pathname });
      return;
    }
    // The PDF prints every day, so every day needs its names first.
    await loadDayNames(daysWithoutNames());
    setPrinting(true);
  };

  const showMap = () => {
    setView("map");
    // The map shows every day's places at once.
    void loadDayNames(daysWithoutNames());
  };

  const fetchData = () => {
    setLoading(true);
    // Only the first day starts open, so only its names are fetched now.
    return fetch(`/api/v1/itinerary/${id}?days=1`)
      .then((res) => {
        // 404 covers both "doesn't exist" and "not yours" on purpose.
        if (res.status === 401) throw new Error("請先登入才能查看行程");
        if (res.status === 404)
          throw new Error("找不到這個行程，或你沒有權限查看");
        if (!res.ok) throw new Error("無法載入行程");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  // A chat proposal that needs a pick opens the same picker as its button. On
  // a phone the panel covers the page, so it steps aside.
  const openChatPicker = (picker: PickerRequest, proposalId: string | null) => {
    chatPickerProposal.current = proposalId;
    setView("list");
    setChatPicker({ ...picker, token: Date.now() });
    if (window.matchMedia("(max-width: 639px)").matches) setChatOpen(false);
  };
  const chatPickerDone = (picked: boolean) => {
    const proposalId = chatPickerProposal.current;
    chatPickerProposal.current = null;
    setChatPicker(null);
    // Closed without a pick: the card stays pending, to confirm again later.
    if (picked && proposalId) void chat.decide(proposalId, "picked");
  };
  // The chat changed the trip (a stop removed or moved, a meal, a restructure):
  // show it at once, then recalculate that day's transport as a drag would
  // and show the new times. Resolves once the change is on screen.
  const chatChangedTrip = async (recalculateDayId?: string | null) => {
    await fetchData();
    if (!recalculateDayId) return;
    void fetch(`/api/v1/days/${recalculateDayId}/recalculate-transport`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itineraryId: id }),
    })
      .then((res) => (res.ok ? fetchData() : undefined))
      .catch(() => undefined);
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Static table paints instantly (set during render when the currency
  // changes); the live rate (if it arrives before the user edits the field
  // by hand) then overwrites it.
  const currency = data?.data?.currency;
  const [ratedCurrency, setRatedCurrency] = useState<string>();
  if (currency && currency !== ratedCurrency) {
    setRatedCurrency(currency);
    setExchangeRate(DEFAULT_EXCHANGE_RATES[currency] ?? 35);
  }

  useEffect(() => {
    if (!currency) return;

    let cancelled = false;
    fetch(`/api/v1/exchange-rate?base=${currency}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled && typeof body?.rate === "number") {
          setExchangeRate(body.rate);
        }
      })
      .catch(() => {
        // keep the static fallback already set above
      });
    return () => {
      cancelled = true;
    };
  }, [currency]);

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-6 sm:py-16 px-4">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded w-2/3 mx-auto" />
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden"
              >
                <div className="h-14 bg-zinc-200 dark:bg-zinc-700" />
                <div className="p-5 space-y-3">
                  {[1, 2].map((j) => (
                    <div key={j} className="flex gap-4">
                      <div className="w-9 h-9 bg-zinc-200 dark:bg-zinc-700 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-3/4" />
                        <div className="h-3 bg-zinc-200 dark:bg-zinc-700 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-6 sm:py-16 px-4">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-red-600 dark:text-red-400 mb-4">{error}</p>
          <Link
            href="/"
            className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
          >
            返回首頁
          </Link>
        </div>
      </div>
    );
  }

  const renderRouteBreadcrumb = () => {
    if (!data?.config?.flightInfo) return null;
    const { departureCity, returnDepartureCity, arrivalCity } =
      data.config.flightInfo;

    // Only user-inserted waypoints (waypointCity set by insert-waypoint route), deduplicated in order
    const waypointCities: string[] = [];
    const seenWaypoints = new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const d of (data.data?.days ?? []) as any[]) {
      const city = d.waypointCity as string | undefined;
      if (city && !seenWaypoints.has(city)) {
        seenWaypoints.add(city);
        waypointCities.push(city);
      }
    }
    const waypointSet = new Set(waypointCities);

    const dest = returnDepartureCity || arrivalCity;
    const rawNodes = [
      departureCity,
      arrivalCity,
      ...waypointCities,
      dest,
    ].filter(Boolean) as string[];
    // Remove consecutive duplicates (e.g. single-city where arrivalCity === dest)
    const nodes = rawNodes.filter((n, i) => i === 0 || n !== rawNodes[i - 1]);
    if (nodes.length < 2) return null;

    return (
      <div className="mb-6 overflow-x-auto pb-1">
        <div className="flex flex-wrap items-center gap-1 gap-y-2 sm:flex-nowrap sm:min-w-max">
          {nodes.map((code: string, idx: number) => {
            const isWaypoint = waypointSet.has(code);
            const isEndpoint = idx === 0 || idx === nodes.length - 1;
            return (
              <div key={idx} className="flex items-center gap-1">
                {idx > 0 && (
                  <svg
                    className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                )}
                <div
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                    isWaypoint
                      ? "border-violet-200 dark:border-violet-800/50 bg-violet-50 dark:bg-violet-950/20"
                      : isEndpoint
                        ? "border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-950/20"
                        : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                  }`}
                >
                  <span
                    className={`text-xs font-mono font-bold ${
                      isWaypoint
                        ? "text-violet-700 dark:text-violet-300"
                        : isEndpoint
                          ? "text-blue-700 dark:text-blue-300"
                          : "text-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {/* A place in Taiwan (國內) has no airport code worth showing. */}
                    {AIRPORTS[code]?.domestic ? AIRPORTS[code].cityZh : code}
                  </span>
                  {!AIRPORTS[code]?.domestic &&
                    (AIRPORTS[code]?.cityZh ?? airports.nameOf(code)) && (
                      <span className="text-xs text-zinc-400 dark:text-zinc-500">
                        {AIRPORTS[code]?.cityZh ?? airports.nameOf(code)}
                      </span>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCostSummary = () => {
    if (!data?.data?.days || !hasAnyStopCost(data.data.days)) return null;
    const cur = data.data.currency ?? "USD";
    const grandTotal = data.data.days.reduce(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sum: number, d: any) =>
        sum +
        calculateDayTotalCost({
          stops: d.stops ?? [],
          meals: d.meals,
          accommodation: d.accommodation,
        }),
      0,
    );
    return (
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-4">
          <h3 className="text-base font-bold text-white">花費預估</h3>
          <div className="flex items-center gap-2 mt-1.5 text-sm text-white/90">
            <span>{cur} 1 =</span>
            <input
              type="number"
              value={exchangeRate}
              onChange={(e) =>
                setExchangeRate(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-16 px-2 py-0.5 rounded border border-white/30 bg-white/20 text-white text-sm text-center focus:outline-none focus:ring-2 focus:ring-white/50"
              min="1"
            />
            <span>TWD</span>
          </div>
        </div>
        <div className="p-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-100 dark:border-zinc-800">
                <th className="text-left pb-2 text-zinc-500 dark:text-zinc-400 font-medium">
                  天數
                </th>
                <th className="text-right pb-2 text-zinc-500 dark:text-zinc-400 font-medium">
                  {cur}
                </th>
                <th className="text-right pb-2 text-zinc-500 dark:text-zinc-400 font-medium">
                  TWD
                </th>
              </tr>
            </thead>
            <tbody>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {data.data.days.map((day: any) => {
                const cost = calculateDayTotalCost({
                  stops: day.stops ?? [],
                  meals: day.meals,
                  accommodation: day.accommodation,
                });
                return (
                  <tr
                    key={day.id || day.day}
                    className="border-b border-zinc-50 dark:border-zinc-800/50"
                  >
                    <td className="py-1.5 text-zinc-700 dark:text-zinc-300">
                      第 {day.day} 天
                    </td>
                    <td className="py-1.5 text-right text-zinc-700 dark:text-zinc-300">
                      {cost.toLocaleString()}
                    </td>
                    <td className="py-1.5 text-right text-zinc-600 dark:text-zinc-400">
                      {Math.round(cost * exchangeRate).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-zinc-200 dark:border-zinc-700">
                <td className="pt-2.5 font-bold text-zinc-900 dark:text-zinc-50">
                  合計
                </td>
                <td className="pt-2.5 text-right font-bold text-zinc-900 dark:text-zinc-50">
                  {grandTotal.toLocaleString()}
                </td>
                <td className="pt-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                  {Math.round(grandTotal * exchangeRate).toLocaleString()}
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-3 text-xs text-zinc-400 dark:text-zinc-500">
            * AI 預估值，實際費用可能有差異
          </p>
          <ExchangeRateCredit className="mt-1" />
        </div>
      </div>
    );
  };

  // Phone header: the same actions as the desktop row, behind one menu.
  const headerMenuItems: MoreMenuItem[] = [
    ...(data?.canPublish
      ? [
          {
            key: "publish",
            label: data.isPublic ? "取消公開" : "設為公開範例",
            onSelect: togglePublic,
            disabled: publishBusy,
          },
        ]
      : []),
    ...(data?.canPublish && data.isPublic
      ? [
          {
            key: "copy",
            label: linkCopied ? "已複製連結" : "複製公開連結",
            onSelect: copyPublicLink,
          },
        ]
      : []),
    ...(data && !isPublicView
      ? [
          {
            key: "pdf",
            label: isGuestItinerary ? "登入後下載 PDF" : "下載 PDF",
            onSelect: handleDownload,
          },
        ]
      : []),
    ...(!isPublicView
      ? [{ key: "trash", label: "垃圾桶", onSelect: () => setShowTrash(true) }]
      : []),
    { key: "saved", label: "已儲存的行程", href: "/itineraries" },
  ];

  return (
    <PlaceSourceProvider source={data?.placeSource}>
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-6 sm:py-16 px-4">
        <div className="max-w-7xl mx-auto">
          {typeof data?.expiresInHours === "number" && !isPublicView && (
            <GuestNotice expiresInHours={data.expiresInHours} />
          )}
          {isPublicView && (
            <div
              data-print-hidden
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
            >
              <span>這是公開的範例行程，只能瀏覽、不能編輯。</span>
              <Link
                href="/"
                className="font-medium underline underline-offset-4"
              >
                規劃我自己的行程 →
              </Link>
            </div>
          )}
          {/* Header: phones get the back link, the list/map toggle and a menu for the rest */}
          <div
            className="mb-6 sm:mb-8 flex items-center justify-between gap-2"
            data-print-hidden
          >
            <Link
              href="/"
              className="py-3 sm:py-0 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
            >
              ← 新增行程
            </Link>
            <div className="flex items-center gap-2 sm:gap-4">
              {data && (
                <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden text-sm">
                  <button
                    onClick={() => setView("list")}
                    className={`px-3 py-2.5 sm:py-1.5 transition-colors ${
                      view === "list"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    列表
                  </button>
                  <button
                    onClick={showMap}
                    className={`px-3 py-2.5 sm:py-1.5 transition-colors ${
                      view === "map"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    地圖
                  </button>
                </div>
              )}
              <div className="hidden sm:flex items-center gap-4">
                {data?.canPublish && (
                  <span className="flex items-center gap-2 text-sm">
                    <button
                      type="button"
                      onClick={togglePublic}
                      disabled={publishBusy}
                      title="公開後，任何人都能用這個網址以唯讀方式查看（不顯示風格描述）"
                      className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4 disabled:opacity-50"
                    >
                      {data.isPublic ? "取消公開" : "設為公開範例"}
                    </button>
                    {data.isPublic && (
                      <button
                        type="button"
                        onClick={copyPublicLink}
                        className="rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-300"
                      >
                        {linkCopied ? "已複製連結" : "已公開・複製連結"}
                      </button>
                    )}
                  </span>
                )}
                {data && !isPublicView && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    title={
                      isGuestItinerary
                        ? "登入後即可下載 PDF"
                        : "用瀏覽器的「另存為 PDF」下載"
                    }
                    className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    {isGuestItinerary ? "登入後下載 PDF" : "下載 PDF"}
                  </button>
                )}
                {!isPublicView && (
                  <button
                    type="button"
                    onClick={() => setShowTrash(true)}
                    className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    垃圾桶
                  </button>
                )}
                <Link
                  href="/itineraries"
                  className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                >
                  已儲存的行程
                </Link>
              </div>
              <div className="sm:hidden">
                <MoreMenu items={headerMenuItems} />
              </div>
            </div>
          </div>

          {data && (
            <>
              {renderRouteBreadcrumb()}

              <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start print:block">
                {/* Main content */}
                <div>
                  {!isPublicView && (
                    <UnplacedWantedCard
                      itineraryId={id}
                      list={data.config?.unplacedWanted ?? []}
                      days={data.data.days}
                      departureDate={data.config?.flightInfo?.departureDate}
                      onChanged={chatChangedTrip}
                    />
                  )}
                  {view === "list" || printing ? (
                    <EditableItineraryCard
                      data={data}
                      travelMode={travelMode}
                      withPet={withPet}
                      onUpdate={fetchData}
                      hideCostSummary
                      expandAll={printing}
                      readOnly={isPublicView}
                      placeNames={placeNames}
                      onNeedDayNames={loadDayNames}
                      chatPicker={chatPicker}
                      onChatPickerDone={chatPickerDone}
                    />
                  ) : data.placeSource === "osm" ? (
                    // Google's map may not show OpenStreetMap places, nor this
                    // one Google's (ADR-0020). OSM days keep their own names.
                    <OsmTripMap days={data.data.days} travelMode={travelMode} />
                  ) : (
                    <ItineraryMap
                      itineraryId={data.id}
                      travelMode={travelMode}
                      days={withPlaceNames(data.data.days, placeNames)}
                      context={data.config?.generatedWith}
                      readOnly={isPublicView}
                    />
                  )}

                  {data.config && (
                    <div className="mt-6 p-4 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-500 dark:text-zinc-400 space-y-1">
                      {data.config.flightInfo && (
                        <>
                          <p>
                            去程：{data.config.flightInfo.departureCity}
                            （出發）→ {data.config.flightInfo.arrivalCity}
                            （抵達）・
                            {data.config.flightInfo.departureDate}
                            {data.config.flightInfo.arrivalTime
                              ? `，落地 ${data.config.flightInfo.arrivalTime}`
                              : ""}
                          </p>
                          <p>
                            回程：{data.config.flightInfo.returnDepartureCity}
                            （出發）→ {data.config.flightInfo.departureCity}
                            （抵達）・{data.config.flightInfo.returnDate}
                            {data.config.flightInfo.returnDepartureTime
                              ? `，起飛 ${data.config.flightInfo.returnDepartureTime}`
                              : ""}
                          </p>
                        </>
                      )}
                      {data.config.generatedWith && (
                        <p>風格描述：{data.config.generatedWith}</p>
                      )}
                      {data.config.totalDays && (
                        <p>天數：{data.config.totalDays} 天</p>
                      )}
                      {data.createdAt && (
                        <p>
                          建立於：
                          {new Date(data.createdAt).toLocaleDateString(
                            "zh-TW",
                            {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            },
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Sidebar */}
                <div className="space-y-4 lg:sticky lg:top-4 max-h-screen lg:overflow-y-auto lg:pb-4 print:static print:max-h-none print:overflow-visible print:mt-6">
                  {renderCostSummary()}
                </div>
              </div>
            </>
          )}
        </div>

        {/* The chat assistant: a button, then a panel (full screen on a phone). */}
        {data &&
          showChat &&
          !printing &&
          (chatOpen ? (
            <div
              role="dialog"
              aria-label="行程助理"
              className="fixed inset-0 z-40 sm:inset-auto sm:right-4 sm:bottom-4 sm:w-[380px] sm:h-[min(640px,calc(100vh-2rem))] sm:rounded-xl sm:border sm:border-zinc-200 dark:sm:border-zinc-700 sm:shadow-xl overflow-hidden"
              data-print-hidden
            >
              <ChatPanel
                itineraryId={id}
                chat={chat}
                days={withPlaceNames(data.data.days, placeNames)}
                departureDate={data.config?.flightInfo?.departureDate}
                onClose={() => setChatOpen(false)}
                onOpenPicker={openChatPicker}
                onTripChanged={chatChangedTrip}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              data-print-hidden
              className="fixed right-4 bottom-4 z-30 flex items-center gap-1.5 rounded-full bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-blue-700"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 10h8M8 14h5m-9 6l3-3h11a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v14z"
                />
              </svg>
              {isPublicView ? "看示範對話" : "問助理"}
            </button>
          ))}

        {showTrash && data && (
          <ResponsiveDialog
            label="垃圾桶"
            onClose={closeTrash}
            align="top"
            showCloseButton={false}
            panelClassName="sm:max-w-3xl bg-zinc-50! dark:bg-zinc-950!"
          >
            <TrashView
              itineraryId={id}
              onClose={closeTrash}
              onChange={fetchData}
            />
          </ResponsiveDialog>
        )}
      </div>
    </PlaceSourceProvider>
  );
}
