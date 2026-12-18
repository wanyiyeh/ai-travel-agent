import { ConvergeRefined } from "../../rounds/itinerary/converge/merged";

// The tickets page as it stands: the refined page from the uiflow rounds
// (converge-2), with every pick folded in. The original mock-up
// (TicketsMockup.tsx) stays for the rounds that compare against it.
export default function TicketsPage() {
  return <ConvergeRefined inShell />;
}
