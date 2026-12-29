import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi, extractApiErrorMessage, isConflictApiResponse } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { AdminOrder, OrderPaymentStatus, OrderStatus } from '@/admin/types/admin';
import { formatCurrency, formatDateTime, formatOrderType } from '@/admin/utils/format';
import { EmptyState, ErrorState, LoadingState, StatusBadge, type BadgeTone } from '@/admin/components/ui';
import { ArrowLeft, RefreshCw, Loader2, AlertCircle, Clock, CreditCard, MapPin, User, Phone, CheckCircle2, XCircle } from 'lucide-react';
import './OrderDetailsPage.css';

const STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: 'warning',
  confirmed: 'info',
  preparing: 'primary',
  ready: 'success',
  completed: 'success',
  cancelled: 'danger',
};

const PAYMENT_STATUS_TONE: Record<OrderPaymentStatus, BadgeTone> = {
  unpaid: 'warning',
  pending_confirmation: 'info',
  paid: 'success',
  refunded: 'danger',
};

const PAYMENT_STATUS_LABELS: Record<OrderPaymentStatus, string> = {
  unpaid: 'Unpaid',
  pending_confirmation: 'Pending Confirmation',
  paid: 'Paid',
  refunded: 'Refunded',
};

export const OrderDetailsPage = () => {
  const { id } = useParams<{ id: string }>();

  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'cash' | 'upi'>('cash');
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payReference, setPayReference] = useState('');
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);

  const fetchOrder = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const found = await mockAdminService.getOrder(id);
        setOrder(found);
        if (found) {
          setPayMethod(found.paymentMethodRequested === 'upi' ? 'upi' : 'cash');
          setPayAmountRupees((found.totalPaise / 100).toFixed(2));
        }
      } else {
        const res = await adminApi.getOrder(id);
        if (res.success && res.data?.order) {
          setOrder(res.data.order);
          setPayMethod(res.data.order.paymentMethodRequested === 'upi' ? 'upi' : 'cash');
          setPayAmountRupees((res.data.order.totalPaise / 100).toFixed(2));
        } else {
          setError(extractApiErrorMessage(res, 'Failed to load order details'));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  const handleStatusUpdate = async (newStatus: OrderStatus) => {
    if (!id) return;
    setUpdatingStatus(newStatus);
    setStatusError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.updateOrderStatus(id, newStatus);
        setOrder(updated);
      } else {
        const res = await adminApi.updateOrderStatus(id, newStatus);
        if (res.success) {
          await fetchOrder();
        } else if (isConflictApiResponse(res)) {
          setStatusError('Order was modified by another request. Please refresh and try again.');
        } else {
          setStatusError(extractApiErrorMessage(res, 'Failed to update status'));
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('409')) {
        setStatusError('Order was modified by another request. Please refresh and try again.');
      } else {
        setStatusError(err instanceof Error ? err.message : 'Failed to update status');
      }
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleConfirmStatusChange = (newStatus: OrderStatus) => {
    const currentStatus = order?.status;
    if (!currentStatus) return;
    if (window.confirm(`Change order status from ${STATUS_LABELS[currentStatus]} to ${STATUS_LABELS[newStatus]}?`)) {
      handleStatusUpdate(newStatus);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !order) return;
    setPaymentError(null);
    setPaymentNotice(null);

    const amountVal = Number(payAmountRupees);
    if (!Number.isFinite(amountVal) || amountVal <= 0) {
      setPaymentError('Enter a valid received amount.');
      return;
    }
    const amountPaise = Math.round(amountVal * 100);

    setConfirmingPayment(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        setOrder((prev) =>
          prev
            ? {
                ...prev,
                paymentStatus: 'paid',
                payments: [
                  ...prev.payments,
                  {
                    id: `pay-${Date.now()}`,
                    method: payMethod,
                    amountPaise,
                    reference: payReference.trim() || null,
                    status: 'completed',
                    processedAt: new Date().toISOString(),
                    confirmedBy: 'owner-1',
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : prev
        );
        setPaymentNotice(`Payment of ${formatCurrency(amountPaise)} (${payMethod.toUpperCase()}) confirmed.`);
        setPayReference('');
      } else {
        const res = await adminApi.confirmOrderPayment(id, {
          method: payMethod,
          amount_paise: amountPaise,
          reference: payReference.trim() || undefined,
        });
        if (!res.success) {
          setPaymentError(
            isConflictApiResponse(res)
              ? 'Payment is already confirmed or settled. Refreshing...'
              : extractApiErrorMessage(res, 'Failed to confirm payment')
          );
          if (isConflictApiResponse(res)) await fetchOrder();
          return;
        }
        setPaymentNotice(`Payment of ${formatCurrency(amountPaise)} (${payMethod.toUpperCase()}) confirmed.`);
        setPayReference('');
        await fetchOrder();
      }
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Failed to confirm payment');
    } finally {
      setConfirmingPayment(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading order details..." />;
  }

  if (error) {
    return (
      <div className="ui-page">
        <div>
          <Link to="/admin/orders" className="ui-btn ui-btn-secondary ui-btn-sm">
            <ArrowLeft size={15} /> Back to Orders
          </Link>
        </div>
        <ErrorState message={error} onRetry={fetchOrder} />
      </div>
    );
  }

  if (!order) {
    return (
      <EmptyState
        title="Order not found"
        message="The requested order could not be located."
        action={
          <Link to="/admin/orders" className="ui-btn ui-btn-secondary">
            <ArrowLeft size={15} /> Back to Orders
          </Link>
        }
      />
    );
  }

  const validNextStatuses = STATUS_TRANSITIONS[order.status] || [];
  const timelineSteps = [
    { key: 'pending', label: 'Order Placed', time: order.createdAt, done: true },
    { key: 'confirmed', label: 'Confirmed', time: order.confirmedAt, done: Boolean(order.confirmedAt) },
    { key: 'preparing', label: 'Preparing', time: order.preparingAt ?? null, done: Boolean(order.preparingAt) || ['ready', 'completed'].includes(order.status) },
    { key: 'ready', label: 'Ready', time: order.readyAt ?? null, done: Boolean(order.readyAt) || order.status === 'completed' },
    order.status === 'cancelled'
      ? { key: 'cancelled', label: 'Cancelled', time: order.cancelledAt ?? order.updatedAt, done: true, isCancelled: true }
      : { key: 'completed', label: 'Completed', time: order.completedAt, done: Boolean(order.completedAt) },
  ];

  return (
    <div className="ui-page order-details-page">
      <header className="page-header">
        <Link to="/admin/orders" className="ui-btn ui-btn-secondary ui-btn-sm" aria-label="Back to orders">
          <ArrowLeft size={16} /> Back to Orders
        </Link>
        <button
          type="button"
          className="ui-btn ui-btn-secondary ui-btn-sm"
          onClick={fetchOrder}
          disabled={loading}
          aria-label="Refresh order"
        >
          <RefreshCw className={loading ? 'spin' : ''} size={15} /> Refresh
        </button>
      </header>

      {statusError && (
        <div className="ui-notice-banner error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={16} /> {statusError}
          </span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setStatusError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="order-details-grid">
        <section className="order-main" aria-labelledby="order-info-heading">
          <header className="order-header">
            <div className="order-identity">
              <h1 id="order-info-heading">{order.orderNumber}</h1>
              <StatusBadge tone={STATUS_TONE[order.status]}>{STATUS_LABELS[order.status]}</StatusBadge>
            </div>
            <div className="order-meta">
              <div className="meta-item">
                <Clock size={15} />
                <span>Created: {formatDateTime(order.createdAt)}</span>
              </div>
              <div className="meta-item">
                <span>Type: {formatOrderType(order.orderType)}</span>
              </div>
              <div className="meta-item">
                <span>Mode: {order.orderMode}</span>
              </div>
              {order.scheduledFor && (
                <div className="meta-item">
                  <Clock size={15} />
                  <span>Scheduled: {formatDateTime(order.scheduledFor)}</span>
                </div>
              )}
            </div>
          </header>

          {/* Status Timeline */}
          <section className="status-section" aria-labelledby="timeline-heading">
            <h2 id="timeline-heading">Status Timeline</h2>
            <ol className="status-timeline">
              {timelineSteps.map((step) => (
                <li
                  key={step.key}
                  className={`timeline-step ${step.done ? 'done' : ''} ${step.isCancelled ? 'cancelled' : ''}`}
                >
                  <span className="timeline-dot" aria-hidden="true">
                    {step.isCancelled ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
                  </span>
                  <div className="timeline-body">
                    <strong>{step.label}</strong>
                    <span>{step.time ? formatDateTime(step.time) : 'Pending'}</span>
                  </div>
                </li>
              ))}
            </ol>

            <div className="status-actions">
              {validNextStatuses.length > 0 ? (
                <div className="ui-actions-row">
                  {validNextStatuses.map((status) => (
                    <button
                      type="button"
                      key={status}
                      className={`ui-btn ${status === 'cancelled' ? 'ui-btn-danger' : 'ui-btn-primary'}`}
                      onClick={() => handleConfirmStatusChange(status)}
                      disabled={updatingStatus === status}
                    >
                      {updatingStatus === status ? (
                        <>
                          <Loader2 className="spin" size={15} /> Updating...
                        </>
                      ) : (
                        `Mark as ${STATUS_LABELS[status]}`
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="terminal-status">Order is in a terminal state. No further transitions allowed.</p>
              )}
            </div>
          </section>

          {/* Order Items */}
          <section className="items-section" aria-labelledby="items-heading">
            <h2 id="items-heading">Order Items</h2>
            <div className="items-table-container">
              <table className="items-table">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Qty</th>
                    <th scope="col">Unit Price</th>
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="item-name">{item.nameSnapshot}</div>
                        {item.isCombo && <StatusBadge tone="info">Combo</StatusBadge>}
                      </td>
                      <td className="qty-cell tabular-nums">{item.quantity}</td>
                      <td className="price-cell tabular-nums">{formatCurrency(item.unitPricePaise)}</td>
                      <td className="total-cell tabular-nums">{formatCurrency(item.lineTotalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="subtotal-row">
                    <td colSpan={3} className="text-right"><strong>Subtotal</strong></td>
                    <td className="amount-cell tabular-nums"><strong>{formatCurrency(order.subtotalPaise)}</strong></td>
                  </tr>
                  {order.discountPaise > 0 && (
                    <tr className="discount-row">
                      <td colSpan={3} className="text-right"><strong>Discount</strong></td>
                      <td className="amount-cell discount tabular-nums"><strong>-{formatCurrency(order.discountPaise)}</strong></td>
                    </tr>
                  )}
                  <tr className="total-row">
                    <td colSpan={3} className="text-right"><strong>Total</strong></td>
                    <td className="amount-cell total tabular-nums"><strong>{formatCurrency(order.totalPaise)}</strong></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {order.specialInstructions && (
            <section className="instructions-section" aria-labelledby="instructions-heading">
              <h2 id="instructions-heading">Special Instructions</h2>
              <p className="instructions-text">{order.specialInstructions}</p>
            </section>
          )}

          {order.bill && (
            <section className="bill-section" aria-labelledby="bill-heading">
              <h2 id="bill-heading">Bill &amp; Payments</h2>
              <div className="bill-header">
                <div className="bill-info">
                  <span className="bill-number">{order.bill.billNumber}</span>
                  <StatusBadge tone={order.bill.status === 'paid' ? 'success' : order.bill.status === 'refunded' ? 'danger' : 'warning'}>
                    {order.bill.status.toUpperCase()}
                  </StatusBadge>
                </div>
                <div className="bill-meta">
                  {order.bill.paymentMethod && <span className="payment-method">{order.bill.paymentMethod.toUpperCase()}</span>}
                  {order.bill.paidAt && <span className="paid-at">Paid: {formatDateTime(order.bill.paidAt)}</span>}
                </div>
              </div>

              <div className="bill-totals tabular-nums">
                <div className="total-row"><span>Subtotal</span><span>{formatCurrency(order.bill.subtotalPaise)}</span></div>
                {order.bill.discountPaise > 0 && (
                  <div className="total-row discount"><span>Discount</span><span>-{formatCurrency(order.bill.discountPaise)}</span></div>
                )}
                {order.bill.taxPaise > 0 && (
                  <div className="total-row"><span>Tax</span><span>{formatCurrency(order.bill.taxPaise)}</span></div>
                )}
                <div className="total-row total"><span>Total</span><span>{formatCurrency(order.bill.totalPaise)}</span></div>
              </div>

              {order.payments && order.payments.length > 0 && (
                <div className="payments-list">
                  <h3>Payments</h3>
                  {order.payments.map((payment) => (
                    <div key={payment.id} className="payment-item">
                      <div className="payment-method">
                        <CreditCard size={16} />
                        <span>{payment.method.toUpperCase()}</span>
                      </div>
                      <div className="payment-details">
                        <span className="amount tabular-nums">{formatCurrency(payment.amountPaise)}</span>
                        <span className="status">{payment.status.charAt(0).toUpperCase() + payment.status.slice(1)}</span>
                        {payment.reference && <span className="reference">Ref: {payment.reference}</span>}
                        {payment.processedAt && <span className="reference">{formatDateTime(payment.processedAt)}</span>}
                        {payment.confirmedBy && <span className="reference">Confirmed by Owner</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="customer-section" aria-labelledby="customer-heading">
            <h2 id="customer-heading">Customer Information</h2>
            <div className="customer-grid">
              <div className="customer-item">
                <User size={18} />
                <div>
                  <span className="label">Name</span>
                  <span className="value">{order.customerName}</span>
                </div>
              </div>
              <div className="customer-item">
                <Phone size={18} />
                <div>
                  <span className="label">Phone</span>
                  <span className="value">{order.phone}</span>
                </div>
              </div>
              {order.address && (
                <div className="customer-item address">
                  <MapPin size={18} />
                  <div>
                    <span className="label">Address</span>
                    <span className="value">{order.address}</span>
                  </div>
                </div>
              )}
            </div>
          </section>
        </section>

        <aside className="order-sidebar" aria-label="Order summary">
          <div className="summary-card">
            <h3>Order Summary</h3>
            <div className="summary-row">
              <span>Order #</span>
              <strong>{order.orderNumber}</strong>
            </div>
            <div className="summary-row">
              <span>Status</span>
              <StatusBadge tone={STATUS_TONE[order.status]}>{STATUS_LABELS[order.status]}</StatusBadge>
            </div>
            <div className="summary-row">
              <span>Payment</span>
              <StatusBadge tone={PAYMENT_STATUS_TONE[order.paymentStatus || 'unpaid']}>
                {PAYMENT_STATUS_LABELS[order.paymentStatus || 'unpaid']}
              </StatusBadge>
            </div>
            {order.paymentMethodRequested && (
              <div className="summary-row">
                <span>Requested Method</span>
                <strong>{order.paymentMethodRequested.toUpperCase()}</strong>
              </div>
            )}
            <div className="summary-row">
              <span>Created</span>
              <span>{formatDateTime(order.createdAt)}</span>
            </div>
            <div className="summary-row total">
              <span>Total</span>
              <strong className="tabular-nums">{formatCurrency(order.totalPaise)}</strong>
            </div>
          </div>
          <div className="summary-card">
            <h3>Fulfillment</h3>
            <div className="summary-row">
              <span>Type</span>
              <span>{formatOrderType(order.orderType)}</span>
            </div>
            <div className="summary-row">
              <span>Mode</span>
              <span>{order.orderMode}</span>
            </div>
            {order.scheduledFor && (
              <div className="summary-row">
                <span>Scheduled For</span>
                <span>{formatDateTime(order.scheduledFor)}</span>
              </div>
            )}
          </div>

          <div className="summary-card">
            <h3>Owner Payment Confirmation</h3>
            {paymentNotice && (
              <div className="ui-notice-banner success" role="status" style={{ marginBottom: '0.75rem' }}>
                <span>{paymentNotice}</span>
              </div>
            )}
            {paymentError && (
              <div className="ui-notice-banner error" role="alert" style={{ marginBottom: '0.75rem' }}>
                <span>{paymentError}</span>
              </div>
            )}
            {order.paymentStatus === 'paid' || order.paymentStatus === 'refunded' ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Payment is marked <strong>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</strong>.
              </p>
            ) : order.status === 'cancelled' ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Cancelled orders cannot be confirmed for payment.
              </p>
            ) : (
              <form onSubmit={handleConfirmPayment} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="confirm-pay-method">Received Method</label>
                  <select
                    id="confirm-pay-method"
                    className="ui-select"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as 'cash' | 'upi')}
                    disabled={confirmingPayment}
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI (Manual Verification)</option>
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="confirm-pay-amount">Amount Received (₹)</label>
                  <input
                    id="confirm-pay-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    className="ui-input"
                    value={payAmountRupees}
                    onChange={(e) => setPayAmountRupees(e.target.value)}
                    disabled={confirmingPayment}
                  />
                </div>
                {payMethod === 'upi' && (
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="confirm-pay-ref">UPI Reference (Optional)</label>
                    <input
                      id="confirm-pay-ref"
                      type="text"
                      className="ui-input"
                      placeholder="e.g., UTR / Transaction ID"
                      value={payReference}
                      onChange={(e) => setPayReference(e.target.value)}
                      maxLength={120}
                      disabled={confirmingPayment}
                    />
                  </div>
                )}
                <button type="submit" className="ui-btn ui-btn-primary" disabled={confirmingPayment}>
                  {confirmingPayment ? 'Confirming...' : 'Confirm Payment'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default OrderDetailsPage;
