import { describe, it, expect } from "vitest";
import { defaults, validate, project, type Plan } from "./projection";
const start = {
  month: "2026-12",
  income: 100000,
  expense: 25000,
  investment: 10000,
  cash: 0,
  portfolio: 0,
};
const assumptions = {
  ...validate(defaults, start).plan,
  years: 1,
  inflation: 0,
  rate: 0,
  growth: 0,
};
const run = (changes: Partial<Plan> = {}) =>
  project(start, { ...assumptions, ...changes }, true)!;
describe("monthly projections", () => {
  it("moves SIP once and preserves net worth", () => {
    expect(run().rows[1]).toMatchObject({
      month: "2027-01",
      net: 75000,
      cash: 65000,
      portfolio: 10000,
    });
    expect(run({ sip: 20000 }).end.net).toBe(900000);
  });
  it("protects the floor, reports deficits and recovers after a pay break", () => {
    const result = run({ reserve: 45000, pause: 1, purchase: 5000, due: 2 });
    expect(result.rows[2]).toMatchObject({ cash: 45000, invested: 0 });
    expect(result.short).toBe(2);
    expect(result.low.cash).toBe(-25000);
    expect(result.breach?.month).toBe(start.month);
  });
  it("keeps scenario shocks out of the blueprint", () => {
    expect(
      project(
        start,
        { ...assumptions, earnings: -50000, pause: 3, purchase: 90000 },
        false,
      )?.end,
    ).toEqual(run().end);
  });
  it("applies annual changes after twelve months and discounts purchasing power", () => {
    const r = run({ years: 2, inflation: 10, growth: 5, goal: 800000 });
    expect(r.rows[12]).toMatchObject({
      flow: 75000,
      real: 818181.82,
      goal: 880000,
    });
    expect(r.rows[13].flow).toBe(77500);
    expect(r.hit?.month).toBe("2027-12");
  });
  it("compounds before posting contributions and accepts losses", () => {
    expect(run({ rate: 12 }).rows[1].portfolio).toBe(10000);
    expect(
      project(
        { ...start, portfolio: 100000, investment: 0 },
        { ...assumptions, rate: -10 },
        true,
      )?.end.portfolio,
    ).toBeCloseTo(90000, 1);
  });
  it("keeps fractional rupees and rejects unsafe balances", () => {
    expect(run({ spending: 0.01 }).end.net).toBe(899999.88);
    expect(
      project(
        { ...start, portfolio: 1e10 },
        { ...assumptions, rate: 30, years: 50 },
        true,
      ),
    ).toBeNull();
  });
  it("checks saved inputs and dependencies", () => {
    expect(validate(null, start).valid).toBe(false);
    expect(
      validate(
        {
          ...defaults,
          years: "1",
          rate: "Infinity",
          spending: "-25000.01",
          purchase: "1",
          due: "13",
          pause: "0.5",
        },
        start,
      ).errors,
    ).toMatchObject({
      rate: expect.any(String),
      spending: expect.any(String),
      due: expect.any(String),
      pause: expect.any(String),
    });
  });
});
