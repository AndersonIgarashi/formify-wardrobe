import { describe, expect, it } from "vitest";
import { timing } from "./ViewerStats";

describe("timing", () => {
  it("is zero without samples", () => {
    expect(timing([])).toEqual({ mean: 0, p95: 0 });
  });

  it("averages the samples and takes the 95th percentile of the sorted ones", () => {
    const samples = Array.from({ length: 20 }, (_, index) => 20 - index);
    expect(timing(samples)).toEqual({ mean: 10.5, p95: 20 });
  });

  it("leaves the samples in their order", () => {
    const samples = [3, 1, 2];
    timing(samples);
    expect(samples).toEqual([3, 1, 2]);
  });
});
