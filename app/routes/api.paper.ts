import { db } from '../../server/db/client.ts';
import { AppError } from '../../server/errors.ts';
import { getPaper } from '../../server/services/planes.ts';
import { api } from '../api.server.ts';
import { isUuid } from '../http.server.ts';
import type { Route } from './+types/api.paper';

export const loader = ({ request, params }: Route.LoaderArgs) =>
  api(request, async (userId) => {
    if (!isUuid(params.registrationId)) throw new AppError('NOT_FOUND');
    return { body: await getPaper(db(), userId, params.registrationId) };
  });
