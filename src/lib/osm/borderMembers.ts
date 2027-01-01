// #676: a country's border relation, as cut from a Geofabrik extract. The
// extract leaves out whatever lies beyond its own outline, such as Malaysia's
// reefs in the Spratlys, and osmium builds no polygon at all from a relation
// with a member missing. Works on osmium's OPL text format, one object a line.

const MEMBERS = / M(\S*)/;

/**
 * `opl` with the relation `border` (「r2108121」) listing only members the file
 * has, and how many it lost. Dropping one that leaves a gap is safe: the
 * border doesn't close then, and the import stops.
 */
export function withoutMissingMembers(
  opl: string,
  border: string,
): { opl: string; dropped: number } {
  const lines = opl.split("\n");
  const present = new Set(lines.map((line) => line.split(" ", 1)[0]));
  let dropped = 0;
  const kept = lines.map((line) => {
    if (!line.startsWith(`${border} `)) return line;
    return line.replace(MEMBERS, (_, list: string) => {
      const members = list.split(",").filter(Boolean);
      const found = members.filter((m) => present.has(m.split("@", 1)[0]));
      dropped += members.length - found.length;
      return ` M${found.join(",")}`;
    });
  });
  return { opl: kept.join("\n"), dropped };
}
