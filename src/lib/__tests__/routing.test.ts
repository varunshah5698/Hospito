import { describe, expect, it } from "vitest";
import { haversineKm, estimateMinutes } from "@/lib/geo";

/**
 * The routing module's pure helpers. The network call itself is exercised in the
 * end-to-end scenario, not here.
 */

describe("haversineKm", () => {
  it("returns ~0 for the same point", () => {
    const p = { lat: 19.076, lon: 72.8777 };
    expect(haversineKm(p, p)).toBeLessThan(0.001);
  });

  it("matches a known Mumbai distance", () => {
    // Andheri station to Sion hospital is roughly 11-12 km straight line.
    const andheri = { lat: 19.1197, lon: 72.8466 };
    const sion = { lat: 19.0364, lon: 72.8592 };
    const km = haversineKm(andheri, sion);
    expect(km).toBeGreaterThan(8);
    expect(km).toBeLessThan(13);
  });

  it("is symmetric", () => {
    const a = { lat: 19.1, lon: 72.8 };
    const b = { lat: 19.2, lon: 72.9 };
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 6);
  });
});

describe("estimateMinutes", () => {
  it("never returns less than 2 minutes", () => {
    expect(estimateMinutes(0)).toBe(2);
    expect(estimateMinutes(0.1)).toBe(2);
  });

  it("scales with distance", () => {
    expect(estimateMinutes(10)).toBeGreaterThan(estimateMinutes(5));
  });

  it("applies a road factor above straight-line distance", () => {
    // 10 km straight line at 22 km/h with a 1.35 road factor is ~37 min.
    const mins = estimateMinutes(10);
    expect(mins).toBeGreaterThan(30);
    expect(mins).toBeLessThan(45);
  });
});
