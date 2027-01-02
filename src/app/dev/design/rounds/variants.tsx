import type { ComponentType } from "react";

import {
  OptionsChips,
  OptionsFocus,
  OptionsList,
} from "./chat-place-options/variants";
import { DemoBroken, DemoOk } from "./demo/variants";
import {
  PickAreas,
  PickSections,
  PickTabs,
} from "./destination-first/variants";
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
  "chat-place-options/card/list": OptionsList,
  "chat-place-options/card/focus": OptionsFocus,
  "chat-place-options/card/chips": OptionsChips,
  "destination-first/pick/sections": PickSections,
  "destination-first/pick/tabs": PickTabs,
  "destination-first/pick/areas": PickAreas,
};
