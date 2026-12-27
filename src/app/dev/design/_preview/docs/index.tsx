import type { ReactNode } from "react";

import AlertDoc from "./AlertDoc";
import BadgeDoc from "./BadgeDoc";
import ButtonDoc from "./ButtonDoc";
import CardDoc from "./CardDoc";
import ChatComposerDoc from "./ChatComposerDoc";
import ChatMessageDoc from "./ChatMessageDoc";
import DayCardDoc from "./DayCardDoc";
import DayNavDoc from "./DayNavDoc";
import FieldDoc from "./FieldDoc";
import InputDoc from "./InputDoc";
import LabelDoc from "./LabelDoc";
import MealItemDoc from "./MealItemDoc";
import OsmItineraryMapDoc from "./OsmItineraryMapDoc";
import PlaceOptionsDoc from "./PlaceOptionsDoc";
import QuickRepliesDoc from "./QuickRepliesDoc";
import RadioGroupDoc from "./RadioGroupDoc";
import SelectDoc from "./SelectDoc";
import SeparatorDoc from "./SeparatorDoc";
import SpendingCardDoc from "./SpendingCardDoc";
import SpinnerDoc from "./SpinnerDoc";
import IconsDoc from "./IconsDoc";
import DropdownMenuDoc from "./DropdownMenuDoc";
import StopItemDoc from "./StopItemDoc";
import TextareaDoc from "./TextareaDoc";
import TimelinePartsDoc from "./TimelinePartsDoc";
import ToggleDoc from "./ToggleDoc";
import ToggleGroupDoc from "./ToggleGroupDoc";
import TransitLegDoc from "./TransitLegDoc";
import TrashDropZoneDoc from "./TrashDropZoneDoc";
import TripHeaderDoc from "./TripHeaderDoc";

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
  "radio-group": <RadioGroupDoc />,
  alert: <AlertDoc />,
  badge: <BadgeDoc />,
  spinner: <SpinnerDoc />,
  icons: <IconsDoc />,
  "dropdown-menu": <DropdownMenuDoc />,
  card: <CardDoc />,
  separator: <SeparatorDoc />,
  "day-card": <DayCardDoc />,
  "stop-item": <StopItemDoc />,
  "meal-item": <MealItemDoc />,
  "transit-leg": <TransitLegDoc />,
  "timeline-parts": <TimelinePartsDoc />,
  "trip-header": <TripHeaderDoc />,
  "day-nav": <DayNavDoc />,
  "spending-card": <SpendingCardDoc />,
  "trash-drop-zone": <TrashDropZoneDoc />,
  "osm-itinerary-map": <OsmItineraryMapDoc />,
  "chat-message": <ChatMessageDoc />,
  "quick-replies": <QuickRepliesDoc />,
  "place-options": <PlaceOptionsDoc />,
  "chat-composer": <ChatComposerDoc />,
};
