import { z } from "zod";
import { daysBetween, isValidDate } from "./dates";
import { PAY_DAY_SHIFTS } from "./payday";

/** API の入力スキーマ (サーバーとクライアントで共有) */

const yen = (label: string, max: number) =>
  z
    .number({ error: `${label}を数値で入力してください` })
    .int(`${label}は整数で入力してください`)
    .min(0, `${label}は0以上で入力してください`)
    .max(max, `${label}が大きすぎます`);

const day = (label: string) =>
  z
    .number({ error: `${label}を指定してください` })
    .int(`${label}が正しくありません`)
    .min(1, `${label}が正しくありません`)
    .max(31, `${label}が正しくありません`);

export const time = z
  .string()
  .regex(/^([01]\d|2[0-4]):[0-5]\d$/, "時刻は HH:MM で入力してください")
  .refine((v) => v <= "24:00", "時刻は 24:00 までで入力してください");

export const settingsInput = z.object({
  hourlyWage: yen("時給", 100_000),
  transportPerDay: yen("交通費", 100_000),
  incomeWallYen: yen("年収の壁", 100_000_000).nullable(),
  wallLabel: z.string().trim().max(40, "壁の名前は40文字までです").nullable(),
  includeTransportInWall: z.boolean(),
  /* 給料日の設定。古い画面から保存されたときに消さないよう省略可 (省略時は変更しない) */
  payDay: day("給料日").nullable().optional(),
  closingDay: day("締め日").optional(),
  payMonthOffset: z.number().int().min(0).max(2, "支払月は当月〜翌々月で指定してください").optional(),
  payDayShift: z.enum(PAY_DAY_SHIFTS, { error: "土日の扱いが正しくありません" }).optional(),
});
export type SettingsInput = z.infer<typeof settingsInput>;

export const shiftCodeInput = z
  .object({
    symbol: z.string().trim().min(1, "記号を入力してください").max(8, "記号は8文字までです"),
    isOff: z.boolean(),
    startTime: time.nullable(),
    endTime: time.nullable(),
    breakMinutes: z
      .number()
      .int()
      .min(0, "休憩は0分以上で入力してください")
      .max(24 * 60, "休憩が長すぎます"),
  })
  .refine((v) => v.isOff || (v.startTime && v.endTime), {
    message: "開始・終了時刻を入力してください",
  })
  // 同じ時刻だと日跨ぎ扱いになり24時間勤務として計算されてしまうため
  .refine((v) => v.isOff || v.startTime !== v.endTime, {
    message: "開始と終了が同じ時刻です",
  })
  .transform((v) => (v.isOff ? { ...v, startTime: null, endTime: null, breakMinutes: 0 } : v));
export type ShiftCodeInput = z.input<typeof shiftCodeInput>;

/** メンバー1人あたりの別名の上限 */
export const MAX_ALIASES = 20;

export const memberInput = z.object({
  name: z.string().trim().min(1, "名前を入力してください").max(40, "名前は40文字までです"),
  aliases: z
    .array(z.string().trim().min(1).max(40))
    .max(MAX_ALIASES, `別名は${MAX_ALIASES}個までです`)
    .transform((a) => [...new Set(a)]),
  isMe: z.boolean(),
});
export type MemberInput = z.infer<typeof memberInput>;

export const dateString = z.string().refine(isValidDate, "日付は YYYY-MM-DD で入力してください");

export const shiftInput = z
  .object({
    memberId: z.string().min(1, "メンバーを選んでください"),
    date: dateString,
    shiftCodeId: z.string().min(1).nullable(),
    startTime: time,
    endTime: time,
    breakMinutes: z
      .number()
      .int()
      .min(0, "休憩は0分以上で入力してください")
      .max(24 * 60, "休憩が長すぎます"),
  })
  .refine((v) => v.startTime !== v.endTime, { message: "開始と終了が同じ時刻です" });
export type ShiftInput = z.infer<typeof shiftInput>;

/** 一度に取得できる期間の上限 (日) */
export const MAX_RANGE_DAYS = 62;

export const shiftRangeQuery = z
  .object({ from: dateString, to: dateString })
  .refine((v) => v.from <= v.to, { message: "期間の指定が正しくありません" })
  .refine((v) => daysBetween(v.from, v.to) < MAX_RANGE_DAYS, {
    message: `期間は${MAX_RANGE_DAYS}日以内で指定してください`,
  });

export const gcalSettingsInput = z.object({
  titleMode: z.enum(["symbol", "workplace"]),
  workplaceName: z.string().trim().max(40, "バイト先名は40文字までです").nullable(),
});
export type GcalSettingsInput = z.infer<typeof gcalSettingsInput>;
