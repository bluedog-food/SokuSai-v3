import { db } from '../../server/db/client.ts';
import { AppError } from '../../server/errors.ts';
import { getMyStars } from '../../server/services/skies.ts';
import { api } from '../api.server.ts';
import { isUuid } from '../http.server.ts';
import type { Route } from './+types/api.mine';

export const loader = ({ request, params: { skyId } }: Route.LoaderArgs) =>
  api(request, async (userId) => {
    const mine = isUuid(skyId) ? await getMyStars(db(), userId, skyId) : null;
    if (!mine) throw new AppError('NOT_FOUND');
    return { body: mine };
  });
