export const NICKNAME_MAX = 30;

/** 前後の空白を除いたニックネーム。1〜30文字でなければ null。文字数はDBの char_length と同じ数え方にする */
export function normalizeNickname(input: string): string | null {
  const nickname = input.trim().normalize('NFC');
  const length = [...nickname].length;
  return length >= 1 && length <= NICKNAME_MAX && !/\p{Cc}/u.test(nickname) ? nickname : null;
}
