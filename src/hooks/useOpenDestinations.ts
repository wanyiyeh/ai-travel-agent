"use client";

import { useEffect, useState } from "react";

import type { Destination } from "@/lib/airportOptions";

/**
 * Where this user can go abroad (GET /api/v1/destinations): undefined until
 * the answer is in, null when nothing is restricted. Also null when the
 * answer can't be had: the menu then lists every airport, and trip-options
 * and generate-stream still refuse a country that isn't open.
 */
export function useOpenDestinations(): Destination[] | null | undefined {
  const [destinations, setDestinations] = useState<Destination[] | null>();

  useEffect(() => {
    let current = true;
    fetch("/api/v1/destinations")
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((body) => {
        if (!current) return;
        setDestinations(
          Array.isArray(body?.destinations) ? body.destinations : null,
        );
      });
    return () => {
      current = false;
    };
  }, []);

  return destinations;
}
