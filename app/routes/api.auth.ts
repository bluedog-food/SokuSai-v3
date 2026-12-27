import { auth } from '../../server/auth.ts';
import type { Route } from './+types/api.auth';

/** Googleから戻る経路だけを公開する。ログインの開始とログアウトは、画面のactionから呼ぶ */
export const loader = ({ request }: Route.LoaderArgs) => auth().handler(request);
