"use client";

// The design system's icons, from PulsoIcon (pulsoicon-react, ISC licence).
// Each one plays a short animation when its nearest button, link or
// role="button" element is hovered or focused, and stays still when the OS
// asks for reduced motion. The package ships without "use client", so every
// icon goes through this module: server components can then render them too.
//
// Icons render aria-hidden; label the button around them instead. The
// shadcn/ui components import their built-in icons (chevrons, check, close)
// from here too, so switching icon libraries means editing only this file.

// One file per icon: the package's main entry re-exports all ~10,000 of
// them, which Vitest (no tree-shaking) opens one by one, running out of
// file handles on Windows (#432).
export { ArrowDown } from "pulsoicon-react/icons/arrow-down";
export { ArrowUp } from "pulsoicon-react/icons/arrow-up";
export { Check } from "pulsoicon-react/icons/check";
export { ChevronDown } from "pulsoicon-react/icons/chevron-down";
export { ChevronRight } from "pulsoicon-react/icons/chevron-right";
export { ChevronUp } from "pulsoicon-react/icons/chevron-up";
export { Circle } from "pulsoicon-react/icons/circle";
export { CircleAlert } from "pulsoicon-react/icons/circle-alert";
export { CircleCheck } from "pulsoicon-react/icons/circle-check";
export { Clock } from "pulsoicon-react/icons/clock";
export { Ellipsis } from "pulsoicon-react/icons/ellipsis";
export { Equal } from "pulsoicon-react/icons/equal";
export { Info } from "pulsoicon-react/icons/info";
export { Moon } from "pulsoicon-react/icons/moon";
export { Pencil } from "pulsoicon-react/icons/pencil";
export { Plus } from "pulsoicon-react/icons/plus";
export { SquarePen } from "pulsoicon-react/icons/square-pen";
export { Star } from "pulsoicon-react/icons/star";
export { Sun } from "pulsoicon-react/icons/sun";
export { Trash } from "pulsoicon-react/icons/trash";
export { Trash as Trash2 } from "pulsoicon-react/icons/trash";
export { TriangleAlert } from "pulsoicon-react/icons/triangle-alert";
export { Undo2 } from "pulsoicon-react/icons/undo-2";
export { Upload } from "pulsoicon-react/icons/upload";
export { X } from "pulsoicon-react/icons/x";
export type { IconHandle } from "pulsoicon-react";
