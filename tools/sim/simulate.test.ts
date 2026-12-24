import { describe, expect, it } from "vitest";
import { simulateRun } from "./simulate";

describe("simulação", () => {
  it.each(["swordsman", "mage"] as const)("%s: mesma seed, mesmo resultado; outra seed, outro", (classId) => {
    const first = simulateRun(7, classId, "medio");
    expect(simulateRun(7, classId, "medio")).toEqual(first);
    expect(simulateRun(8, classId, "medio")).not.toEqual(first);
  }, 30_000);

  it("toda run termina, e a contagem fecha", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const run = simulateRun(seed, "swordsman", "medio");
      expect(run.end).not.toBe("limite");
      expect(run.killer !== null).toBe(run.end === "morte");
      expect(run.floorTimes).toHaveLength(run.floor);
      expect(run.floorTimes.reduce((a, b) => a + b, 0)).toBeCloseTo(run.time, 5);
      expect(Object.values(run.picked).reduce((a, b) => a + b, 0)).toBe(run.floor - 1);
    }
  }, 30_000);
});
