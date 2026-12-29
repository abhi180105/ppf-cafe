import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi, extractApiErrorMessage, isConflictApiResponse } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { AdminOrder, OrderStatus } from '@/admin/types/admin';
import { formatCurrency, formatDateTime, formatOrderType } from '@/admin/utils/format';
import { playNewOrderSound } from '@/admin/utils/notificationSound';
import { Drawer, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge, type BadgeTone } from '@/admin/components/ui';
import { Search, ChevronDown, ChevronUp, RefreshCw, Eye, ChevronLeft, ChevronRight, Clock, User, Phone, MapPin, ArrowUpRight, Volume2, VolumeX } from 'lucide-react';
import './OrdersPage.css';

const ORDER_POLL_INTERVAL_MS = 5000;
const SOUND_PREF_KEY = 'ppf_admin_order_sound_enabled';

const STATUS_OPTIONS = [
  { value: '', label: 'All Status' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: 'warning',
  confirmed: 'info',
  preparing: 'primary',
  ready: 'success',
  completed: 'success',
  cancelled: 'danger',
};

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const OrdersPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [dateFrom, setDateFrom] = useState(() => searchParams.get('from') || '');
  const [dateTo, setDateTo] = useState(() => searchParams.get('to') || '');
  const [sortBy, setSortBy] = useState(() => searchParams.get('sort_by') || 'created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(() => (searchParams.get('sort_order') === 'asc' ? 'asc' : 'desc'));
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1));
  const limit = 10;

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const isFetchingRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try {
      localStorage.setItem(SOUND_PREF_KEY, String(soundEnabled));
    } catch {
      // non-fatal
    }
  }, [soundEnabled]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (statusFilter) params.set('status', statusFilter);
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    params.set('sort_by', sortBy);
    params.set('sort_order', sortOrder);
    params.set('page', String(page));
    if (params.toString() !== searchParams.toString()) {
      setSearchParams(params, { replace: true });
    }
  }, [debouncedSearch, statusFilter, dateFrom, dateTo, sortBy, sortOrder, page, searchParams, setSearchParams]);

  const fetchOrders = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (silent && isFetchingRef.current) return;

    isFetchingRef.current = true;
    if (!silent) {
      setLoading(true);
      setError(null);
    }

    try {
      const queryParams = {
        limit,
        offset: (page - 1) * limit,
        sort_by: sortBy,
        sort_order: sortOrder,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        from: dateFrom || undefined,
        to: dateTo || undefined,
      };

      let fetchedOrders: AdminOrder[] = [];
      let fetchedTotal = 0;

      if (ADMIN_UI_MOCK_MODE) {
        const res = await mockAdminService.getOrders(queryParams);
        fetchedOrders = res.orders;
        fetchedTotal = res.total;
      } else {
        const res = await adminApi.getOrders(queryParams);
        if (res.success && res.data) {
          fetchedOrders = res.data.orders;
          fetchedTotal = res.data.total;
        } else {
          if (!silent) {
            setError(extractApiErrorMessage(res, 'Failed to load orders'));
          }
          return;
        }
      }

      if (silent && knownOrderIdsRef.current !== null) {
        const hasNewOrder = fetchedOrders.some((o) => !knownOrderIdsRef.current!.has(o.id));
        if (hasNewOrder && soundEnabledRef.current) {
          void playNewOrderSound();
        }
      }

      knownOrderIdsRef.current = new Set(fetchedOrders.map((o) => o.id));
      setOrders(fetchedOrders);
      setTotal(fetchedTotal);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Failed to load orders');
      }
    } finally {
      isFetchingRef.current = false;
      if (!silent) {
        setLoading(false);
      }
    }
  }, [page, limit, sortBy, sortOrder, debouncedSearch, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    knownOrderIdsRef.current = null;
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      void fetchOrders({ silent: true });
    }, ORDER_POLL_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [fetchOrders]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const handleQuickStatusUpdate = async (orderId: string, newStatus: OrderStatus) => {
    setUpdatingStatus(newStatus);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.updateOrderStatus(orderId, newStatus);
        setSelectedOrder(updated);
      } else {
        const res = await adminApi.updateOrderStatus(orderId, newStatus);
        if (!res.success) {
          const message = isConflictApiResponse(res)
            ? 'Order was modified by another request. Refreshing orders...'
            : extractApiErrorMessage(res, 'Failed to update status');
          setError(message);
          await fetchOrders();
          return;
        }
        if (res.data?.order) {
          setSelectedOrder((prev) =>
            prev
              ? { ...prev, ...res.data.order, items: prev.items, bill: prev.bill, payments: prev.payments }
              : res.data.order
          );
        }
      }
      await fetchOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setUpdatingStatus(null);
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="ui-page orders-page">
      <PageHeader
        title="Orders Management"
        subtitle="Track incoming dine-in, takeaway, and delivery orders"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) void playNewOrderSound();
              }}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Mute new order sound' : 'Enable new order sound'}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {soundEnabled ? 'Sound On' : 'Muted'}
            </button>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => void fetchOrders()} disabled={loading}>
              <RefreshCw className={loading ? 'spin' : ''} size={15} /> Refresh (5s)
            </button>
          </div>
        }
      />

      <div className="orders-status-tabs" role="tablist" aria-label="Filter orders by status">
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value || 'all'}
            type="button"
            role="tab"
            aria-selected={statusFilter === opt.value}
            className={`orders-status-tab ${statusFilter === opt.value ? 'active' : ''}`}
            onClick={() => { setStatusFilter(opt.value); setPage(1); }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <section className="ui-toolbar orders-toolbar" aria-label="Order filters">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            id="order-search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="ui-search-input"
            placeholder="Search by order #, customer name, or phone..."
            aria-label="Search orders"
          />
        </div>

        <div className="ui-filter-row">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="ui-input ui-select-auto"
            aria-label="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="ui-input ui-select-auto"
            aria-label="To date"
          />
          {(debouncedSearch || statusFilter || dateFrom || dateTo) && (
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
      </section>

      {error && <ErrorState message={error} onRetry={fetchOrders} />}

      {!error && loading && orders.length === 0 && <LoadingState label="Loading orders..." />}

      {!error && !loading && orders.length === 0 && (
        <div className="ui-card">
          <EmptyState
            compact
            title="No orders match your filters"
            message={debouncedSearch || statusFilter || dateFrom || dateTo
              ? 'Try broadening your search or clearing active date and status filters.'
              : 'Orders will appear here as soon as customers place them.'}
            action={(debouncedSearch || statusFilter || dateFrom || dateTo) ? (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={clearFilters}>
                Clear all filters
              </button>
            ) : undefined}
          />
        </div>
      )}

      {orders.length > 0 && (
        <>
          <div className="ui-table-wrap">
            <table className="ui-table" role="grid">
              <thead>
                <tr>
                  <th scope="col">
                    <button
                      type="button"
                      className={`sortable-header ${sortBy === 'created_at' ? `sorted-${sortOrder}` : ''}`}
                      onClick={() => handleSort('created_at')}
                    >
                      Order # {sortBy === 'created_at' && (sortOrder === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                    </button>
                  </th>
                  <th scope="col">Customer</th>
                  <th scope="col">Type</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <button
                      type="button"
                      className={`sortable-header ${sortBy === 'total_paise' ? `sorted-${sortOrder}` : ''}`}
                      onClick={() => handleSort('total_paise')}
                    >
                      Total {sortBy === 'total_paise' && (sortOrder === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                    </button>
                  </th>
                  <th scope="col">
                    <button
                      type="button"
                      className={`sortable-header ${sortBy === 'status' ? `sorted-${sortOrder}` : ''}`}
                      onClick={() => handleSort('status')}
                    >
                      Status {sortBy === 'status' && (sortOrder === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                    </button>
                  </th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="ui-row-clickable" onClick={() => setSelectedOrder(order)}>
                    <td>
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="order-link"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {order.orderNumber}
                      </Link>
                    </td>
                    <td>
                      <div className="customer-cell">
                        <strong>{order.customerName}</strong>
                        <span>{order.phone}</span>
                      </div>
                    </td>
                    <td>{formatOrderType(order.orderType)}</td>
                    <td className="tabular-nums">{formatDateTime(order.createdAt)}</td>
                    <td className="tabular-nums"><strong>{formatCurrency(order.totalPaise)}</strong></td>
                    <td>
                      <StatusBadge tone={STATUS_TONE[order.status]}>
                        {order.status.charAt(0).toUpperCase() + order.status.slice(1)}
                      </StatusBadge>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="ui-actions-row">
                        <button
                          type="button"
                          className="ui-btn ui-btn-secondary ui-btn-sm"
                          onClick={() => setSelectedOrder(order)}
                          aria-label={`Quick inspect ${order.orderNumber}`}
                        >
                          <Eye size={14} /> Quick View
                        </button>
                        <Link
                          to={`/admin/orders/${order.id}`}
                          className="ui-btn ui-btn-ghost ui-btn-sm"
                          aria-label={`Open full page for ${order.orderNumber}`}
                        >
                          <ArrowUpRight size={14} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination-bar">
            <span className="results-count">
              Showing {orders.length} of {total} orders
            </span>
            {totalPages > 1 && (
              <nav className="pagination" aria-label="Orders pagination">
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary ui-btn-sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={16} /> Prev
                </button>
                <span className="page-info">Page {page} of {totalPages}</span>
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary ui-btn-sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="Next page"
                >
                  Next <ChevronRight size={16} />
                </button>
              </nav>
            )}
          </div>
        </>
      )}

      <Drawer
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Order Details'}
      >
        {selectedOrder && (
          <div className="order-drawer-content">
            <div className="drawer-status-row">
              <StatusBadge tone={STATUS_TONE[selectedOrder.status]}>
                {selectedOrder.status.toUpperCase()}
              </StatusBadge>
              <Link to={`/admin/orders/${selectedOrder.id}`} className="ui-btn ui-btn-secondary ui-btn-sm">
                Full Page <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className="drawer-section">
              <h3>Customer</h3>
              <div className="drawer-meta-list">
                <div><User size={14} /> <span>{selectedOrder.customerName}</span></div>
                <div><Phone size={14} /> <span>{selectedOrder.phone}</span></div>
                <div><Clock size={14} /> <span>{formatDateTime(selectedOrder.createdAt)} • {formatOrderType(selectedOrder.orderType)} ({selectedOrder.orderMode})</span></div>
                {selectedOrder.address && <div><MapPin size={14} /> <span>{selectedOrder.address}</span></div>}
              </div>
            </div>

            <div className="drawer-section">
              <h3>Items</h3>
              <div className="drawer-items">
                {selectedOrder.items.map((item) => (
                  <div key={item.id} className="drawer-item-row">
                    <span>{item.quantity} × {item.nameSnapshot}</span>
                    <strong className="tabular-nums">{formatCurrency(item.lineTotalPaise)}</strong>
                  </div>
                ))}
              </div>
              <div className="drawer-totals">
                <div><span>Subtotal</span><span className="tabular-nums">{formatCurrency(selectedOrder.subtotalPaise)}</span></div>
                {selectedOrder.discountPaise > 0 && (
                  <div><span>Discount</span><span className="tabular-nums">-{formatCurrency(selectedOrder.discountPaise)}</span></div>
                )}
                <div className="grand"><strong>Total</strong><strong className="tabular-nums">{formatCurrency(selectedOrder.totalPaise)}</strong></div>
              </div>
            </div>

            {selectedOrder.specialInstructions && (
              <div className="drawer-section">
                <h3>Special Instructions</h3>
                <p className="drawer-note">{selectedOrder.specialInstructions}</p>
              </div>
            )}

            <div className="drawer-section">
              <h3>Update Status</h3>
              {VALID_TRANSITIONS[selectedOrder.status].length > 0 ? (
                <div className="ui-actions-row">
                  {VALID_TRANSITIONS[selectedOrder.status].map((next) => (
                    <button
                      type="button"
                      key={next}
                      className={`ui-btn ui-btn-sm ${next === 'cancelled' ? 'ui-btn-danger' : 'ui-btn-primary'}`}
                      disabled={updatingStatus === next}
                      onClick={() => handleQuickStatusUpdate(selectedOrder.id, next)}
                    >
                      {updatingStatus === next ? 'Updating...' : `Mark ${next.charAt(0).toUpperCase() + next.slice(1)}`}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="drawer-note">Order is in a terminal state.</p>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};

export default OrdersPage;
