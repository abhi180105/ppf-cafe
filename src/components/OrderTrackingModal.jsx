import { useState, useEffect, useCallback } from 'react';
import { loadRecentOrderTracks, trackSupabaseOrder, USE_SUPABASE_ORDERS } from '../services/catalogAPI';

const STATUS_LABELS = {
  pending: 'Order Placed (Pending Confirmation)',
  confirmed: 'Confirmed by Cafe',
  preparing: 'Preparing in Kitchen',
  ready: 'Ready for Pickup / Dispatch',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function formatHistoryDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function OrderTrackingModal({ isOpen, onClose, initialToken = '' }) {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [recentOrders, setRecentOrders] = useState([]);
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchStatus = useCallback(async (tokenToLoad) => {
    const clean = String(tokenToLoad || '').trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const data = await trackSupabaseOrder(clean);
      setTracking(data);
    } catch (err) {
      setTracking(null);
      setError(err instanceof Error ? err.message : 'Unable to track order');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const recent = loadRecentOrderTracks();
    setRecentOrders(recent);
    const firstTrackable = recent.find((o) => o.trackingToken)?.trackingToken || '';
    const target = initialToken || firstTrackable;
    if (target) {
      setTokenInput(target);
      fetchStatus(target);
    } else {
      setTracking(null);
      setError(null);
    }
  }, [isOpen, initialToken, fetchStatus]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Order History and Tracking"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(23, 21, 22, 0.55)',
        zIndex: 1100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--surface, #ffffff)',
          color: 'var(--text-primary, #1f1b1a)',
          border: '1px solid var(--border, #e5ddd3)',
          borderRadius: '14px',
          padding: '1.25rem',
          boxShadow: '0 12px 28px rgba(0,0,0,0.2)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Order History</h3>
          <button type="button" onClick={onClose} aria-label="Close order history" style={{ fontSize: '1.2rem', padding: '0.25rem 0.5rem' }}>
            ✕
          </button>
        </div>

        {recentOrders.length === 0 ? (
          <div style={{
            padding: '0.9rem 1rem',
            marginBottom: '1rem',
            borderRadius: '10px',
            background: 'var(--background-alt, #f2ede6)',
            color: 'var(--text-secondary, #5a524e)',
            fontSize: '0.88rem',
            textAlign: 'center',
          }}>
            No past orders on this device yet. Your placed orders will appear here.
          </div>
        ) : (
          <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '220px', overflowY: 'auto' }}>
            {recentOrders.map((o, idx) => {
              const isSelected = Boolean(o.trackingToken && tokenInput === o.trackingToken);
              return (
                <div
                  key={o.trackingToken || `${o.orderNumber}-${o.createdAt}-${idx}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: '10px',
                    border: isSelected
                      ? '1.5px solid var(--primary, #9e2a3b)'
                      : '1px solid var(--border, #e5ddd3)',
                    background: isSelected ? 'rgba(158, 42, 59, 0.06)' : 'var(--background, #f8f6f2)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.9rem' }}>{o.orderNumber}</strong>
                      {o.orderType && (
                        <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '999px', background: 'var(--background-alt, #f2ede6)', textTransform: 'capitalize' }}>
                          {o.orderType}
                        </span>
                      )}
                      {o.paymentMethod && (
                        <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '999px', background: 'var(--background-alt, #f2ede6)', textTransform: 'uppercase' }}>
                          {o.paymentMethod}
                        </span>
                      )}
                    </div>
                    {o.itemsSummary && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #5a524e)', marginTop: '0.2rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {o.itemsSummary}
                      </div>
                    )}
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary, #5a524e)', marginTop: '0.15rem' }}>
                      {formatHistoryDate(o.createdAt)} · ₹{Number(o.total || 0).toFixed(2)}
                    </div>
                  </div>
                  {o.trackingToken && (
                    <button
                      type="button"
                      onClick={() => {
                        setTokenInput(o.trackingToken);
                        fetchStatus(o.trackingToken);
                      }}
                      style={{
                        padding: '0.35rem 0.7rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border, #e5ddd3)',
                        background: isSelected ? 'var(--primary, #9e2a3b)' : 'var(--surface, #fff)',
                        color: isSelected ? '#fff' : 'var(--text-primary, #1f1b1a)',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {isSelected ? 'Tracking' : 'Track'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {USE_SUPABASE_ORDERS && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchStatus(tokenInput);
          }}
          style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}
        >
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste tracking token..."
            aria-label="Order tracking token"
            style={{
              flex: 1,
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid var(--border, #e5ddd3)',
              background: 'var(--background, #f8f6f2)',
              color: 'var(--text-primary, #1f1b1a)',
            }}
          />
          <button
            type="submit"
            disabled={loading || !tokenInput.trim()}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              background: 'var(--primary, #9e2a3b)',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            {loading ? 'Checking...' : 'Track'}
          </button>
        </form>
        )}

        {error && (
          <div role="alert" style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: 'rgba(220,38,38,0.1)', color: 'var(--error, #dc2626)', fontSize: '0.88rem' }}>
            {error}
          </div>
        )}

        {tracking && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border, #e5ddd3)' }}>
              <strong>{tracking.orderNumber}</strong>
              <span style={{ padding: '0.2rem 0.65rem', borderRadius: '999px', background: 'rgba(158, 42, 59, 0.1)', color: 'var(--primary, #9e2a3b)', fontWeight: 600, fontSize: '0.8rem' }}>
                {STATUS_LABELS[tracking.status] || tracking.status}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {tracking.items.map((item, idx) => (
                <div key={`${item.name}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{item.quantity}x {item.name}</span>
                  <span>₹{item.lineTotal.toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div style={{ borderTop: '1px solid var(--border, #e5ddd3)', paddingTop: '0.5rem', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Total</span>
              <span>₹{tracking.total.toFixed(2)}</span>
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', background: 'var(--background-alt, #f2ede6)', fontSize: '0.82rem' }}>
              <div>
                <strong>Payment:</strong> {tracking.paymentMethodRequested.toUpperCase()} —{' '}
                <span style={{ textTransform: 'capitalize' }}>{tracking.paymentStatus.replace('_', ' ')}</span>
              </div>
              <div style={{ marginTop: '0.25rem', color: 'var(--text-secondary, #5a524e)' }}>
                {tracking.paymentNote}
              </div>
            </div>

            <button
              type="button"
              onClick={() => fetchStatus(tokenInput)}
              disabled={loading}
              style={{
                alignSelf: 'flex-end',
                padding: '0.4rem 0.8rem',
                borderRadius: '8px',
                border: '1px solid var(--border, #e5ddd3)',
                background: 'var(--surface, #fff)',
                fontSize: '0.82rem',
                fontWeight: 600,
              }}
            >
              Refresh Status
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

