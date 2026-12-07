import type { ComponentType } from "react";

import { DemoBroken, DemoOk } from "./demo/variants";
import { AddStopBetween } from "./itinerary/detail-add-stop/between";
import { AddStopComposer } from "./itinerary/detail-add-stop/composer";
import { AddStopInline } from "./itinerary/detail-add-stop/inline";
import { AddStopSuggestFirst } from "./itinerary/detail-add-stop/suggest";
import { CandidatesChat } from "./itinerary/detail-candidates/chat";
import { CandidatesDrawer } from "./itinerary/detail-candidates/drawer";
import { CandidatesInline } from "./itinerary/detail-candidates/inline";
import { CandidatesPopover } from "./itinerary/detail-candidates/popover";
import { GuestBelowTitle } from "./itinerary/detail-guest/below-title";
import { GuestPanelStatus } from "./itinerary/detail-guest/panel-status";
import { GuestTopBar } from "./itinerary/detail-guest/top-bar";
import { MobileActionSheet } from "./itinerary/detail-mobile-actions/action-sheet";
import { MobileInlineTray } from "./itinerary/detail-mobile-actions/inline-tray";
import { MobileRowMenu } from "./itinerary/detail-mobile-actions/row-menu";
import { MobileSelectMode } from "./itinerary/detail-mobile-actions/select-mode";

// "<topic>/<round>/<id>" → the component rendered full-page in the frame route.
export const variants: Record<string, ComponentType> = {
  "demo/kit/ok": DemoOk,
  "demo/kit/broken": DemoBroken,
  "itinerary/detail-add-stop/inline": AddStopInline,
  "itinerary/detail-add-stop/between": AddStopBetween,
  "itinerary/detail-add-stop/composer": AddStopComposer,
  "itinerary/detail-add-stop/suggest-first": AddStopSuggestFirst,
  "itinerary/detail-candidates/inline": CandidatesInline,
  "itinerary/detail-candidates/drawer": CandidatesDrawer,
  "itinerary/detail-candidates/popover": CandidatesPopover,
  "itinerary/detail-candidates/chat": CandidatesChat,
  "itinerary/detail-guest/below-title": GuestBelowTitle,
  "itinerary/detail-guest/top-bar": GuestTopBar,
  "itinerary/detail-guest/panel-status": GuestPanelStatus,
  "itinerary/detail-mobile-actions/action-sheet": MobileActionSheet,
  "itinerary/detail-mobile-actions/row-menu": MobileRowMenu,
  "itinerary/detail-mobile-actions/inline-tray": MobileInlineTray,
  "itinerary/detail-mobile-actions/select-mode": MobileSelectMode,
};
