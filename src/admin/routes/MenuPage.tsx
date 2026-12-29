import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage, isConflictApiResponse } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { MenuCategory, MenuItem } from '@/admin/types/admin';
import { formatCurrency } from '@/admin/utils/format';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  ToggleSwitch,
} from '@/admin/components/ui';
import { Plus, Search, Pencil, Trash2, LayoutGrid, List, UtensilsCrossed, FolderOpen } from 'lucide-react';
import './MenuPage.css';

const IMAGE_PRESETS = [
  '/items/aloopatties.jpg',
  '/items/paneerpatties.jpg',
  '/items/burger.jpg',
  '/items/sandwich.jpg',
  '/items/fries.jpg',
  '/items/coldcoffee.jpg',
  '/items/chai.jpg',
  '/items/oreoshake.jpg',
  '/items/virginmojito.jpg',
  '/items/maggi.jpg',
  '/items/honeychillipotato.jpg',
  '/items/whitesaucepasta.jpg',
  '/items/paneerroll.jpg',
  '/items/poha.jpg',
  '/items/eggfriedrice.jpg',
];

interface ItemFormState {
  id?: string;
  name: string;
  categoryId: string;
  description: string;
  itemType: 'veg' | 'egg' | 'drinks';
  dinePriceRupees: string;
  deliveryPriceRupees: string;
  image: string;
  isAvailable: boolean;
  isDeliverable: boolean;
}

interface CategoryFormState {
  id?: string;
  name: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

export const MenuPage = () => {
  const [activeTab, setActiveTab] = useState<'items' | 'categories'>('items');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>('all');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemForm, setItemForm] = useState<ItemFormState>({
    name: '',
    categoryId: '',
    description: '',
    itemType: 'veg',
    dinePriceRupees: '',
    deliveryPriceRupees: '',
    image: IMAGE_PRESETS[0],
    isAvailable: true,
    isDeliverable: true,
  });
  const [itemFormErrors, setItemFormErrors] = useState<Record<string, string>>({});
  const [savingItem, setSavingItem] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState<CategoryFormState>({
    name: '',
    description: '',
    sortOrder: '1',
    isActive: true,
  });
  const [catFormErrors, setCatFormErrors] = useState<Record<string, string>>({});
  const [savingCat, setSavingCat] = useState(false);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const data = await mockAdminService.getMenuData();
        setCategories(data.categories);
        setItems(data.items);
      } else {
        const [catRes, itemRes] = await Promise.all([
          adminApi.getMenuCategories(),
          adminApi.getMenuItems(),
        ]);
        if (!catRes.success) {
          setError(extractApiErrorMessage(catRes, 'Failed to load categories'));
          return;
        }
        if (!itemRes.success) {
          setError(extractApiErrorMessage(itemRes, 'Failed to load menu items'));
          return;
        }
        setCategories(catRes.data?.categories ?? []);
        setItems(itemRes.data?.items ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const q = search.trim().toLowerCase();
      if (q && !item.name.toLowerCase().includes(q) && !item.categoryName.toLowerCase().includes(q)) {
        return false;
      }
      if (categoryFilter && item.categoryId !== categoryFilter) {
        return false;
      }
      if (availabilityFilter === 'available' && !item.isAvailable) return false;
      if (availabilityFilter === 'unavailable' && item.isAvailable) return false;
      return true;
    });
  }, [items, search, categoryFilter, availabilityFilter]);

  const openNewItemModal = () => {
    setItemForm({
      name: '',
      categoryId: categories[0]?.id || '',
      description: '',
      itemType: 'veg',
      dinePriceRupees: '',
      deliveryPriceRupees: '',
      image: IMAGE_PRESETS[0],
      isAvailable: true,
      isDeliverable: true,
    });
    setItemFormErrors({});
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MenuItem) => {
    setItemForm({
      id: item.id,
      name: item.name,
      categoryId: item.categoryId,
      description: item.description,
      itemType: item.itemType,
      dinePriceRupees: (item.dinePricePaise / 100).toFixed(2),
      deliveryPriceRupees: (item.deliveryPricePaise / 100).toFixed(2),
      image: item.image,
      isAvailable: item.isAvailable,
      isDeliverable: item.isDeliverable,
    });
    setItemFormErrors({});
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!itemForm.name.trim()) errors.name = 'Item name is required.';
    if (!itemForm.categoryId) errors.categoryId = 'Select a category.';
    const dine = Number(itemForm.dinePriceRupees);
    const delivery = Number(itemForm.deliveryPriceRupees);
    if (!Number.isFinite(dine) || dine <= 0) errors.dinePriceRupees = 'Enter a valid dine-in price.';
    if (!Number.isFinite(delivery) || delivery <= 0) errors.deliveryPriceRupees = 'Enter a valid delivery price.';
    if (Object.keys(errors).length > 0) {
      setItemFormErrors(errors);
      return;
    }

    setSavingItem(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.saveMenuItem({
          id: itemForm.id,
          name: itemForm.name.trim(),
          categoryId: itemForm.categoryId,
          description: itemForm.description.trim(),
          itemType: itemForm.itemType,
          dinePricePaise: Math.round(dine * 100),
          deliveryPricePaise: Math.round(delivery * 100),
          image: itemForm.image.trim() || IMAGE_PRESETS[0],
          isAvailable: itemForm.isAvailable,
          isDeliverable: itemForm.isDeliverable,
        });
      } else {
        const payload = {
          name: itemForm.name.trim(),
          category_id: itemForm.categoryId,
          description: itemForm.description.trim(),
          item_type: itemForm.itemType,
          dine_price_paise: Math.round(dine * 100),
          delivery_price_paise: Math.round(delivery * 100),
          image: itemForm.image.trim() || IMAGE_PRESETS[0],
          availability: itemForm.isAvailable,
          deliverable: itemForm.isDeliverable,
        };
        const res = itemForm.id
          ? await adminApi.updateMenuItem(itemForm.id, payload)
          : await adminApi.createMenuItem(payload);
        if (!res.success) {
          setItemFormErrors({
            name: isConflictApiResponse(res)
              ? 'An item with this identifier already exists.'
              : extractApiErrorMessage(res, 'Failed to save item'),
          });
          return;
        }
      }
      setItemModalOpen(false);
      setNotice(itemForm.id ? 'Menu item updated.' : 'Menu item added.');
      await loadMenu();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.toggleMenuItemAvailability(item.id);
        setItems((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setNotice(`"${updated.name}" marked ${updated.isAvailable ? 'available' : 'unavailable'}.`);
      } else {
        const res = await adminApi.updateMenuItem(item.id, { availability: !item.isAvailable });
        if (!res.success || !res.data?.item) {
          setError(extractApiErrorMessage(res, 'Failed to toggle availability'));
          return;
        }
        const updated = res.data.item;
        setItems((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setNotice(`"${updated.name}" marked ${updated.isAvailable ? 'available' : 'unavailable'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle availability');
    }
  };

  const handleDeleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Remove "${item.name}" from the menu?`)) return;
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.deleteMenuItem(item.id);
        setNotice(`"${item.name}" removed.`);
      } else {
        const res = await adminApi.deleteMenuItem(item.id);
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to remove item'));
          return;
        }
        setNotice(
          res.data?.deactivated
            ? `"${item.name}" deactivated (referenced by existing orders or combos).`
            : `"${item.name}" removed.`
        );
      }
      await loadMenu();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item');
    }
  };

  const openNewCategoryModal = () => {
    setCatForm({
      name: '',
      description: '',
      sortOrder: String(categories.length + 1),
      isActive: true,
    });
    setCatFormErrors({});
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: MenuCategory) => {
    setCatForm({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      sortOrder: String(cat.sortOrder),
      isActive: cat.isActive,
    });
    setCatFormErrors({});
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!catForm.name.trim()) errors.name = 'Category name is required.';
    if (Object.keys(errors).length > 0) {
      setCatFormErrors(errors);
      return;
    }

    setSavingCat(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.saveMenuCategory({
          id: catForm.id,
          name: catForm.name.trim(),
          description: catForm.description.trim(),
          sortOrder: Number(catForm.sortOrder) || 1,
          isActive: catForm.isActive,
        });
      } else {
        const payload = {
          name: catForm.name.trim(),
          description: catForm.description.trim(),
          display_order: Number(catForm.sortOrder) || 1,
          is_active: catForm.isActive,
        };
        const res = catForm.id
          ? await adminApi.updateMenuCategory(catForm.id, payload)
          : await adminApi.createMenuCategory(payload);
        if (!res.success) {
          setCatFormErrors({
            name: isConflictApiResponse(res)
              ? 'A category with this name already exists.'
              : extractApiErrorMessage(res, 'Failed to save category'),
          });
          return;
        }
      }
      setCatModalOpen(false);
      setNotice(catForm.id ? 'Category updated.' : 'Category created.');
      await loadMenu();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: MenuCategory) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.deleteMenuCategory(cat.id);
      } else {
        const res = await adminApi.deleteMenuCategory(cat.id);
        if (!res.success) {
          setNotice(null);
          setError(extractApiErrorMessage(res, 'Could not delete category'));
          return;
        }
      }
      setNotice(`Category "${cat.name}" deleted.`);
      await loadMenu();
    } catch (err) {
      setNotice(null);
      setError(err instanceof Error ? err.message : 'Could not delete category');
    }
  };

  return (
    <div className="ui-page menu-page">
      <PageHeader
        title="Menu Management"
        subtitle="Manage cafe dishes, pricing, stock availability, and categories"
        actions={
          <>
            <div className="ui-tabs" role="tablist" aria-label="Menu views">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'items'}
                className={`ui-tab ${activeTab === 'items' ? 'active' : ''}`}
                onClick={() => setActiveTab('items')}
              >
                Items ({items.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'categories'}
                className={`ui-tab ${activeTab === 'categories' ? 'active' : ''}`}
                onClick={() => setActiveTab('categories')}
              >
                Categories ({categories.length})
              </button>
            </div>
            {activeTab === 'items' ? (
              <button type="button" className="ui-btn ui-btn-primary" onClick={openNewItemModal}>
                <Plus size={16} /> Add Menu Item
              </button>
            ) : (
              <button type="button" className="ui-btn ui-btn-primary" onClick={openNewCategoryModal}>
                <Plus size={16} /> Add Category
              </button>
            )}
          </>
        }
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={loadMenu} />}

      {loading && !error && <LoadingState label="Loading menu catalog..." />}

      {!loading && !error && activeTab === 'items' && (
        <>
          <section className="ui-toolbar" aria-label="Menu filters">
            <div className="ui-search-box">
              <Search className="ui-search-icon" size={16} />
              <input
                type="search"
                className="ui-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items by name or category..."
                aria-label="Search menu items"
              />
            </div>
            <div className="ui-filter-row">
              <select
                className="ui-select ui-select-auto"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select
                className="ui-select ui-select-auto"
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value as 'all' | 'available' | 'unavailable')}
                aria-label="Filter by availability"
              >
                <option value="all">All Availability</option>
                <option value="available">Available Only</option>
                <option value="unavailable">Out of Stock</option>
              </select>
              <div className="ui-tabs" role="group" aria-label="View mode">
                <button
                  type="button"
                  className={`ui-tab ${viewMode === 'table' ? 'active' : ''}`}
                  onClick={() => setViewMode('table')}
                  aria-label="Table view"
                >
                  <List size={15} />
                </button>
                <button
                  type="button"
                  className={`ui-tab ${viewMode === 'grid' ? 'active' : ''}`}
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                >
                  <LayoutGrid size={15} />
                </button>
              </div>
            </div>
          </section>

          {filteredItems.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title="No menu items found"
              message="Try clearing your search or category filter, or add a new item."
              action={
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={() => { setSearch(''); setCategoryFilter(''); setAvailabilityFilter('all'); }}
                >
                  Reset Filters
                </button>
              }
            />
          ) : viewMode === 'table' ? (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    <th>Type</th>
                    <th>Dine-In</th>
                    <th>Delivery</th>
                    <th>Available</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="menu-item-cell">
                          <img src={item.image} alt={item.name} className="menu-thumb" />
                          <div>
                            <strong>{item.name}</strong>
                            <p className="menu-desc">{item.description}</p>
                          </div>
                        </div>
                      </td>
                      <td>{item.categoryName}</td>
                      <td>
                        <StatusBadge tone={item.itemType === 'veg' ? 'success' : 'warning'}>
                          {item.itemType === 'veg' ? 'Veg' : 'Egg'}
                        </StatusBadge>
                      </td>
                      <td className="tabular-nums"><strong>{formatCurrency(item.dinePricePaise)}</strong></td>
                      <td className="tabular-nums">{formatCurrency(item.deliveryPricePaise)}</td>
                      <td>
                        <ToggleSwitch
                          checked={item.isAvailable}
                          onChange={() => handleToggleAvailability(item)}
                          label={item.isAvailable ? 'In Stock' : 'Paused'}
                        />
                      </td>
                      <td>
                        <div className="ui-actions-row">
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openEditItemModal(item)}>
                            <Pencil size={13} /> Edit
                          </button>
                          <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeleteItem(item)} aria-label={`Delete ${item.name}`}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="menu-grid">
              {filteredItems.map((item) => (
                <article key={item.id} className="ui-card menu-grid-card">
                  <div className="menu-grid-media">
                    <img src={item.image} alt={item.name} />
                    <span className="menu-grid-badge">
                      <StatusBadge tone={item.itemType === 'veg' ? 'success' : 'warning'}>
                        {item.itemType === 'veg' ? 'Veg' : 'Egg'}
                      </StatusBadge>
                    </span>
                  </div>
                  <div className="menu-grid-body">
                    <span className="menu-grid-cat">{item.categoryName}</span>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="menu-grid-prices tabular-nums">
                      <span>Dine-in: <strong>{formatCurrency(item.dinePricePaise)}</strong></span>
                      <span>Delivery: <strong>{formatCurrency(item.deliveryPricePaise)}</strong></span>
                    </div>
                  </div>
                  <div className="menu-grid-footer">
                    <ToggleSwitch
                      checked={item.isAvailable}
                      onChange={() => handleToggleAvailability(item)}
                      label={item.isAvailable ? 'Available' : 'Paused'}
                    />
                    <div className="ui-actions-row">
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openEditItemModal(item)}>
                        <Pencil size={13} />
                      </button>
                      <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeleteItem(item)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {!loading && !error && activeTab === 'categories' && (
        categories.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title="No categories yet"
            message="Create menu categories to organize items."
            action={<button type="button" className="ui-btn ui-btn-primary" onClick={openNewCategoryModal}>Add Category</button>}
          />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Category Name</th>
                  <th>Description</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => {
                  const count = items.filter((m) => m.categoryId === cat.id).length;
                  return (
                    <tr key={cat.id}>
                      <td className="tabular-nums">#{cat.sortOrder}</td>
                      <td><strong>{cat.name}</strong></td>
                      <td>{cat.description || '—'}</td>
                      <td className="tabular-nums">{count} items</td>
                      <td>
                        <StatusBadge tone={cat.isActive ? 'success' : 'neutral'}>
                          {cat.isActive ? 'Active' : 'Hidden'}
                        </StatusBadge>
                      </td>
                      <td>
                        <div className="ui-actions-row">
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openEditCategoryModal(cat)}>
                            <Pencil size={13} /> Edit
                          </button>
                          <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeleteCategory(cat)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Item Modal */}
      <Modal
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={itemForm.id ? 'Edit Menu Item' : 'Add Menu Item'}
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setItemModalOpen(false)}>Cancel</button>
            <button type="submit" form="menu-item-form" className="ui-btn ui-btn-primary" disabled={savingItem}>
              {savingItem ? 'Saving...' : itemForm.id ? 'Save Changes' : 'Create Item'}
            </button>
          </>
        }
      >
        <form id="menu-item-form" className="ui-form-grid" onSubmit={handleSaveItem} noValidate>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-name">Item Name</label>
            <input
              id="item-name"
              className="ui-input"
              value={itemForm.name}
              onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Paneer Masala Patties"
            />
            {itemFormErrors.name && <span className="ui-field-error">{itemFormErrors.name}</span>}
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-cat">Category</label>
            <select
              id="item-cat"
              className="ui-select"
              value={itemForm.categoryId}
              onChange={(e) => setItemForm((f) => ({ ...f, categoryId: e.target.value }))}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {itemFormErrors.categoryId && <span className="ui-field-error">{itemFormErrors.categoryId}</span>}
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-dine">Dine-In Price (₹)</label>
            <input
              id="item-dine"
              type="number"
              step="1"
              min="1"
              className="ui-input"
              value={itemForm.dinePriceRupees}
              onChange={(e) => setItemForm((f) => ({ ...f, dinePriceRupees: e.target.value }))}
            />
            {itemFormErrors.dinePriceRupees && <span className="ui-field-error">{itemFormErrors.dinePriceRupees}</span>}
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-delivery">Delivery Price (₹)</label>
            <input
              id="item-delivery"
              type="number"
              step="1"
              min="1"
              className="ui-input"
              value={itemForm.deliveryPriceRupees}
              onChange={(e) => setItemForm((f) => ({ ...f, deliveryPriceRupees: e.target.value }))}
            />
            {itemFormErrors.deliveryPriceRupees && <span className="ui-field-error">{itemFormErrors.deliveryPriceRupees}</span>}
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-type">Dietary Type</label>
            <select
              id="item-type"
              className="ui-select"
              value={itemForm.itemType}
              onChange={(e) => setItemForm((f) => ({ ...f, itemType: e.target.value as 'veg' | 'egg' | 'drinks' }))}
            >
              <option value="veg">Veg</option>
              <option value="egg">Egg</option>
              <option value="drinks">Drinks</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="item-image">Image Asset</label>
            <select
              id="item-image"
              className="ui-select"
              value={itemForm.image}
              onChange={(e) => setItemForm((f) => ({ ...f, image: e.target.value }))}
            >
              {IMAGE_PRESETS.map((src) => (
                <option key={src} value={src}>{src.replace('/items/', '')}</option>
              ))}
            </select>
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="item-desc">Description</label>
            <textarea
              id="item-desc"
              className="ui-textarea"
              value={itemForm.description}
              onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Short description for menu & POS..."
            />
          </div>
          <div className="ui-field">
            <label className="ui-checkbox-row">
              <input
                type="checkbox"
                checked={itemForm.isAvailable}
                onChange={(e) => setItemForm((f) => ({ ...f, isAvailable: e.target.checked }))}
              />
              Available for ordering
            </label>
          </div>
          <div className="ui-field">
            <label className="ui-checkbox-row">
              <input
                type="checkbox"
                checked={itemForm.isDeliverable}
                onChange={(e) => setItemForm((f) => ({ ...f, isDeliverable: e.target.checked }))}
              />
              Eligible for delivery
            </label>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={catForm.id ? 'Edit Category' : 'Add Category'}
        size="sm"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setCatModalOpen(false)}>Cancel</button>
            <button type="submit" form="cat-form" className="ui-btn ui-btn-primary" disabled={savingCat}>
              {savingCat ? 'Saving...' : 'Save Category'}
            </button>
          </>
        }
      >
        <form id="cat-form" className="ui-form-grid" onSubmit={handleSaveCategory} noValidate>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="cat-name">Category Name</label>
            <input
              id="cat-name"
              className="ui-input"
              value={catForm.name}
              onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
            />
            {catFormErrors.name && <span className="ui-field-error">{catFormErrors.name}</span>}
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="cat-desc">Description</label>
            <textarea
              id="cat-desc"
              className="ui-textarea"
              value={catForm.description}
              onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="cat-sort">Display Order</label>
            <input
              id="cat-sort"
              type="number"
              min="1"
              className="ui-input"
              value={catForm.sortOrder}
              onChange={(e) => setCatForm((f) => ({ ...f, sortOrder: e.target.value }))}
            />
          </div>
          <div className="ui-field" style={{ justifyContent: 'flex-end' }}>
            <label className="ui-checkbox-row">
              <input
                type="checkbox"
                checked={catForm.isActive}
                onChange={(e) => setCatForm((f) => ({ ...f, isActive: e.target.checked }))}
              />
              Category active
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
};
