"use client";

import { usePlaceSource } from "@/components/PlaceSourceContext";

/**
 * Stands in for an OpenStreetMap place's description until the packaged
 * descriptions exist (ADR-0026, #485), about as long as a real one, so the
 * layout under the name can be judged now. Removed by #485.
 */
export const OSM_DESCRIPTION_PLACEHOLDER =
  "這裡之後會放一兩句地點介紹，說明這是什麼地方、適合怎麼安排，目前先用固定文字預覽版面。";

/**
 * The line under a place's name: its own description, or on an
 * OpenStreetMap trip the placeholder when it has none. Items without a
 * place (a typed-in event, a train ride) get nothing added.
 */
export function useShownDescription(item: {
  placeId?: string | null;
  description?: string | null;
}): string | undefined {
  const osm = usePlaceSource() === "osm";
  if (item.description) return item.description;
  return osm && item.placeId ? OSM_DESCRIPTION_PLACEHOLDER : undefined;
}

/** The description line for a place rendered inside a list, where the hook can't be called per item. */
export function ShownDescription({
  item,
  className,
}: {
  item: { placeId?: string | null; description?: string | null };
  className?: string;
}) {
  const text = useShownDescription(item);
  return text ? <p className={className}>{text}</p> : null;
}
