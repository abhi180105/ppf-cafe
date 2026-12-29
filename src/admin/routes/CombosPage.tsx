import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage, isConflictApiResponse } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { Combo, ComboItemRef, MenuItem } from '@/admin/types/admin';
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
import { Plus, Pencil, Search, Layers, Trash2 } from 'lucide-react';

export const CombosPage = () => {
  const [combos, setCombos] = useState<Combo[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [comboPriceRupees, setComboPriceRupees] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);
  const [selectedItems, setSelectedItems] = useState<ComboItemRef[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const [comboList, menu] = await Promise.all([
          mockAdminService.getCombos(),
          mockAdminService.getMenuData(),
        ]);
        setCombos(comboList);
        setMenuItems(menu.items);
      } else {
        const [comboRes, menuRes] = await Promise.all([
          adminApi.getCombos(),
          adminApi.getMenuItems({ active_only: true }),
        ]);
        if (!comboRes.success) {
          setError(extractApiErrorMessage(comboRes, 'Failed to load combos'));
          return;
        }
        if (!menuRes.success) {
          setError(extractApiErrorMessage(menuRes, 'Failed to load menu items'));
          return;
        }
        setCombos(comboRes.data?.combos ?? []);
        setMenuItems(menuRes.data?.items ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load combos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredCombos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return combos;
    return combos.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.items.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [combos, search]);

  const regularPricePaise = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.unitPricePaise * i.quantity, 0),
    [selectedItems]
  );

  const openCreateModal = () => {
    setEditingId(undefined);
    setName('');
    setDescription('');
    setComboPriceRupees('');
    setIsAvailable(true);
    setSelectedItems([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (combo: Combo) => {
    setEditingId(combo.id);
    setName(combo.name);
    setDescription(combo.description);
    setComboPriceRupees((combo.comboPricePaise / 100).toFixed(2));
    setIsAvailable(combo.isAvailable);
    setSelectedItems(combo.items.map((i) => ({ ...i })));
    setFormError(null);
    setModalOpen(true);
  };

  const addItemToCombo = (menuItemId: string) => {
    const item = menuItems.find((m) => m.id === menuItemId);
    if (!item) return;
    setSelectedItems((prev) => {
      const existing = prev.find((i) => i.menuItemId === menuItemId);
      if (existing) {
        return prev.map((i) => (i.menuItemId === menuItemId ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          name: item.name,
          quantity: 1,
          unitPricePaise: item.dinePricePaise,
        },
      ];
    });
  };

  const updateComboItemQty = (menuItemId: string, qty: number) => {
    if (qty <= 0) {
      setSelectedItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
    } else {
      setSelectedItems((prev) => prev.map((i) => (i.menuItemId === menuItemId ? { ...i, quantity: qty } : i)));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Combo name is required.');
      return;
    }
    if (selectedItems.length === 0) {
      setFormError('Select at least one menu item to include in this combo.');
      return;
    }
    const comboPrice = Number(comboPriceRupees);
    if (!Number.isFinite(comboPrice) || comboPrice <= 0) {
      setFormError('Enter a valid combo price.');
      return;
    }
    const comboPricePaise = Math.round(comboPrice * 100);
    if (comboPricePaise > regularPricePaise) {
      setFormError('Combo price should not exceed the regular total price.');
      return;
    }

    setSaving(true);
    try {
      const firstImg = menuItems.find((m) => m.id === selectedItems[0].menuItemId)?.image || '/items/burger.jpg';
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.saveCombo({
          id: editingId,
          name: name.trim(),
          description: description.trim(),
          image: firstImg,
          items: selectedItems,
          regularPricePaise,
          comboPricePaise,
          isAvailable,
        });
      } else {
        const payload = {
          name: name.trim(),
          description: description.trim(),
          image: firstImg,
          regular_price_paise: regularPricePaise,
          combo_price_paise: comboPricePaise,
          is_active: isAvailable,
          items: selectedItems.map((i) => ({
            menu_item_id: i.menuItemId,
            quantity: i.quantity,
          })),
        };
        const res = editingId
          ? await adminApi.updateCombo(editingId, payload)
          : await adminApi.createCombo(payload);
        if (!res.success) {
          setFormError(
            isConflictApiResponse(res)
              ? 'A combo with this identifier already exists.'
              : extractApiErrorMessage(res, 'Failed to save combo')
          );
          return;
        }
      }
      setModalOpen(false);
      setNotice(editingId ? 'Combo updated.' : 'Combo created.');
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save combo');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (combo: Combo) => {
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.toggleComboAvailability(combo.id);
        setCombos((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setNotice(`"${updated.name}" is now ${updated.isAvailable ? 'available' : 'paused'}.`);
      } else {
        const res = await adminApi.updateCombo(combo.id, { is_active: !combo.isAvailable });
        if (!res.success || !res.data?.combo) {
          setError(extractApiErrorMessage(res, 'Failed to toggle combo'));
          return;
        }
        const updated = res.data.combo;
        setCombos((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setNotice(`"${updated.name}" is now ${updated.isAvailable ? 'available' : 'paused'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle combo');
    }
  };

  return (
    <div className="ui-page">
      <PageHeader
        title="Combos"
        subtitle="Bundle menu items with value pricing and discount savings"
        actions={
          <button type="button" className="ui-btn ui-btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Create Combo
          </button>
        }
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <div className="ui-toolbar">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            className="ui-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search combos by name or included item..."
            aria-label="Search combos"
          />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadData} />}
      {loading && !error && <LoadingState label="Loading combos..." />}

      {!loading && !error && filteredCombos.length === 0 && (
        <EmptyState
          icon={Layers}
          title="No combos found"
          message="Create a meal combo to boost average order value."
          action={<button type="button" className="ui-btn ui-btn-primary" onClick={openCreateModal}>Create Combo</button>}
        />
      )}

      {!loading && !error && filteredCombos.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--spacing-md)' }}>
          {filteredCombos.map((combo) => {
            const savingsPaise = Math.max(0, combo.regularPricePaise - combo.comboPricePaise);
            const savingsPct = combo.regularPricePaise > 0 ? Math.round((savingsPaise / combo.regularPricePaise) * 100) : 0;
            return (
              <article key={combo.id} className="ui-card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', gap: 14, padding: 'var(--spacing-lg)', borderBottom: '1px solid var(--border-color)' }}>
                  <img
                    src={combo.image}
                    alt={combo.name}
                    style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--border-color)', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <h3 style={{ margin: 0, fontSize: 'var(--font-size-base)' }}>{combo.name}</h3>
                      {savingsPct > 0 && <StatusBadge tone="success">Save {savingsPct}%</StatusBadge>}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                      {combo.description}
                    </p>
                  </div>
                </div>

                <div style={{ padding: 'var(--spacing-md) var(--spacing-lg)', flex: 1 }}>
                  <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
                    Included Items
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {combo.items.map((item) => (
                      <li key={item.menuItemId}>
                        {item.quantity} × {item.name}
                      </li>
                    ))}
                  </ul>
                  <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 10 }} className="tabular-nums">
                    <strong style={{ fontSize: 'var(--font-size-xl)', color: 'var(--primary-color)' }}>
                      {formatCurrency(combo.comboPricePaise)}
                    </strong>
                    <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', textDecoration: 'line-through' }}>
                      {formatCurrency(combo.regularPricePaise)}
                    </span>
                    <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--success-color)', fontWeight: 600 }}>
                      (Save {formatCurrency(savingsPaise)})
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px var(--spacing-lg)', borderTop: '1px solid var(--border-color)', background: 'var(--bg-primary)' }}>
                  <ToggleSwitch
                    checked={combo.isAvailable}
                    onChange={() => handleToggle(combo)}
                    label={combo.isAvailable ? 'Available' : 'Paused'}
                  />
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openEditModal(combo)}>
                    <Pencil size={13} /> Edit
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Combo' : 'Create Combo'}
        size="md"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="combo-form" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Combo'}
            </button>
          </>
        }
      >
        <form id="combo-form" className="ui-form-grid" onSubmit={handleSave} noValidate>
          {formError && (
            <div className="ui-field full">
              <div className="ui-notice-banner error">{formError}</div>
            </div>
          )}
          <div className="ui-field full">
            <label className="ui-label" htmlFor="combo-name">Combo Name</label>
            <input id="combo-name" className="ui-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Campus Study Combo" />
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="combo-desc">Description</label>
            <textarea id="combo-desc" className="ui-textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="combo-add-item">Add Menu Item to Bundle</label>
            <select
              id="combo-add-item"
              className="ui-select"
              value=""
              onChange={(e) => { if (e.target.value) addItemToCombo(e.target.value); }}
            >
              <option value="">Select item to add...</option>
              {menuItems.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({formatCurrency(m.dinePricePaise)})</option>
              ))}
            </select>
          </div>

          {selectedItems.length > 0 && (
            <div className="ui-field full">
              <div style={{ border: '1px solid var(--border-color)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {selectedItems.map((item) => (
                  <div key={item.menuItemId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 'var(--font-size-sm)' }}>
                    <span>{item.name}</span>
                    <div className="ui-actions-row">
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => updateComboItemQty(item.menuItemId, item.quantity - 1)}>-</button>
                      <span className="tabular-nums">{item.quantity}</span>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => updateComboItemQty(item.menuItemId, item.quantity + 1)}>+</button>
                      <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => updateComboItemQty(item.menuItemId, 0)} aria-label={`Remove ${item.name}`}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                  <span>Regular Combined Price</span>
                  <strong className="tabular-nums">{formatCurrency(regularPricePaise)}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="ui-field">
            <label className="ui-label" htmlFor="combo-price">Combo Price (₹)</label>
            <input
              id="combo-price"
              type="number"
              min="1"
              className="ui-input"
              value={comboPriceRupees}
              onChange={(e) => setComboPriceRupees(e.target.value)}
            />
          </div>
          <div className="ui-field" style={{ justifyContent: 'flex-end' }}>
            <label className="ui-checkbox-row">
              <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
              Combo active &amp; available
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
};
