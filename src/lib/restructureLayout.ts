// Where days land after 重新規劃: each city block's first trip day, used by
// the rebuild that applies it (restructureItinerary.ts).

export type LayoutCity = {
  isNew: boolean;
  targetDays: number;
  keepDayIds: string[];
};

/**
 * The trip day number each city's block starts on. Blocks follow each other
 * in order; the day flying home closes the last one, which counts it (#420).
 */
export function blockStartDays(cities: LayoutCity[]): number[] {
  return cities.map(
    (_, idx) =>
      1 + cities.slice(0, idx).reduce((sum, c) => sum + c.targetDays, 0),
  );
}
