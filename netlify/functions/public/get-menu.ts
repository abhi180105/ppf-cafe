// Netlify Function: Public Menu Endpoint
// GET /.netlify/functions/public/get-menu

import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { GetMenuQuerySchema, validate } from '../_shared/validation';
import { handleError, handleValidationError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logError, createChildLogger } from '../_shared/logging';

function json(statusCode: number, body: unknown, cacheControl = 'no-store') {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': cacheControl,
        },
        body: JSON.stringify(body),
    };
}

const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'get-menu' });

    if (event.httpMethod !== 'GET') {
        return json(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }

    const queryValidation = validate(GetMenuQuerySchema, event.queryStringParameters || {});
    if (!queryValidation.success) {
        return json(400, handleValidationError(queryValidation.errors, correlationId));
    }

    const { category, type, active_only, limit, offset } = queryValidation.data;

    try {
        const supabase = getSupabaseAdmin();

        let categoriesQuery = supabase
            .from('menu_categories')
            .select('id, name, description, display_order')
            .order('display_order', { ascending: true })
            .order('name', { ascending: true });
        if (active_only) {
            categoriesQuery = categoriesQuery.eq('is_active', true);
        }
        const { data: categories, error: catError } = await categoriesQuery;
        if (catError) throw catError;

        let menuQuery = supabase
            .from('menu_items')
            .select(
                'id, category_id, name, item_type, dine_price_paise, delivery_price_paise, availability, deliverable, image, description, is_active, menu_categories!inner(id, name, display_order, is_active)',
                { count: 'exact' }
            )
            .order('display_order', { referencedTable: 'menu_categories', ascending: true })
            .order('name', { ascending: true })
            .range(offset, offset + limit - 1);

        if (active_only) {
            menuQuery = menuQuery.eq('is_active', true).eq('menu_categories.is_active', true);
        }
        if (category) menuQuery = menuQuery.eq('menu_categories.name', category);
        if (type) menuQuery = menuQuery.eq('item_type', type);

        const { data: menuItems, error: menuError, count } = await menuQuery;
        if (menuError) throw menuError;

        let comboQuery = supabase
            .from('combos')
            .select(
                'id, name, description, regular_price_paise, combo_price_paise, savings_paise, image, is_active, combo_items(menu_item_id, quantity, menu_items(id, name, dine_price_paise, delivery_price_paise, availability, is_active))'
            )
            .order('name', { ascending: true });
        if (active_only) comboQuery = comboQuery.eq('is_active', true);
        const { data: combos, error: comboError } = await comboQuery;
        if (comboError) throw comboError;

        const now = new Date().toISOString();
        const { data: promotions, error: promoError } = await supabase
            .from('promotions')
            .select('id, code, title, description, discount_type, discount_value, min_order_paise, valid_from, valid_to, max_uses, used_count, is_active')
            .eq('is_active', true)
            .lte('valid_from', now)
            .gte('valid_to', now)
            .order('valid_from', { ascending: true });
        if (promoError) throw promoError;

        const { data: settings, error: settingsError } = await supabase
            .from('cafe_settings')
            .select('is_open, open_time, close_time, timezone, latitude, longitude, delivery_radius_km, whatsapp_number')
            .single();
        if (settingsError) throw settingsError;

        const response = {
            categories: (categories || []).map((c) => ({
                id: c.id,
                name: c.name,
                description: c.description || '',
                display_order: c.display_order,
            })),
            menu: (menuItems || []).map((item) => {
                const catRel = Array.isArray(item.menu_categories) ? item.menu_categories[0] : item.menu_categories;
                return {
                    id: item.id,
                    category_id: item.category_id,
                    category: catRel?.name || 'Uncategorized',
                    name: item.name,
                    type: item.item_type,
                    dine_price_paise: item.dine_price_paise,
                    delivery_price_paise: item.delivery_price_paise,
                    availability: item.availability,
                    deliverable: item.deliverable,
                    image: item.image || '',
                    description: item.description || '',
                };
            }),
            combos: (combos || []).map((combo) => ({
                id: combo.id,
                name: combo.name,
                description: combo.description || '',
                regular_price_paise: combo.regular_price_paise,
                combo_price_paise: combo.combo_price_paise,
                savings_paise: combo.savings_paise,
                image: combo.image || '',
                items: (combo.combo_items || []).map((ci) => {
                    const mi = Array.isArray(ci.menu_items) ? ci.menu_items[0] : ci.menu_items;
                    return {
                        menu_item_id: ci.menu_item_id,
                        quantity: ci.quantity,
                        name: mi?.name || '',
                        dine_price_paise: mi?.dine_price_paise ?? 0,
                        delivery_price_paise: mi?.delivery_price_paise ?? 0,
                    };
                }),
            })),
            promotions: (promotions || []).map((promo) => ({
                id: promo.id,
                code: promo.code,
                title: promo.title,
                description: promo.description || '',
                discount_type: promo.discount_type,
                discount_value: promo.discount_value,
                min_order_paise: promo.min_order_paise,
                valid_from: promo.valid_from,
                valid_to: promo.valid_to,
                max_uses: promo.max_uses,
                used_count: promo.used_count,
            })),
            settings: settings
                ? {
                    is_open: settings.is_open,
                    open_time: settings.open_time,
                    close_time: settings.close_time,
                    timezone: settings.timezone,
                    latitude: settings.latitude,
                    longitude: settings.longitude,
                    delivery_radius_km: settings.delivery_radius_km,
                    whatsapp_number: settings.whatsapp_number,
                }
                : null,
            meta: { total_menu_items: count || 0, limit, offset },
        };

        logger.info('Menu fetched successfully', {
            categoryCount: response.categories.length,
            itemCount: response.menu.length,
            comboCount: response.combos.length,
            promoCount: response.promotions.length,
        });

        return json(200, createSuccessResponse(response, correlationId), 'public, max-age=15, stale-while-revalidate=30');
    } catch (err) {
        logError('Failed to fetch menu', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return json(500, handleError(err, correlationId));
    }
};

export { handler };
