import { describe, expect, it } from "vitest";
import { dayInMonth, nextPayday, paydayOf, paydaysBetween, paydaysInYear, periodFor, type PaydayRule } from "../src/shared/payday";

// 末締め翌月25日払い
const rule: PaydayRule = { payDay: 25, closingDay: 31, payMonthOffset: 1, payDayShift: "none" };

describe("payday", () => {
  it("月の日数を超える日は月末に丸める", () => {
    expect(dayInMonth("2026-02", 31)).toBe("2026-02-28");
    expect(dayInMonth("2028-02", 30)).toBe("2028-02-29");
    expect(dayInMonth("2026-04", 15)).toBe("2026-04-15");
  });

  it("末締め翌月25日払い: 1月の給料日は前年12月分", () => {
    expect(periodFor("2026-01", rule)).toEqual({
      payMonth: "2026-01",
      payDate: "2026-01-25",
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });

  it("15日締め当月末払い", () => {
    const r = { ...rule, closingDay: 15, payDay: 31, payMonthOffset: 0 };
    expect(periodFor("2026-02", r)).toMatchObject({ payDate: "2026-02-28", from: "2026-01-16", to: "2026-02-15" });
  });

  it("30日締め: 期間が途切れない", () => {
    const r = { ...rule, closingDay: 30 };
    const ps = paydaysInYear(2026, r);
    for (let i = 1; i < 12; i++) {
      const prevTo = new Date(`${ps[i - 1].to}T00:00:00Z`).getTime();
      expect(new Date(`${ps[i].from}T00:00:00Z`).getTime() - prevTo).toBe(86_400_000);
    }
  });

  it("土日の扱い: ずらさない / 前の平日 / 後の平日", () => {
    // 2026-04-25 は土曜、2026-10-25 は日曜
    expect(paydayOf("2026-04", rule)).toBe("2026-04-25");
    expect(paydayOf("2026-04", { ...rule, payDayShift: "before" })).toBe("2026-04-24");
    expect(paydayOf("2026-04", { ...rule, payDayShift: "after" })).toBe("2026-04-27");
    expect(paydayOf("2026-10", { ...rule, payDayShift: "before" })).toBe("2026-10-23");
    expect(paydayOf("2026-10", { ...rule, payDayShift: "after" })).toBe("2026-10-26");
  });

  it("次の給料日は当日を含み、過ぎていれば翌月", () => {
    expect(nextPayday("2026-12-25", rule).payDate).toBe("2026-12-25");
    expect(nextPayday("2026-12-26", rule)).toMatchObject({ payDate: "2027-01-25", from: "2026-12-01" });
  });

  it("後の平日にずれて月をまたぐ給料日も拾う", () => {
    // 2026-10-31 は土曜 → 11/2 (月)
    const r = { ...rule, payDay: 31, payDayShift: "after" as const };
    expect(nextPayday("2026-11-01", r)).toMatchObject({ payMonth: "2026-10", payDate: "2026-11-02" });
    expect(paydaysBetween("2026-11-01", "2026-11-30", r).map((p) => p.payDate)).toEqual(["2026-11-02", "2026-11-30"]);
  });
});
