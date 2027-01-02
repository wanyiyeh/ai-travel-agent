"use client";

import { useEffect, useState } from "react";

/**
 * Whether the form can ask for the traveler's own places on this trip
 * (GET /api/v1/trip-options). `checking` until the answer for this trip is
 * in; an answer for an earlier one is never used.
 */
export function useWantedPlacesOffered(
  arrival: string,
  returnDeparture: string,
  pets: boolean,
): { offered: boolean; checking: boolean } {
  const query =
    arrival && returnDeparture
      ? new URLSearchParams({
          arrival,
          returnDeparture,
          ...(pets ? { pets: "1" } : {}),
        }).toString()
      : "";
  const [answer, setAnswer] = useState({ query: "", offered: false });

  useEffect(() => {
    if (!query) return;
    let current = true;
    fetch(`/api/v1/trip-options?${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((body) => {
        if (current) setAnswer({ query, offered: body?.wantedPlaces === true });
      });
    return () => {
      current = false;
    };
  }, [query]);

  return {
    offered: query !== "" && answer.query === query && answer.offered,
    checking: query !== "" && answer.query !== query,
  };
}
