import { describe, expect, it } from "vitest";
import { milestonesFromText, milestonesText, parseMilestones } from "../src/economy-rules";

describe("earning rules", () => {
  it("reads milestones typed as at:amount, sorted, deduped and bounded", () => {
    expect(milestonesFromText("10:1500, 3:250\n5=500, 3:300, bad, 0:5, 4:-1", "kills")).toEqual([
      { kills: 3, amount: 300 },
      { kills: 5, amount: 500 },
      { kills: 10, amount: 1500 },
    ]);
  });
  it("round-trips to text", () => {
    expect(milestonesText([{ days: 7, amount: 500 }, { days: 3, amount: 100 }], "days")).toBe("3:100, 7:500");
    expect(parseMilestones("junk", "days")).toEqual([]);
  });
});
