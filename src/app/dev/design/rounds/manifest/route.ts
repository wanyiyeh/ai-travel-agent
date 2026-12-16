import { WIDTHS } from "../_kit/types";
import { rounds } from "../registry";

// Read by scripts/design-check.mjs to know which variants to shoot.
export function GET() {
  return Response.json({ widths: WIDTHS, rounds });
}
