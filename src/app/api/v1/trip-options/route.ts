import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { actorFromSession } from "@/lib/auth/actor";
import { osmCountriesFor } from "@/lib/osm/osmTripSources";

// What the form can offer for a trip that arrives and leaves at these
// airports, with a pet along or not (pets=1). The traveler's own places (PLAN-017) need an OpenStreetMap trip,
// and which countries are on is a server setting. generate-stream decides
// again when the trip is made; this only keeps the form from offering
// something that would be ignored.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const airports = [params.get("arrival"), params.get("returnDeparture")];
  const pets = params.get("pets") === "1";
  const isAdmin = actorFromSession(await auth())?.isAdmin === true;
  const wantedPlaces =
    airports.every((code): code is string => Boolean(code)) &&
    osmCountriesFor(airports, isAdmin, { pets }) !== undefined;
  return NextResponse.json({ wantedPlaces });
}
