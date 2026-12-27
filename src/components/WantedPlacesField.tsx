"use client";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { X } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MAX_WANTED_PLACES } from "@/lib/inputLimits";
import { addPlaceNames } from "@/lib/wantedPlaceNames";

const GAPS = {
  fill: { label: "補滿", desc: "剩下的時間由我們排景點和三餐" },
  leave: { label: "留白", desc: "只排你填的地方，三餐留空自己選" },
};

/**
 * 想去的地方 and what to do with the time around them (PLAN-017). The second
 * question only comes up once there is a place: a traveler who names none has
 * nothing to decide.
 */
export function WantedPlacesField({
  places,
  onPlacesChange,
  draft,
  onDraftChange,
  leaveGaps,
  onLeaveGapsChange,
}: {
  places: string[];
  onPlacesChange: (places: string[]) => void;
  /** Typed but not added yet; the form sends it along with the places. */
  draft: string;
  onDraftChange: (draft: string) => void;
  leaveGaps: boolean;
  onLeaveGapsChange: (leaveGaps: boolean) => void;
}) {
  const full = places.length >= MAX_WANTED_PLACES;
  const add = () => {
    if (full) return;
    onPlacesChange(addPlaceNames(places, draft));
    onDraftChange("");
  };
  const gaps = leaveGaps ? "leave" : "fill";

  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel htmlFor="wantedPlaces" className="text-sm">
          想去的地方（選填）
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id="wantedPlaces"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              // Enter also confirms a word while typing Chinese; Safari says
              // so only with the key code.
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              add();
            }}
            enterKeyHint="done"
            aria-describedby="wantedPlaces-hint"
            placeholder={places.length ? "再加一個" : "例：晴空塔"}
            className="h-11 sm:h-10"
          />
          <Button
            variant="outline"
            onClick={add}
            disabled={full || !draft.trim()}
            className="h-11 sm:h-10"
          >
            加入
          </Button>
        </div>
        <FieldDescription id="wantedPlaces-hint" className="text-xs">
          {full
            ? `最多 ${MAX_WANTED_PLACES} 個`
            : "請填地點名稱，例如吉卜力公園；填人名或主題會找不到"}
        </FieldDescription>
      </Field>
      {places.length > 0 && (
        <>
          <ul className="flex flex-wrap gap-2" aria-label="已加入的地方">
            {places.map((name) => (
              <li
                key={name}
                className="flex max-w-full items-center rounded-full border border-border bg-card pl-4 text-sm text-foreground sm:pl-3"
              >
                <span className="truncate">{name}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  shape="round"
                  aria-label={`移除${name}`}
                  onClick={() => {
                    onPlacesChange(places.filter((p) => p !== name));
                    // The button goes away with its place; keep the keyboard here.
                    document.getElementById("wantedPlaces")?.focus();
                  }}
                  className="size-11 sm:size-8"
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-xs text-muted-foreground">空檔</span>
            <ToggleGroup
              type="single"
              shape="segment"
              aria-label="空檔"
              value={gaps}
              onValueChange={(next) =>
                next && onLeaveGapsChange(next === "leave")
              }
            >
              {Object.entries(GAPS).map(([value, { label }]) => (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className="min-h-11 min-w-16 sm:min-h-0"
                >
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {GAPS[gaps].desc}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
