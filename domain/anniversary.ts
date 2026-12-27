export const ANNIVERSARY_LIMIT = 3;
export const CHANGE_INTERVAL_DAYS = 30;

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export type MonthDay = { month: number; day: number };

/** フォームの文字列から月日を読む。実在しない日付は null（2月29日は認める） */
export function parseMonthDay(month: string, day: string): MonthDay | null {
  if (!/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return null;
  const value = { month: Number(month), day: Number(day) };
  const last = DAYS[value.month - 1];
  return last && value.day >= 1 && value.day <= last ? value : null;
}
