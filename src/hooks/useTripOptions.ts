"use client";

import { useEffect, useState } from "react";

/**
 * What the form can offer for this trip (GET /api/v1/trip-options):
 * `wantedPlaces`, whether it can ask for the traveler's own places, and
 * `notOpen`, why no trip can be made there. When the answer can't be had,
 * neither is set; generate-stream checks again. `checking` until the answer for this trip is
 * in; an answer for an earlier one is never used.
 */
export function useTripOptions(
  arrival: string,
  returnDeparture: string,
  pets: boolean,
): { wantedPlaces: boolean; notOpen: string | null; checking: boolean } {
  const query =
    arrival && returnDeparture
      ? new URLSearchParams({
          arrival,
          returnDeparture,
          ...(pets ? { pets: "1" } : {}),
        }).toString()
      : "";
  const [answer, setAnswer] = useState<{
    query: string;
    wantedPlaces: boolean;
    notOpen: string | null;
  }>({ query: "", wantedPlaces: false, notOpen: null });

  useEffect(() => {
    if (!query) return;
    let current = true;
    fetch(`/api/v1/trip-options?${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((body) => {
        if (!current) return;
        setAnswer({
          query,
          wantedPlaces: body?.wantedPlaces === true,
          notOpen: typeof body?.notOpen === "string" ? body.notOpen : null,
        });
      });
    return () => {
      current = false;
    };
  }, [query]);

  const known = query !== "" && answer.query === query;
  return {
    wantedPlaces: known && answer.wantedPlaces,
    notOpen: known ? answer.notOpen : null,
    checking: query !== "" && answer.query !== query,
  };
}
