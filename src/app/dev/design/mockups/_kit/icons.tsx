"use client";

// Icons for the itinerary mock-ups, from PulsoIcon like the design system's
// (src/components/ui/icons.tsx stays untouched until one of them is chosen).
// The package ships without "use client", hence this module.

// One file per icon: the package's main entry re-exports all ~10,000 of
// them, which Vitest (no tree-shaking) opens one by one, running out of
// file handles on Windows (#432).
export { ArrowUp } from "pulsoicon-react/icons/arrow-up";
export { BedDouble } from "pulsoicon-react/icons/bed-double";
export { ChevronDown } from "pulsoicon-react/icons/chevron-down";
export { ChevronLeft } from "pulsoicon-react/icons/chevron-left";
export { ChevronRight } from "pulsoicon-react/icons/chevron-right";
export { CloudRain } from "pulsoicon-react/icons/cloud-rain";
export { CloudSun } from "pulsoicon-react/icons/cloud-sun";
export { Cloudy } from "pulsoicon-react/icons/cloudy";
export { Ellipsis } from "pulsoicon-react/icons/ellipsis";
export { Focus } from "pulsoicon-react/icons/focus";
export { NorthStar } from "pulsoicon-react/icons/north-star";
export { PanelLeft } from "pulsoicon-react/icons/panel-left";
export { GripVertical } from "pulsoicon-react/icons/grip-vertical";
export { Plane } from "pulsoicon-react/icons/plane";
export { Route } from "pulsoicon-react/icons/route";
export { Rows3 } from "pulsoicon-react/icons/rows-3";
export { Settings2 } from "pulsoicon-react/icons/settings-2";
export { Sparkles } from "pulsoicon-react/icons/sparkles";
export { Star } from "pulsoicon-react/icons/star";
export { Sun } from "pulsoicon-react/icons/sun";
export { Ticket } from "pulsoicon-react/icons/ticket";
export { Trash as Trash2 } from "pulsoicon-react/icons/trash";
export { TriangleAlert } from "pulsoicon-react/icons/triangle-alert";
export { Undo2 } from "pulsoicon-react/icons/undo-2";
export { Upload } from "pulsoicon-react/icons/upload";
export { Utensils } from "pulsoicon-react/icons/utensils";
export { X } from "pulsoicon-react/icons/x";
