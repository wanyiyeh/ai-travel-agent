"use client";

import { useState } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { CATEGORIES, type Category, type MockPlace } from "./data";
import { DestinationFirst, PlaceRows, type ListProps } from "./flow";

// Three ways to group the recommended places (#805); the rest is in flow.tsx.

const categoryLabel = (place: MockPlace) =>
  CATEGORIES.find((c) => c.id === place.category)?.label ?? "";

/** Places under their heading, with how many of them are picked. */
function Group({
  title,
  places,
  detail,
  ...list
}: ListProps & { title: string; detail: (place: MockPlace) => string }) {
  const count = places.filter((place) => list.picked.has(place.id)).length;
  return (
    <section>
      <div className="flex items-baseline gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {count > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            已選 {count} 個
          </span>
        )}
      </div>
      <PlaceRows
        places={places}
        first={3}
        detail={detail}
        name={title}
        {...list}
      />
    </section>
  );
}

function SectionsList({ places, ...list }: ListProps) {
  return (
    <div className="space-y-6">
      {CATEGORIES.map(({ id, label }) => (
        <Group
          key={id}
          title={label}
          places={places.filter((place) => place.category === id)}
          detail={(place) => place.area}
          {...list}
        />
      ))}
    </div>
  );
}

function TabsList({ places, ...list }: ListProps) {
  const [category, setCategory] = useState<Category>("classic");
  const label = CATEGORIES.find((c) => c.id === category)?.label ?? "";
  return (
    <div className="space-y-2">
      <ToggleGroup
        type="single"
        shape="chip"
        aria-label="推薦的分類"
        value={category}
        onValueChange={(next) => next && setCategory(next as Category)}
      >
        {CATEGORIES.map(({ id, label }) => (
          <ToggleGroupItem key={id} value={id} className="min-h-11 sm:min-h-8">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <PlaceRows
        key={category}
        places={places.filter((place) => place.category === category)}
        first={5}
        detail={(place) => place.area}
        name={label}
        {...list}
      />
    </div>
  );
}

function AreasList({ places, ...list }: ListProps) {
  const areas = [...new Set(places.map((place) => place.area))];
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        同一區的地方會盡量排在同一天；近郊一天去一個
      </p>
      {areas.map((area) => (
        <Group
          key={area}
          title={area}
          places={places.filter((place) => place.area === area)}
          detail={categoryLabel}
          {...list}
        />
      ))}
    </div>
  );
}

/** A: every kind of place has its own section. */
export function PickSections() {
  return <DestinationFirst List={SectionsList} />;
}

/** B: one short list, switched by kind. */
export function PickTabs() {
  return <DestinationFirst List={TabsList} />;
}

/** C: grouped by the part of town. */
export function PickAreas() {
  return <DestinationFirst List={AreasList} />;
}
