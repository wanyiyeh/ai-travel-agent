import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { actorFromSession } from "@/lib/auth/actor";
import { openDestinations } from "@/lib/osm/osmTripSources";

// Where this user can go abroad, for the form's destination menu: the open
// countries' airports, grouped by country. null when nothing is restricted.
// Which countries are open is a server setting and differs for admins, so
// unlike /api/v1/airports it can't be built ahead. generate-stream checks
// again when the trip is made.
export async function GET() {
  const isAdmin = actorFromSession(await auth())?.isAdmin === true;
  return NextResponse.json({ destinations: openDestinations(isAdmin) ?? null });
}
