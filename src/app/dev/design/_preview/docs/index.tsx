import type { ReactNode } from "react";

import AlertDoc from "./AlertDoc";
import BadgeDoc from "./BadgeDoc";
import ButtonDoc from "./ButtonDoc";
import CardDoc from "./CardDoc";
import DayCardDoc from "./DayCardDoc";
import FieldDoc from "./FieldDoc";
import InputDoc from "./InputDoc";
import MealItemDoc from "./MealItemDoc";
import SegmentedControlDoc from "./SegmentedControlDoc";
import SelectDoc from "./SelectDoc";
import SpinnerDoc from "./SpinnerDoc";
import StopItemDoc from "./StopItemDoc";
import TextareaDoc from "./TextareaDoc";
import TimelinePartsDoc from "./TimelinePartsDoc";
import ToggleDoc from "./ToggleDoc";
import TransitLegDoc from "./TransitLegDoc";

/** Doc body for each registry slug (registry.ts). */
export const DOCS: Record<string, ReactNode> = {
  button: <ButtonDoc />,
  toggle: <ToggleDoc />,
  "segmented-control": <SegmentedControlDoc />,
  field: <FieldDoc />,
  input: <InputDoc />,
  textarea: <TextareaDoc />,
  select: <SelectDoc />,
  alert: <AlertDoc />,
  badge: <BadgeDoc />,
  spinner: <SpinnerDoc />,
  card: <CardDoc />,
  "day-card": <DayCardDoc />,
  "stop-item": <StopItemDoc />,
  "meal-item": <MealItemDoc />,
  "transit-leg": <TransitLegDoc />,
  "timeline-parts": <TimelinePartsDoc />,
};
