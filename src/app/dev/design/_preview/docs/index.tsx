import type { ReactNode } from "react";

import AlertDoc from "./AlertDoc";
import BadgeDoc from "./BadgeDoc";
import ButtonDoc from "./ButtonDoc";
import CardDoc from "./CardDoc";
import FieldDoc from "./FieldDoc";
import InputDoc from "./InputDoc";
import SegmentedControlDoc from "./SegmentedControlDoc";
import SelectDoc from "./SelectDoc";
import SpinnerDoc from "./SpinnerDoc";
import TextareaDoc from "./TextareaDoc";
import ToggleDoc from "./ToggleDoc";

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
};
