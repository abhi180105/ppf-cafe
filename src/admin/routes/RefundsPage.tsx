import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { Refund, RefundStatus } from '@/admin/types/admin';
import { formatCurrency, formatDateTime } from '@/admin/utils/format';
import {
  Drawer,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
  type BadgeTone,
} from '@/admin/components/ui';
import { Search, RotateCcw, Eye, ArrowUpRight } from 'lucide-react';

const STATUS_TONE: Record<RefundStatus, BadgeTone> = {
  pending: 'warning',
  approved: 'info',
  processed: 'success',
  rejected: 'danger',
};

export const RefundsPage = () => {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<Refund | null>(null);

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const list = await mockAdminService.getRefunds();
        setRefunds(list);
      } else {
        const res = await adminApi.getRefunds();
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to load refunds'));
          return;
        }
        setRefunds(res.data?.refunds ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load refunds');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRefunds();
  }, [loadRefunds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return refunds.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (
        q &&
        !r.refundNumber.toLowerCase().includes(q) &&
        !r.orderNumber.toLowerCase().includes(q) &&
        !r.customerName.toLowerCase().includes(q) &&
        !r.reason.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [refunds, search, statusFilter]);

  return (
    <div className="ui-page">
      <PageHeader
        title="Refunds"
        subtitle="Inspect order refund requests, payment references, and settlement status"
      />

      <div className="ui-toolbar">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            className="ui-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by refund #, order #, customer, or reason..."
            aria-label="Search refunds"
          />
        </div>
        <div className="ui-filter-row">
          <select
            className="ui-select ui-select-auto"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter refunds by status"
          >
            <option value="">All Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="processed">Processed</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadRefunds} />}
      {loading && !error && <LoadingState label="Loading refund records..." />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={RotateCcw}
          title="No refund records found"
          message="No refunds match your active filters."
        />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Refund #</th>
                <th>Order Reference</th>
                <th>Customer</th>
                <th>Amount</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Requested</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((refund) => (
                <tr key={refund.id} className="ui-row-clickable" onClick={() => setSelected(refund)}>
                  <td><strong>{refund.refundNumber}</strong></td>
                  <td>
                    <Link
                      to={`/admin/orders/${refund.orderId}`}
                      className="order-link"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {refund.orderNumber}
                    </Link>
                  </td>
                  <td>{refund.customerName}</td>
                  <td className="tabular-nums"><strong>{formatCurrency(refund.amountPaise)}</strong></td>
                  <td style={{ maxWidth: 260 }}>{refund.reason}</td>
                  <td><StatusBadge tone={STATUS_TONE[refund.status]}>{refund.status}</StatusBadge></td>
                  <td className="tabular-nums">{formatDateTime(refund.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setSelected(refund)}>
                      <Eye size={13} /> View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Refund ${selected.refundNumber}` : 'Refund Details'}
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusBadge tone={STATUS_TONE[selected.status]}>{selected.status.toUpperCase()}</StatusBadge>
              <Link to={`/admin/orders/${selected.orderId}`} className="ui-btn ui-btn-secondary ui-btn-sm">
                Open Order <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className="ui-card">
              <div className="ui-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 'var(--font-size-sm)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Order #</span><strong>{selected.orderNumber}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Bill #</span><strong>{selected.billNumber}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Customer</span><strong>{selected.customerName} ({selected.customerPhone})</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Refund Amount</span><strong className="tabular-nums">{formatCurrency(selected.amountPaise)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Method</span><span>{selected.method.toUpperCase()}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Requested By</span><span>{selected.requestedBy}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Requested At</span><span>{formatDateTime(selected.createdAt)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Processed At</span><span>{formatDateTime(selected.processedAt)}</span></div>
              </div>
            </div>

            <div className="ui-card">
              <div className="ui-card-body">
                <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                  Reason &amp; Staff Notes
                </div>
                <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 'var(--font-size-sm)' }}>{selected.reason}</p>
                <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)' }}>{selected.notes}</p>
              </div>
            </div>

            <div className="ui-notice-banner">
              <span>Read-only preview: live refund execution requires payment gateway &amp; backend settlement APIs.</span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
