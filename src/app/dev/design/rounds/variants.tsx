import type { ComponentType } from "react";

import { DemoBroken, DemoOk } from "./demo/variants";
import { AddStopBetween } from "./itinerary/detail-add-stop/between";
import { AddStopComposer } from "./itinerary/detail-add-stop/composer";
import { AddStopInline } from "./itinerary/detail-add-stop/inline";
import { AddStopSuggestFirst } from "./itinerary/detail-add-stop/suggest";
import {
  CandidatesChat,
  CandidatesChatMerged,
} from "./itinerary/detail-candidates/chat";
import {
  CandidatesDrawer,
  CandidatesDrawerMerged,
} from "./itinerary/detail-candidates/drawer";
import {
  CandidatesInline,
  CandidatesInlineMerged,
} from "./itinerary/detail-candidates/inline";
import {
  CandidatesPopover,
  CandidatesPopoverMerged,
} from "./itinerary/detail-candidates/popover";
import {
  ConvergeBase,
  ConvergeMerged,
  ConvergeRefined,
} from "./itinerary/converge/merged";
import {
  PhoneChatBar,
  PhoneChatFab,
  PhoneChatPill,
  PhoneChatTabs,
} from "./itinerary/converge/phoneChat";
import {
  BudgetHeaderChip,
  BudgetReceipt,
  BudgetStripEnd,
  BudgetTitleLine,
} from "./itinerary/detail-budget/variants";
import {
  ColorKinds,
  ColorStamp,
  ColorTransit,
  ColorWeather,
} from "./itinerary/detail-color/variants";
import {
  HeadCurrent,
  HeadReceipt,
  HeadSplit,
  HeadTitleFirst,
  HeadTitleTotal,
  HeadTotalUnder,
} from "./itinerary/detail-ticket-head/variants";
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
  "itinerary/detail-candidates-merged/inline": CandidatesInlineMerged,
  "itinerary/detail-candidates-merged/drawer": CandidatesDrawerMerged,
  "itinerary/detail-candidates-merged/popover": CandidatesPopoverMerged,
  "itinerary/detail-candidates-merged/chat": CandidatesChatMerged,
  "itinerary/converge/base": ConvergeBase,
  "itinerary/detail-phone-chat/bar": PhoneChatBar,
  "itinerary/detail-phone-chat/pill": PhoneChatPill,
  "itinerary/detail-phone-chat/fab": PhoneChatFab,
  "itinerary/detail-phone-chat/tabs": PhoneChatTabs,
  "itinerary/converge-2/previous": ConvergeMerged,
  "itinerary/converge-2/refined": ConvergeRefined,
  "itinerary/converge/merged": ConvergeMerged,
  "itinerary/detail-color/kinds": ColorKinds,
  "itinerary/detail-color/weather": ColorWeather,
  "itinerary/detail-color/transit": ColorTransit,
  "itinerary/detail-color/stamp": ColorStamp,
  "itinerary/detail-ticket-head/current": HeadCurrent,
  "itinerary/detail-ticket-head/total-under": HeadTotalUnder,
  "itinerary/detail-ticket-head/title-first": HeadTitleFirst,
  "itinerary/detail-ticket-head/title-total": HeadTitleTotal,
  "itinerary/detail-ticket-head/split": HeadSplit,
  "itinerary/detail-ticket-head/receipt": HeadReceipt,
  "itinerary/detail-budget/title-line": BudgetTitleLine,
  "itinerary/detail-budget/header-chip": BudgetHeaderChip,
  "itinerary/detail-budget/strip-end": BudgetStripEnd,
  "itinerary/detail-budget/receipt": BudgetReceipt,
  "itinerary/detail-guest/below-title": GuestBelowTitle,
  "itinerary/detail-guest/top-bar": GuestTopBar,
  "itinerary/detail-guest/panel-status": GuestPanelStatus,
  "itinerary/detail-mobile-actions/action-sheet": MobileActionSheet,
  "itinerary/detail-mobile-actions/row-menu": MobileRowMenu,
  "itinerary/detail-mobile-actions/inline-tray": MobileInlineTray,
  "itinerary/detail-mobile-actions/select-mode": MobileSelectMode,
};
