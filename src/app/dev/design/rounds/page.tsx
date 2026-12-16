import { RoundsIndex } from "./_kit/RoundsIndex";
import { rounds } from "./registry";

export default function RoundsPage() {
  return <RoundsIndex rounds={rounds} />;
}
