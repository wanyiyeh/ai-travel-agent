"use client";

// The design system's icons, from PulsoIcon (pulsoicon-react, ISC licence).
// Each one plays a short animation when its nearest button, link or
// role="button" element is hovered or focused, and stays still when the OS
// asks for reduced motion. The package ships without "use client", so every
// icon goes through this module: server components can then render them too.
//
// Icons render aria-hidden; label the button around them instead.

export {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock,
  Ellipsis,
  Equal,
  Info,
  Moon,
  Pencil,
  Plus,
  SquarePen,
  Star,
  Sun,
  Trash,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
} from "pulsoicon-react";
export type { IconHandle } from "pulsoicon-react";
