import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { handler as dashboardHandler } from './dashboard';
import { handler as ordersHandler } from './orders';
import { handler as orderDetailsHandler } from './order-details';
import { handler as orderStatusHandler } from './order-status';
import { handler as confirmPaymentHandler } from './confirm-payment';
import { handler as menuCategoriesHandler } from './menu-categories';
import { handler as menuItemsHandler } from './menu-items';
import { handler as combosHandler } from './combos';
import { handler as promotionsHandler } from './promotions';
import { handler as billsHandler } from './bills';
import { handler as expensesHandler } from './expenses';
import { handler as refundsHandler } from './refunds';
import { handler as reviewsHandler } from './reviews';
import { handler as auditLogsHandler } from './audit-logs';
import { handler as settingsHandler } from './settings';
import { handler as inventoryHandler } from './inventory';
import { handler as reportsHandler } from './reports';
import { extractSubPath, notFoundResponse, toNetlifyResponse } from '../_shared/router';

/**
 * Route dispatcher for /.netlify/functions/admin/* endpoints.
 */
export const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
  const subPath = extractSubPath(event.path, 'admin');

  if (subPath === '/dashboard') {
    return toNetlifyResponse(await dashboardHandler(event, context));
  }
  if (subPath === '/orders') {
    return toNetlifyResponse(await ordersHandler(event, context));
  }
  if (/^\/orders\/[^/]+\/status$/.test(subPath)) {
    return toNetlifyResponse(await orderStatusHandler(event, context));
  }
  if (/^\/orders\/[^/]+\/confirm-payment$/.test(subPath)) {
    return toNetlifyResponse(await confirmPaymentHandler(event, context));
  }
  if (/^\/orders\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await orderDetailsHandler(event, context));
  }
  if (subPath === '/menu/categories' || /^\/menu\/categories\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await menuCategoriesHandler(event, context));
  }
  if (subPath === '/menu/items' || /^\/menu\/items\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await menuItemsHandler(event, context));
  }
  if (subPath === '/combos' || /^\/combos\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await combosHandler(event, context));
  }
  if (subPath === '/promotions' || /^\/promotions\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await promotionsHandler(event, context));
  }
  if (subPath === '/bills' || /^\/bills\/[^/]+(\/void)?$/.test(subPath)) {
    return toNetlifyResponse(await billsHandler(event, context));
  }
  if (subPath === '/expenses' || /^\/expenses\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await expensesHandler(event, context));
  }
  if (subPath === '/refunds') {
    return toNetlifyResponse(await refundsHandler(event, context));
  }
  if (subPath === '/reviews' || /^\/reviews\/[^/]+$/.test(subPath)) {
    return toNetlifyResponse(await reviewsHandler(event, context));
  }
  if (subPath === '/audit-logs') {
    return toNetlifyResponse(await auditLogsHandler(event, context));
  }
  if (subPath === '/settings/cafe') {
    return toNetlifyResponse(await settingsHandler(event, context));
  }
  if (subPath === '/inventory' || subPath.startsWith('/inventory/')) {
    return toNetlifyResponse(await inventoryHandler(event, context));
  }
  if (subPath === '/reports' || subPath === '/reports/export') {
    return toNetlifyResponse(await reportsHandler(event, context));
  }

  return notFoundResponse('Admin route not found', subPath);
};
