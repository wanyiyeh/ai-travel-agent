import { describe, expect, it } from "vitest";

import { withoutMissingMembers } from "./borderMembers";

const FILE = [
  "n1 v1 T x100.1 y5.1",
  "w10 v1 Tadmin_level=2 Nn1,n1",
  "r5 v1 Tname=State Mw10@outer,w99@outer",
  "r7 v3 Tname=Malaysia,note=M%20%M Mw10@outer,w98@outer,r5@subarea,n1@label",
  "",
].join("\n");

// Story: a country's reefs outside the download don't stop its import (#676).
describe("withoutMissingMembers", () => {
  it("drops only the border's members the file doesn't have", () => {
    const { opl, dropped } = withoutMissingMembers(FILE, "r7");
    expect(dropped).toBe(1);
    expect(opl.split("\n")[3]).toBe(
      "r7 v3 Tname=Malaysia,note=M%20%M Mw10@outer,r5@subarea,n1@label",
    );
    expect(opl.split("\n")[2]).toBe(FILE.split("\n")[2]);
  });

  it("leaves a complete border as it is", () => {
    const whole = FILE.replace("w98@outer,", "");
    expect(withoutMissingMembers(whole, "r7")).toEqual({
      opl: whole,
      dropped: 0,
    });
  });
});
