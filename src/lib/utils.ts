import { createCn } from "cn/config";

// Class merging for shadcn/ui and every component here. The merge tables only
// know Tailwind's default scale; without the extension the custom `text-2xs`
// size (globals.css) reads as a text color and a later `text-muted-foreground`
// would silently drop it.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["2xs"] }],
    },
  },
});
