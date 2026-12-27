/** ログイン後の戻り先。外部サイトへ飛ばされないよう、サイト内のパスだけを通す */
export function safeReturnPath(input: string | null | undefined): string {
  return input && /^\/(?![/\\])[^\\\p{Cc}]*$/u.test(input) ? input : '/home';
}
