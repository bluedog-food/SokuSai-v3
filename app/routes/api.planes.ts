import { z } from 'zod';
import { requireSameOrigin } from '../../server/auth.ts';
import { db } from '../../server/db/client.ts';
import { AppError } from '../../server/errors.ts';
import { consume } from '../../server/rate-limit.ts';
import { fly } from '../../server/services/planes.ts';
import { api } from '../api.server.ts';
import { isUuid } from '../http.server.ts';
import type { Route } from './+types/api.planes';

const bodySchema = z.object({ requestId: z.guid() });

export const action = ({ request, params }: Route.ActionArgs) => {
  requireSameOrigin(request);
  return api(request, async (userId) => {
    const { registrationId } = params;
    if (request.method !== 'POST' || !isUuid(registrationId)) throw new AppError('NOT_FOUND');
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new AppError('INVALID_REQUEST');
    await consume('fly', userId);
    const { star, isSpecial, replayed } = await fly(db(), { userId, registrationId, requestId: body.data.requestId });
    return { status: replayed ? 200 : 201, body: { star, isSpecial } };
  });
};
