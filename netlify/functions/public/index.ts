import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { handler as getMenuHandler } from './get-menu';
import { handler as getStatusHandler } from './get-status';
import { handler as placeOrderHandler } from './place-order';
import { handler as submitReviewHandler } from './submit-review';
import { handler as trackOrderHandler } from './track-order';
import { handler as getReviewsHandler } from './get-reviews';
import { extractSubPath, notFoundResponse, toNetlifyResponse } from '../_shared/router';

/**
 * Route dispatcher for /.netlify/functions/public/* endpoints.
 */
export const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
  const subPath = extractSubPath(event.path, 'public');

  if (subPath === '/get-menu') {
    return toNetlifyResponse(await getMenuHandler(event, context));
  }
  if (subPath === '/get-status') {
    return toNetlifyResponse(await getStatusHandler(event, context));
  }
  if (subPath === '/place-order') {
    return toNetlifyResponse(await placeOrderHandler(event, context));
  }
  if (subPath === '/submit-review') {
    return toNetlifyResponse(await submitReviewHandler(event, context));
  }
  if (subPath === '/track-order') {
    return toNetlifyResponse(await trackOrderHandler(event, context));
  }
  if (subPath === '/get-reviews') {
    return toNetlifyResponse(await getReviewsHandler(event, context));
  }

  return notFoundResponse('Public route not found', subPath);
};
