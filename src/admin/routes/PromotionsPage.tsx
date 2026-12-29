import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage, isConflictApiResponse } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { PromoDiscountType, Promotion } from '@/admin/types/admin';
import { formatCurrency, formatDateOnly } from '@/admin/utils/format';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  ToggleSwitch,
} from '@/admin/components/ui';
import { Plus, Pencil, Search, Tag } from 'lucide-react';

interface PromoFormState {
  id?: string;
  code: string;
  title: string;
  description: string;
  discountType: PromoDiscountType;
  discountValueInput: string;
  minOrderRupees: string;
  validFrom: string;
  validTo: string;
  maxUses: string;
  isActive: boolean;
}

export const PromotionsPage = () => {
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PromoFormState>({
    code: '',
    title: '',
    description: '',
    discountType: 'percent',
    discountValueInput: '10',
    minOrderRupees: '150',
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    maxUses: '100',
    isActive: true,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadPromos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const list = await mockAdminService.getPromotions();
        setPromos(list);
      } else {
        const res = await adminApi.getPromotions();
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to load promotions'));
          return;
        }
        setPromos(res.data?.promotions ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load promotions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPromos();
  }, [loadPromos]);

  const filtered = useMemo(() => {
    return promos.filter((p) => {
      const q = search.trim().toLowerCase();
      if (q && !p.code.toLowerCase().includes(q) && !p.title.toLowerCase().includes(q)) return false;
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'inactive' && p.isActive) return false;
      return true;
    });
  }, [promos, search, statusFilter]);

  const openCreateModal = () => {
    setForm({
      code: '',
      title: '',
      description: '',
      discountType: 'percent',
      discountValueInput: '15',
      minOrderRupees: '199',
      validFrom: new Date().toISOString().slice(0, 10),
      validTo: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
      maxUses: '200',
      isActive: true,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (promo: Promotion) => {
    setForm({
      id: promo.id,
      code: promo.code,
      title: promo.title,
      description: promo.description,
      discountType: promo.discountType,
      discountValueInput: promo.discountType === 'fixed' ? String(promo.discountValue / 100) : String(promo.discountValue),
      minOrderRupees: String(promo.minOrderPaise / 100),
      validFrom: promo.validFrom,
      validTo: promo.validTo,
      maxUses: promo.maxUses !== null ? String(promo.maxUses) : '',
      isActive: promo.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.code.trim() || !/^[A-Za-z0-9_-]{3,20}$/.test(form.code.trim())) {
      setFormError('Promo code must be 3–20 alphanumeric characters.');
      return;
    }
    if (!form.title.trim()) {
      setFormError('Promotion title is required.');
      return;
    }
    const val = Number(form.discountValueInput);
    if (form.discountType === 'percent' && (!Number.isFinite(val) || val <= 0 || val > 90)) {
      setFormError('Percentage discount must be between 1 and 90.');
      return;
    }
    if (form.discountType === 'fixed' && (!Number.isFinite(val) || val <= 0)) {
      setFormError('Enter a valid fixed discount amount in rupees.');
      return;
    }
    if (form.validTo < form.validFrom) {
      setFormError('End date must be on or after start date.');
      return;
    }

    setSaving(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.savePromotion({
          id: form.id,
          code: form.code.trim().toUpperCase(),
          title: form.title.trim(),
          description: form.description.trim(),
          discountType: form.discountType,
          discountValue: form.discountType === 'fixed' ? Math.round(val * 100) : form.discountType === 'percent' ? Math.round(val) : 0,
          minOrderPaise: Math.max(0, Math.round((Number(form.minOrderRupees) || 0) * 100)),
          validFrom: form.validFrom,
          validTo: form.validTo,
          maxUses: form.maxUses ? Math.max(1, Math.round(Number(form.maxUses))) : null,
          isActive: form.isActive,
        });
      } else {
        const payload = {
          code: form.code.trim().toUpperCase(),
          title: form.title.trim(),
          description: form.description.trim(),
          discount_type: form.discountType,
          discount_value:
            form.discountType === 'fixed'
              ? Math.round(val * 100)
              : form.discountType === 'percent'
                ? Math.round(val * 100)
                : 0,
          min_order_paise: Math.max(0, Math.round((Number(form.minOrderRupees) || 0) * 100)),
          valid_from: `${form.validFrom}T00:00:00.000Z`,
          valid_to: `${form.validTo}T23:59:59.999Z`,
          max_uses: form.maxUses ? Math.max(1, Math.round(Number(form.maxUses))) : null,
          is_active: form.isActive,
        };
        const res = form.id
          ? await adminApi.updatePromotion(form.id, payload)
          : await adminApi.createPromotion(payload);
        if (!res.success) {
          setFormError(
            isConflictApiResponse(res)
              ? 'A promotion with this code already exists.'
              : extractApiErrorMessage(res, 'Failed to save promotion')
          );
          return;
        }
      }
      setModalOpen(false);
      setNotice(form.id ? 'Promotion updated.' : 'Promotion created.');
      await loadPromos();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save promotion');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (promo: Promotion) => {
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.togglePromotionStatus(promo.id);
        setPromos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setNotice(`Promo ${updated.code} ${updated.isActive ? 'activated' : 'paused'}.`);
      } else {
        const res = await adminApi.updatePromotion(promo.id, { is_active: !promo.isActive });
        if (!res.success || !res.data?.promotion) {
          setError(extractApiErrorMessage(res, 'Failed to toggle promotion'));
          return;
        }
        const updated = res.data.promotion;
        setPromos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setNotice(`Promo ${updated.code} ${updated.isActive ? 'activated' : 'paused'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle promotion');
    }
  };

  const formatDiscount = (p: Promotion) => {
    if (p.discountType === 'percent') return `${p.discountValue}% OFF`;
    if (p.discountType === 'fixed') return `${formatCurrency(p.discountValue)} OFF`;
    return 'Free Delivery';
  };

  return (
    <div className="ui-page">
      <PageHeader
        title="Promotions"
        subtitle="Manage coupon codes, discount rules, and campaign schedules"
        actions={
          <button type="button" className="ui-btn ui-btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Create Promotion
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
            placeholder="Search by promo code or title..."
            aria-label="Search promotions"
          />
        </div>
        <div className="ui-filter-row">
          <select
            className="ui-select ui-select-auto"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            aria-label="Filter promotions by status"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadPromos} />}
      {loading && !error && <LoadingState label="Loading promotions..." />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={Tag}
          title="No promotions match"
          message="Create a new coupon campaign or adjust filters."
          action={<button type="button" className="ui-btn ui-btn-primary" onClick={openCreateModal}>Create Promotion</button>}
        />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Campaign</th>
                <th>Discount</th>
                <th>Min Order</th>
                <th>Validity</th>
                <th>Usage</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((promo) => (
                <tr key={promo.id}>
                  <td><StatusBadge tone="primary">{promo.code}</StatusBadge></td>
                  <td>
                    <strong>{promo.title}</strong>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{promo.description}</div>
                  </td>
                  <td><StatusBadge tone="info">{formatDiscount(promo)}</StatusBadge></td>
                  <td className="tabular-nums">{formatCurrency(promo.minOrderPaise)}</td>
                  <td className="tabular-nums" style={{ fontSize: 'var(--font-size-xs)' }}>
                    {formatDateOnly(promo.validFrom)} → {formatDateOnly(promo.validTo)}
                  </td>
                  <td className="tabular-nums">
                    {promo.usedCount}{promo.maxUses ? ` / ${promo.maxUses}` : ' uses'}
                  </td>
                  <td>
                    <ToggleSwitch
                      checked={promo.isActive}
                      onChange={() => handleToggle(promo)}
                      label={promo.isActive ? 'Active' : 'Paused'}
                    />
                  </td>
                  <td>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openEditModal(promo)}>
                      <Pencil size={13} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Promotion' : 'Create Promotion'}
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="promo-form" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Promotion'}
            </button>
          </>
        }
      >
        <form id="promo-form" className="ui-form-grid" onSubmit={handleSave} noValidate>
          {formError && (
            <div className="ui-field full">
              <div className="ui-notice-banner error">{formError}</div>
            </div>
          )}
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-code">Promo Code</label>
            <input
              id="promo-code"
              className="ui-input"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              placeholder="e.g. PPF20"
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-title">Campaign Title</label>
            <input
              id="promo-title"
              className="ui-input"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Weekend Chai Special"
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-type">Discount Type</label>
            <select
              id="promo-type"
              className="ui-select"
              value={form.discountType}
              onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value as PromoDiscountType }))}
            >
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed Amount (₹)</option>
              <option value="free_delivery">Free Delivery</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-val">
              {form.discountType === 'percent' ? 'Discount (%)' : form.discountType === 'fixed' ? 'Discount (₹)' : 'Value (N/A)'}
            </label>
            <input
              id="promo-val"
              type="number"
              min="0"
              disabled={form.discountType === 'free_delivery'}
              className="ui-input"
              value={form.discountType === 'free_delivery' ? '0' : form.discountValueInput}
              onChange={(e) => setForm((f) => ({ ...f, discountValueInput: e.target.value }))}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-min">Minimum Order (₹)</label>
            <input
              id="promo-min"
              type="number"
              min="0"
              className="ui-input"
              value={form.minOrderRupees}
              onChange={(e) => setForm((f) => ({ ...f, minOrderRupees: e.target.value }))}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-uses">Max Uses (optional)</label>
            <input
              id="promo-uses"
              type="number"
              min="1"
              className="ui-input"
              value={form.maxUses}
              onChange={(e) => setForm((f) => ({ ...f, maxUses: e.target.value }))}
              placeholder="Unlimited"
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-from">Valid From</label>
            <input
              id="promo-from"
              type="date"
              className="ui-input"
              value={form.validFrom}
              onChange={(e) => setForm((f) => ({ ...f, validFrom: e.target.value }))}
            />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="promo-to">Valid To</label>
            <input
              id="promo-to"
              type="date"
              className="ui-input"
              value={form.validTo}
              onChange={(e) => setForm((f) => ({ ...f, validTo: e.target.value }))}
            />
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="promo-desc">Description</label>
            <textarea
              id="promo-desc"
              className="ui-textarea"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="ui-field full">
            <label className="ui-checkbox-row">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
              Active immediately
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
};

