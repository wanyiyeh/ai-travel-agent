import type { ComponentType } from "react";

import { DemoBroken, DemoOk } from "./demo/variants";

// "<topic>/<round>/<id>" → the component rendered full-page in the frame route.
export const variants: Record<string, ComponentType> = {
  "demo/kit/ok": DemoOk,
  "demo/kit/broken": DemoBroken,
};
