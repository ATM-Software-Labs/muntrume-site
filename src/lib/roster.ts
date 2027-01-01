import { PILOTOS } from "./pilotos";
import ratingsSnapshot from "../data/driver-ratings.json";
import { assertUniqueRoster, mergeRoster, rosterBySlug } from "./roster.mjs";

export interface RosterEntry {
  id: string;
  slug: string;
  custId: number | null;
  fullName: string;
  name: string;
  role: string;
  dorsal: string;
  license: string;
  sr: number | null;
  irating: number | null;
  profileHref: string;
  memberType: "driver" | "staff";
}

export const ROSTER: RosterEntry[] = mergeRoster(PILOTOS, ratingsSnapshot.drivers);
assertUniqueRoster(PILOTOS, "PILOTOS");
assertUniqueRoster(ratingsSnapshot.drivers, "driver-ratings");
assertUniqueRoster(ROSTER, "ROSTER");

export function rosterEntry(slug: string): RosterEntry | null {
  return rosterBySlug(ROSTER, slug);
}

export function hasRealLicense(entry: RosterEntry | null | undefined): boolean {
  return Boolean(entry && (entry.license || entry.irating || entry.sr));
}
