import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's default scale. Without this, the custom
// `text-2xs` size (globals.css) reads as a text color and a later
// `text-muted-foreground` would silently drop it.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["2xs"],
    },
  },
});

/** Joins class names and lets later Tailwind utilities win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
