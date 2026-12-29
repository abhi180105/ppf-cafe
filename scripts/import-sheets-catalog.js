import { createClient } from '@supabase/supabase-js';

const VALID_TYPES = new Set(['veg', 'egg', 'drinks']);

export function toPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function normalizeSheetMenu(rawMenu) {
  const items = Array.isArray(rawMenu?.menu) ? rawMenu.menu : Array.isArray(rawMenu) ? rawMenu : [];
  const seenSourceIds = new Set();
  const seenCategoryNames = new Set();
  const duplicates = [];
  const invalid = [];
  const normalizedItems = [];
  const categories = [];
  const categorySeen = new Set();

  for (const raw of items) {
    const categoryName = String(raw.category || '').trim();
    const name = String(raw.name || '').trim();
    const itemType = String(raw.type || '').trim().toLowerCase();
    const sourceId = raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== ''
      ? String(raw.id).trim()
      : `${categoryName.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

    const dinePricePaise = toPaise(raw.dinePrice);
    const deliveryPricePaise = toPaise(raw.deliveryPrice);

    if (!categoryName || !name || !VALID_TYPES.has(itemType) || dinePricePaise === null || deliveryPricePaise === null) {
      invalid.push({ sourceId, name, categoryName, reason: 'Missing required field or invalid type/price' });
      continue;
    }

    const catKey = `${categoryName.toLowerCase()}::${name.toLowerCase()}`;
    if (seenSourceIds.has(sourceId) || seenCategoryNames.has(catKey)) {
      duplicates.push({ sourceId, name, categoryName });
      continue;
    }

    seenSourceIds.add(sourceId);
    seenCategoryNames.add(catKey);

    if (!categorySeen.has(categoryName)) {
      categorySeen.add(categoryName);
      categories.push({ name: categoryName, display_order: categories.length + 1 });
    }

    normalizedItems.push({
      source_id: sourceId,
      categoryName,
      name,
      item_type: itemType,
      dine_price_paise: dinePricePaise,
      delivery_price_paise: deliveryPricePaise,
      availability: Boolean(raw.availability ?? true),
      deliverable: Boolean(raw.deliverable ?? true),
      image: typeof raw.image === 'string' ? raw.image.trim() : '',
      description: typeof raw.description === 'string' ? raw.description.trim() : '',
      is_active: true,
    });
  }

  return { categories, items: normalizedItems, duplicates, invalid, sourceTotal: items.length };
}

async function fetchSheetsJson(baseUrl, action) {
  const res = await fetch(`${baseUrl}?action=${action}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Google Sheets ${action} failed: HTTP ${res.status}`);
  }
  return res.json();
}

export async function runImport({ apply = false } = {}) {
  const sheetUrl = process.env.VITE_SHEET_API_URL;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!sheetUrl || sheetUrl === 'YOUR_GOOGLE_APPS_SCRIPT_URL_HERE') {
    throw new Error('VITE_SHEET_API_URL is missing or not configured');
  }
  if (!supabaseUrl || !serviceKey) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing');
  }

  const [rawMenu, rawCombos, rawReviews] = await Promise.all([
    fetchSheetsJson(sheetUrl, 'getmenu'),
    fetchSheetsJson(sheetUrl, 'getcombos'),
    fetchSheetsJson(sheetUrl, 'getreviews'),
  ]);

  const parsed = normalizeSheetMenu(rawMenu);
  const sourceCombos = Array.isArray(rawCombos?.combos) ? rawCombos.combos : [];
  const sourceReviews = Array.isArray(rawReviews?.reviews) ? rawReviews.reviews : [];

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existingCategories, error: catErr } = await supabase
    .from('menu_categories')
    .select('id, name, display_order');
  if (catErr) throw catErr;

  const { data: existingItems, error: itemErr } = await supabase
    .from('menu_items')
    .select('id, source_id, name');
  if (itemErr) throw itemErr;

  const { data: existingReviews, error: revErr } = await supabase
    .from('reviews')
    .select('id, source_id');
  if (revErr) throw revErr;

  const categoryByName = new Map(
    (existingCategories || []).map((c) => [c.name.trim().toLowerCase(), c])
  );
  const existingSourceIds = new Set(
    (existingItems || []).map((i) => String(i.source_id))
  );
  const existingReviewSourceIds = new Set(
    (existingReviews || []).map((r) => String(r.source_id || ''))
  );

  const normalizedReviews = sourceReviews
    .filter((r) => r && typeof r.name === 'string' && r.name.trim() && Number.isFinite(Number(r.rating)))
    .map((r) => {
      const ts = r.timestamp ? new Date(r.timestamp).toISOString() : new Date().toISOString();
      const cleanName = r.name.trim().slice(0, 100);
      const sourceId = `gas-review-${ts}-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      return {
        source_id: sourceId,
        name: cleanName,
        rating: Math.max(1, Math.min(5, Math.round(Number(r.rating)))),
        comment: typeof r.comment === 'string' ? r.comment.trim().slice(0, 500) : '',
        status: 'published',
        created_at: ts,
      };
    });

  const reviewsToInsert = normalizedReviews.filter(
    (r) => !existingReviewSourceIds.has(r.source_id)
  );

  const categoriesToInsert = parsed.categories.filter(
    (c) => !categoryByName.has(c.name.toLowerCase())
  );
  const itemsToInsert = parsed.items.filter(
    (i) => !existingSourceIds.has(i.source_id)
  );
  const itemsSkippedExisting = parsed.items.filter(
    (i) => existingSourceIds.has(i.source_id)
  );

  let insertedCategories = 0;
  let insertedItems = 0;
  let insertedReviews = 0;

  if (apply) {
    if (categoriesToInsert.length > 0) {
      const { data: createdCats, error: insCatErr } = await supabase
        .from('menu_categories')
        .insert(categoriesToInsert)
        .select('id, name, display_order');
      if (insCatErr) throw insCatErr;
      insertedCategories = createdCats?.length || 0;
      for (const c of createdCats || []) {
        categoryByName.set(c.name.trim().toLowerCase(), c);
      }
    }

    if (itemsToInsert.length > 0) {
      const rows = itemsToInsert.map((item) => {
        const cat = categoryByName.get(item.categoryName.toLowerCase());
        if (!cat) throw new Error(`Missing category mapping for "${item.categoryName}"`);
        return {
          source_id: item.source_id,
          category_id: cat.id,
          name: item.name,
          item_type: item.item_type,
          dine_price_paise: item.dine_price_paise,
          delivery_price_paise: item.delivery_price_paise,
          availability: item.availability,
          deliverable: item.deliverable,
          image: item.image,
          description: item.description,
          is_active: item.is_active,
        };
      });

      const { data: createdItems, error: insItemErr } = await supabase
        .from('menu_items')
        .insert(rows)
        .select('id');
      if (insItemErr) throw insItemErr;
      insertedItems = createdItems?.length || 0;
    }

    if (reviewsToInsert.length > 0) {
      const { data: createdReviews, error: insRevErr } = await supabase
        .from('reviews')
        .insert(reviewsToInsert)
        .select('id');
      if (insRevErr) throw insRevErr;
      insertedReviews = createdReviews?.length || 0;
    }
  }

  return {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    sourceMenuCount: parsed.sourceTotal,
    sourceCombosCount: sourceCombos.length,
    sourceReviewsCount: sourceReviews.length,
    sourceCategoriesCount: parsed.categories.length,
    existingCategoriesCount: existingCategories?.length || 0,
    existingItemsCount: existingItems?.length || 0,
    existingReviewsCount: existingReviews?.length || 0,
    categoriesToInsert: categoriesToInsert.length,
    itemsToInsert: itemsToInsert.length,
    reviewsToInsert: reviewsToInsert.length,
    itemsSkippedExisting: itemsSkippedExisting.length,
    sourceDuplicates: parsed.duplicates,
    sourceInvalid: parsed.invalid,
    insertedCategories,
    insertedItems,
    insertedReviews,
  };
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  const apply = process.argv.includes('--apply');
  runImport({ apply })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      console.error('Catalog import failed:', err.message);
      process.exit(1);
    });
}

