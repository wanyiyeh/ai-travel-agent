import type { ComponentType } from "react";

import { DemoBroken, DemoOk } from "./demo/variants";
import {
  UnplacedDialog,
  UnplacedList,
  UnplacedOnDays,
} from "./unplaced-wanted/variants";
import {
  WantedChips,
  WantedLines,
  WantedPlanFirst,
} from "./wanted-places/variants";

// "<topic>/<round>/<id>" → the component rendered full-page in the frame route.
export const variants: Record<string, ComponentType> = {
  "demo/kit/ok": DemoOk,
  "demo/kit/broken": DemoBroken,
  "wanted-places/form/chips": WantedChips,
  "wanted-places/form/lines": WantedLines,
  "wanted-places/form/plan-first": WantedPlanFirst,
  "unplaced-wanted/trip-page/list": UnplacedList,
  "unplaced-wanted/trip-page/dialog": UnplacedDialog,
  "unplaced-wanted/trip-page/on-days": UnplacedOnDays,
};
