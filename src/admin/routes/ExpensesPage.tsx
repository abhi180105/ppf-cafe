import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mapUiExpenseCategoryToDb } from '@/admin/services/normalizers';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { Expense, ExpenseCategory } from '@/admin/types/admin';
import { formatCurrency, formatDateOnly } from '@/admin/utils/format';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
} from '@/admin/components/ui';
import { Plus, Search, Receipt, IndianRupee, Layers, Trash2, Calendar } from 'lucide-react';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Ingredients',
  'Dairy & Beverages',
  'Packaging',
  'Utilities',
  'Staff & Misc',
  'Maintenance',
];

export const ExpensesPage = () => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Ingredients');
  const [amountRupees, setAmountRupees] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const list = await mockAdminService.getExpenses();
        setExpenses(list);
      } else {
        const res = await adminApi.getExpenses();
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to load expenses'));
          return;
        }
        setExpenses(res.data?.expenses ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (categoryFilter && exp.category !== categoryFilter) return false;
      if (dateFrom && exp.expenseDate < dateFrom) return false;
      if (dateTo && exp.expenseDate > dateTo) return false;
      if (q && !exp.title.toLowerCase().includes(q) && !exp.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [expenses, search, categoryFilter, dateFrom, dateTo]);

  const totalPaise = useMemo(() => filtered.reduce((s, e) => s + e.amountPaise, 0), [filtered]);
  const topCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of filtered) {
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amountPaise);
    }
    let best = '—';
    let bestVal = 0;
    totals.forEach((v, k) => {
      if (v > bestVal) {
        bestVal = v;
        best = k;
      }
    });
    return best;
  }, [filtered]);

  const openModal = () => {
    setTitle('');
    setCategory('Ingredients');
    setAmountRupees('');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setDescription('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Expense title is required.');
      return;
    }
    const amt = Number(amountRupees);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!expenseDate) {
      setFormError('Select an expense date.');
      return;
    }

    setSaving(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.createExpense({
          title: title.trim(),
          category,
          amountPaise: Math.round(amt * 100),
          description: description.trim(),
          expenseDate,
        });
      } else {
        const res = await adminApi.createExpense({
          title: title.trim(),
          category: mapUiExpenseCategoryToDb(category),
          amount_paise: Math.round(amt * 100),
          description: description.trim(),
          expense_date: expenseDate,
        });
        if (!res.success) {
          setFormError(extractApiErrorMessage(res, 'Failed to save expense'));
          return;
        }
      }
      setModalOpen(false);
      setNotice('Expense recorded.');
      await loadExpenses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!window.confirm(`Delete expense "${exp.title}"?`)) return;
    try {
      if (ADMIN_UI_MOCK_MODE) {
        await mockAdminService.deleteExpense(exp.id);
      } else {
        const res = await adminApi.deleteExpense(exp.id);
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to delete expense'));
          return;
        }
      }
      setNotice(`Deleted "${exp.title}".`);
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense');
    }
  };

  return (
    <div className="ui-page">
      <PageHeader
        title="Expenses"
        subtitle="Track daily kitchen supplies, packaging, utilities, and operating costs"
        actions={
          <button type="button" className="ui-btn ui-btn-primary" onClick={openModal}>
            <Plus size={16} /> Add Expense
          </button>
        }
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <section className="ui-stat-grid" aria-label="Expense summary">
        <StatCard label="Filtered Spend" value={formatCurrency(totalPaise)} meta={`${filtered.length} entries`} icon={IndianRupee} tone="primary" />
        <StatCard label="Top Category" value={topCategory} meta="Highest spend in view" icon={Layers} tone="warning" />
        <StatCard label="Total Entries" value={expenses.length} meta="All recorded expenses" icon={Receipt} tone="info" />
        <StatCard
          label="Latest Entry"
          value={expenses[0] ? formatDateOnly(expenses[0].expenseDate) : '—'}
          meta={expenses[0]?.title || 'No entries'}
          icon={Calendar}
          tone="neutral"
        />
      </section>

      <div className="ui-toolbar">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            className="ui-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expenses by title or description..."
            aria-label="Search expenses"
          />
        </div>
        <div className="ui-filter-row">
          <select
            className="ui-select ui-select-auto"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter expenses by category"
          >
            <option value="">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input type="date" className="ui-input ui-select-auto" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
          <input type="date" className="ui-input ui-select-auto" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadExpenses} />}
      {loading && !error && <LoadingState label="Loading expenses..." />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="No expenses found"
          message="No expense entries match your current filters."
          action={<button type="button" className="ui-btn ui-btn-primary" onClick={openModal}>Add Expense</button>}
        />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Title &amp; Description</th>
                <th>Category</th>
                <th>Recorded By</th>
                <th>Amount</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((exp) => (
                <tr key={exp.id}>
                  <td className="tabular-nums">{formatDateOnly(exp.expenseDate)}</td>
                  <td>
                    <strong>{exp.title}</strong>
                    {exp.description && (
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{exp.description}</div>
                    )}
                  </td>
                  <td><StatusBadge tone="neutral">{exp.category}</StatusBadge></td>
                  <td>{exp.recordedBy}</td>
                  <td className="tabular-nums"><strong>{formatCurrency(exp.amountPaise)}</strong></td>
                  <td>
                    <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDelete(exp)} aria-label={`Delete ${exp.title}`}>
                      <Trash2 size={13} />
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
        title="Record Expense"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="expense-form" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Add Expense'}
            </button>
          </>
        }
      >
        <form id="expense-form" className="ui-form-grid" onSubmit={handleSave} noValidate>
          {formError && (
            <div className="ui-field full">
              <div className="ui-notice-banner error">{formError}</div>
            </div>
          )}
          <div className="ui-field full">
            <label className="ui-label" htmlFor="exp-title">Expense Title</label>
            <input id="exp-title" className="ui-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fresh Vegetables & Herbs" />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="exp-cat">Category</label>
            <select id="exp-cat" className="ui-select" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="exp-amount">Amount (₹)</label>
            <input id="exp-amount" type="number" step="0.01" min="1" className="ui-input" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="exp-date">Expense Date</label>
            <input id="exp-date" type="date" className="ui-input" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="exp-desc">Description</label>
            <textarea id="exp-desc" className="ui-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Vendor, invoice #, or item breakdown..." />
          </div>
        </form>
      </Modal>
    </div>
  );
};
