import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { handler as verifySessionHandler } from './verify-session';
import { handler as getOrdersHandler } from './get-orders';
import { handler as createBillHandler } from './create-bill';
import { extractSubPath, notFoundResponse, toNetlifyResponse } from '../_shared/router';

/**
 * Route dispatcher for /.netlify/functions/staff/* endpoints.
 */
export const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
  const subPath = extractSubPath(event.path, 'staff');

  if (subPath === '/verify-session') {
    return toNetlifyResponse(await verifySessionHandler(event, context));
  }
  if (subPath === '/get-orders') {
    return toNetlifyResponse(await getOrdersHandler(event, context));
  }
  if (subPath === '/create-bill') {
    return toNetlifyResponse(await createBillHandler(event, context));
  }

  return notFoundResponse('Staff route not found', subPath);
};
