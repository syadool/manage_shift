/** 締め日・給料日の計算 (純粋関数) */
import { addDays, addMonths, monthRange, weekday } from "./dates";

/** 給料日が土日にあたるとき: ずらさない / 前の平日 / 後の平日 (祝日は考慮しない) */
export const PAY_DAY_SHIFTS = ["none", "before", "after"] as const;
export type PayDayShift = (typeof PAY_DAY_SHIFTS)[number];

/** 月末を表す日 (31 = 末日。短い月は月末に丸める) */
export const LAST_DAY = 31;

export type PaydayRule = {
  /** 給料日 1〜31 (31 = 末日) */
  payDay: number;
  /** 締め日 1〜31 (31 = 末締め) */
  closingDay: number;
  /** 0 = 当月 / 1 = 翌月 / 2 = 翌々月払い */
  payMonthOffset: number;
  payDayShift: PayDayShift;
};

export type PayPeriod = {
  /** 支払月 "YYYY-MM" (土日でずれる前の給料日の月) */
  payMonth: string;
  payDate: string;
  /** 対象の勤務期間 [from, to] */
  from: string;
  to: string;
};

/** その月の day 日。月の日数を超えるときは月末 */
export function dayInMonth(month: string, day: number): string {
  const { to } = monthRange(month);
  return day >= Number(to.slice(8, 10)) ? to : `${month}-${String(day).padStart(2, "0")}`;
}

/** その月の給料日 (土日の補正込み) */
export function paydayOf(month: string, rule: PaydayRule): string {
  const date = dayInMonth(month, rule.payDay);
  const w = weekday(date);
  if (rule.payDayShift === "none" || (w !== 0 && w !== 6)) return date;
  if (rule.payDayShift === "before") return addDays(date, w === 6 ? -1 : -2);
  return addDays(date, w === 6 ? 2 : 1);
}

/** その月の給料日と、それで支払われる勤務期間 (前回の締め日の翌日〜締め日) */
export function periodFor(payMonth: string, rule: PaydayRule): PayPeriod {
  const closeMonth = addMonths(payMonth, -rule.payMonthOffset);
  return {
    payMonth,
    payDate: paydayOf(payMonth, rule),
    from: addDays(dayInMonth(addMonths(closeMonth, -1), rule.closingDay), 1),
    to: dayInMonth(closeMonth, rule.closingDay),
  };
}

/** その年の1〜12月の給料日 */
export function paydaysInYear(year: number, rule: PaydayRule): PayPeriod[] {
  return Array.from({ length: 12 }, (_, i) => periodFor(`${year}-${String(i + 1).padStart(2, "0")}`, rule));
}

/** 今日以降で最初の給料日 (今日を含む) */
export function nextPayday(today: string, rule: PaydayRule): PayPeriod {
  const month = today.slice(0, 7);
  // 「後の平日」で前月の給料日が今月にずれ込むことがあるので前月から見る
  for (let n = -1; ; n++) {
    const p = periodFor(addMonths(month, n), rule);
    if (p.payDate >= today) return p;
  }
}

/** [from, to] に入る給料日と対象期間 (土日の補正で前後の月から入ってくるものも含む) */
export function paydaysBetween(from: string, to: string, rule: PaydayRule): PayPeriod[] {
  const result: PayPeriod[] = [];
  for (let m = addMonths(from.slice(0, 7), -1); m <= addMonths(to.slice(0, 7), 1); m = addMonths(m, 1)) {
    const p = periodFor(m, rule);
    if (p.payDate >= from && p.payDate <= to) result.push(p);
  }
  return result;
}
