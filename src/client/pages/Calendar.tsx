import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { workedMinutes } from "../../shared/calc";
import { addMonths, calendarCells, isValidDate, monthRange, today, WEEKDAYS, weekday } from "../../shared/dates";
import type { PaySummary } from "../../shared/calc";
import type { PayPeriod } from "../../shared/payday";
import { ICON_PROPS } from "../components/Layout";
import { Button, ErrorText, Hint } from "../components/ui";
import {
  coworkersOn,
  formatMinutes,
  shortTime,
  unknownShiftTitle,
  useShiftData,
  type Member,
  type Shift,
  type UnknownShift,
} from "../lib/shiftData";
import { useResource } from "../lib/useResource";

const monthLabel = (m: string) => `${Number(m.slice(0, 4))}年${Number(m.slice(5, 7))}月`;
type Payday = PayPeriod & PaySummary;

/** "2026-10-26" -> "10/26" */
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
export const periodLabel = (p: PayPeriod) => `${md(p.from)}〜${md(p.to)}分`;
const paydayAmount = (p: PaySummary) => `約${p.total.toLocaleString("ja-JP")}円`;

export const dayLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}（${WEEKDAYS[weekday(d)]}）`;

export function Calendar() {
  const [params, setParams] = useSearchParams();
  const now = today();
  // 存在しない月 (例: 2026-13) は今月として扱う
  const m = params.get("m") ?? "";
  const month = /^\d{4}-\d{2}$/.test(m) && isValidDate(`${m}-01`) ? m : now.slice(0, 7);
  const { from, to } = monthRange(month);
  const { loaded, error, me, memberById, codes, byDate, unknownByDate } = useShiftData(from, to);
  const codeById = new Map(codes.map((c) => [c.id, c]));
  // シフトの記号 (手入力で記号なしのシフトは空)
  const symbolOf = (s: Shift) => (s.shiftCodeId ? (codeById.get(s.shiftCodeId)?.symbol ?? "") : "");
  const go = (n: number) => setParams({ m: addMonths(month, n) });
  // 給料日と、その日に支払われる見込み額
  const { data: paydayData } = useResource<{ paydays: Payday[] }>(`/stats/paydays?from=${from}&to=${to}`);
  const paydays = new Map((paydayData?.paydays ?? []).map((p) => [p.payDate, p]));

  const cells = calendarCells(month);
  // 自分の時間未登録のシフト (記号表に無い記号で取り込んだもの)
  const myUnknown = (d: string) => (me ? (unknownByDate.get(d) ?? []).filter((u) => u.memberId === me.id) : []);
  const listDays = cells
    .filter((d): d is string => !!d)
    .map((d) => ({ date: d, ...coworkersOn(byDate.get(d) ?? [], me?.id ?? null), unknown: myUnknown(d) }))
    .filter((d) => d.mine.length > 0 || d.unknown.length > 0);
  // 出勤日数・実働は時間がわかるシフトだけで数える
  const myDays = listDays.filter((d) => d.mine.length > 0);
  const unknownDays = listDays.filter((d) => d.mine.length === 0).length;
  const totalMinutes = myDays.reduce((sum, d) => sum + d.mine.reduce((s, m) => s + workedMinutes(m), 0), 0);
  const name = (id: string) => memberById.get(id)?.name ?? "";

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between pb-2">
        <p className="text-base">{monthLabel(month)}</p>
        <div className="flex gap-2">
          <Button variant="ghost" aria-label="前の月" onClick={() => go(-1)}>
            <ChevronLeft {...ICON_PROPS} />
          </Button>
          <Button variant="ghost" aria-label="次の月" onClick={() => go(1)}>
            <ChevronRight {...ICON_PROPS} />
          </Button>
        </div>
      </div>

      <ErrorText>{error && `読み込みに失敗しました: ${error}`}</ErrorText>

      {loaded && !me && (
        <Hint>
          <Link to="/settings" className="underline">
            設定
          </Link>
          で「自分」のメンバーを登録すると、自分のシフトが表示されます
        </Hint>
      )}

      <div className="grid grid-cols-7 border-b border-ink-100">
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-1 text-xs text-ink-500">
            {w}
          </div>
        ))}
        {cells.map((d, i) =>
          d ? (
            <DayCell
              key={d}
              date={d}
              isToday={d === now}
              payday={paydays.get(d)}
              {...coworkersOn(byDate.get(d) ?? [], me?.id ?? null)}
              unknown={myUnknown(d)}
              memberName={name}
              symbolOf={symbolOf}
            />
          ) : (
            <div key={`e${i}`} className="border-t border-ink-100" />
          ),
        )}
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-3 pb-2 text-sm">
        <span>
          <span className="text-ink-500">出勤 </span>
          {myDays.length}日
        </span>
        <span>
          <span className="text-ink-500">実働 </span>
          {formatMinutes(totalMinutes)}
        </span>
        {[...paydays.values()].map((p) => (
          <span key={p.payDate}>
            <span className="text-ink-500">給料日 </span>
            {dayLabel(p.payDate)}
            <span className="pl-1 tabular-nums">{paydayAmount(p)}</span>
          </span>
        ))}
        {unknownDays > 0 && (
          <span className="text-ink-500" title="記号表に無い記号の日は、出勤・実働に含めていません">
            時間未登録 {unknownDays}日
          </span>
        )}
      </div>

      <ul className="border-t border-ink-100">
        {listDays.map((d) => (
          <li key={d.date} className="border-b border-ink-100">
            <Link to={`/day/${d.date}`} className="grid grid-cols-[80px_1fr] gap-2 py-1 sm:grid-cols-[80px_120px_1fr]">
              <span className="text-sm">{dayLabel(d.date)}</span>
              <span className="text-sm">
                {d.mine
                  .map((m) => {
                    const time = `${shortTime(m.startTime)}–${shortTime(m.endTime)}`;
                    const symbol = symbolOf(m);
                    return symbol ? `${symbol} ${time}` : time;
                  })
                  .join(", ")}
                {d.unknown.map((u) => (
                  <span key={u.id} title={unknownShiftTitle(u.symbol)} className="text-ink-500">
                    {d.mine.length > 0 ? ", " : ""}
                    {u.symbol}（時間未登録）
                  </span>
                ))}
              </span>
              <span className="col-start-2 text-sm text-ink-500 sm:col-start-auto">
                {d.coworkers.map((c) => name(c.memberId)).join("、") || "—"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DayCell({
  date,
  isToday,
  payday,
  mine,
  unknown,
  coworkers,
  memberName,
  symbolOf,
}: {
  date: string;
  isToday: boolean;
  payday: Payday | undefined;
  mine: Shift[];
  unknown: UnknownShift[];
  coworkers: { memberId: string }[];
  memberName: (id: string) => Member["name"];
  symbolOf: (s: Shift) => string;
}) {
  const day = Number(date.slice(8, 10));
  return (
    <Link to={`/day/${date}`} className="block min-h-8 border-t border-ink-100 pt-1 pr-1 pb-1 md:min-h-12">
      <span className={`text-xs ${isToday ? "font-bold text-ink-900 underline underline-offset-4" : "text-ink-500"}`}>
        {day}
      </span>
      {payday && (
        <span className="group/payday relative ml-1 inline-block rounded-sm border border-ink-300 px-0.5 text-xs leading-none text-ink-700">
          <span aria-hidden="true" className="md:hidden">¥</span>
          <span className="sr-only md:not-sr-only">給料日</span>
          <span className="sr-only">{` ${paydayAmount(payday)}（${periodLabel(payday)}）`}</span>
          {/* ポイントすると見込み額を表示。右端の列ははみ出さないよう右寄せにする */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-full z-10 mt-1 hidden rounded-sm border border-ink-100 bg-white px-1 py-0.5 text-xs leading-tight whitespace-nowrap text-ink-900 shadow-sm group-hover/payday:block ${weekday(date) >= 4 ? "right-0" : "left-0"}`}
          >
            給料日 {paydayAmount(payday)}
            <span className="block text-ink-500">{periodLabel(payday)}</span>
          </span>
        </span>
      )}
      {mine.map((m) => {
        const symbol = symbolOf(m);
        return (
          <span
            key={m.id}
            className="mt-1 block rounded-sm bg-ink-900 py-0.5 text-center text-xs leading-tight text-white md:px-1 md:text-left"
          >
            {symbol && <span className="block truncate font-bold">{symbol}</span>}
            {/* スマホ幅ではマスが狭いので、開始と終了を2行に分けて表示する */}
            <span className="block whitespace-nowrap md:inline">{shortTime(m.startTime)}</span>
            <span className="block whitespace-nowrap md:inline">
              <span className="hidden md:inline">–</span>
              {shortTime(m.endTime)}
            </span>
          </span>
        );
      })}
      {unknown.map((u) => (
        <span
          key={u.id}
          title={unknownShiftTitle(u.symbol)}
          className="mt-1 block truncate rounded-sm bg-ink-100 text-center text-xs leading-3 text-ink-500 md:px-1 md:text-left"
        >
          {u.symbol}
          <span className="sr-only">（時間未登録）</span>
        </span>
      ))}
      {coworkers.length > 0 && (
        <>
          <span className="block pt-1 text-xs text-ink-500 md:hidden">+{coworkers.length}</span>
          <span className="hidden pt-1 text-xs text-ink-500 md:block">
            {coworkers.slice(0, 3).map((c) => (
              <span key={c.memberId} className="block truncate">
                {memberName(c.memberId)}
              </span>
            ))}
            {coworkers.length > 3 && <span className="block">+{coworkers.length - 3}</span>}
          </span>
        </>
      )}
    </Link>
  );
}
