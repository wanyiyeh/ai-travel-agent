import type { ReactNode } from "react";

import AlertDoc from "./AlertDoc";
import BadgeDoc from "./BadgeDoc";
import ButtonDoc from "./ButtonDoc";
import CardDoc from "./CardDoc";
import FieldDoc from "./FieldDoc";
import InputDoc from "./InputDoc";
import LabelDoc from "./LabelDoc";
import SelectDoc from "./SelectDoc";
import SeparatorDoc from "./SeparatorDoc";
import SpinnerDoc from "./SpinnerDoc";
import IconsDoc from "./IconsDoc";
import DropdownMenuDoc from "./DropdownMenuDoc";
import TextareaDoc from "./TextareaDoc";
import ToggleDoc from "./ToggleDoc";
import ToggleGroupDoc from "./ToggleGroupDoc";

/** Doc body for each registry slug (registry.ts). */
export const DOCS: Record<string, ReactNode> = {
  button: <ButtonDoc />,
  toggle: <ToggleDoc />,
  "toggle-group": <ToggleGroupDoc />,
  field: <FieldDoc />,
  label: <LabelDoc />,
  input: <InputDoc />,
  textarea: <TextareaDoc />,
  select: <SelectDoc />,
  alert: <AlertDoc />,
  badge: <BadgeDoc />,
  spinner: <SpinnerDoc />,
  icons: <IconsDoc />,
  "dropdown-menu": <DropdownMenuDoc />,
  card: <CardDoc />,
  separator: <SeparatorDoc />,
};
