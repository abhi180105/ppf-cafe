import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { AdminBill, CafeSettings, MenuItem, OrderType } from '@/admin/types/admin';
import { formatCurrency, formatDateTime, formatOrderType } from '@/admin/utils/format';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '@/admin/components/ui';
import { Search, Plus, Minus, Trash2, Printer, Receipt, Banknote, Smartphone } from 'lucide-react';
import './BillingPage.css';

interface CartLine {
  menuItemId: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
}

export const BillingPage = () => {
  const [activeTab, setActiveTab] = useState<'pos' | 'bills'>('pos');
  const [items, setItems] = useState<MenuItem[]>([]);
  const [bills, setBills] = useState<AdminBill[]>([]);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi'>('upi');
  const [discountRupees, setDiscountRupees] = useState('0');
  const [creatingBill, setCreatingBill] = useState(false);

  const [previewBill, setPreviewBill] = useState<AdminBill | null>(null);

  const loadPos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const data = await mockAdminService.getPosContext();
        setItems(data.items);
        setBills(data.bills);
        setSettings(data.settings);
      } else {
        const [itemsRes, billsRes] = await Promise.all([
          adminApi.getMenuItems({ active_only: true }),
          adminApi.getBills(),
        ]);
        if (!itemsRes.success) {
          setError(extractApiErrorMessage(itemsRes, 'Failed to load menu items'));
          return;
        }
        if (!billsRes.success) {
          setError(extractApiErrorMessage(billsRes, 'Failed to load bills'));
          return;
        }
        setItems((itemsRes.data?.items ?? []).filter((i: MenuItem) => i.isAvailable));
        setBills(billsRes.data?.bills ?? []);
        setSettings(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load POS data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPos();
  }, [loadPos]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.categoryName))),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (categoryFilter && i.categoryName !== categoryFilter) return false;
      if (q && !i.name.toLowerCase().includes(q) && !i.categoryName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, categoryFilter]);

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((line) => line.menuItemId === item.id);
      if (existing) {
        return prev.map((line) =>
          line.menuItemId === item.id ? { ...line, quantity: line.quantity + 1 } : line
        );
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          name: item.name,
          unitPricePaise: item.dinePricePaise,
          quantity: 1,
        },
      ];
    });
  };

  const updateQty = (menuItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => (line.menuItemId === menuItemId ? { ...line, quantity: line.quantity + delta } : line))
        .filter((line) => line.quantity > 0)
    );
  };

  const subtotalPaise = useMemo(
    () => cart.reduce((sum, l) => sum + l.unitPricePaise * l.quantity, 0),
    [cart]
  );
  const parsedDiscountPaise = Math.min(
    subtotalPaise,
    Math.max(0, Math.round((Number(discountRupees) || 0) * 100))
  );
  const taxPercent = settings?.billing.taxPercent ?? 5;
  const taxablePaise = Math.max(0, subtotalPaise - parsedDiscountPaise);
  const taxPaise = Math.round((taxablePaise * taxPercent) / 100);
  const totalPaise = taxablePaise + taxPaise;

  const handleGenerateBill = async () => {
    if (cart.length === 0) return;
    setCreatingBill(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const created = await mockAdminService.createPosBill({
          customerName,
          orderType,
          paymentMethod,
          discountPaise: parsedDiscountPaise,
          items: cart,
        });
        setPreviewBill(created);
        setCart([]);
        setCustomerName('');
        setDiscountRupees('0');
        const refreshed = await mockAdminService.getPosContext();
        setBills(refreshed.bills);
      } else {
        const res = await adminApi.createBill({
          customer_name: customerName.trim() || 'Walk-in Guest',
          order_type: orderType,
          payment_method: paymentMethod,
          discount_paise: parsedDiscountPaise,
          tax_percent: taxPercent,
          mark_paid: true,
          items: cart.map((line) => ({
            menu_item_id: line.menuItemId,
            quantity: line.quantity,
          })),
        });
        if (!res.success || !res.data?.bill) {
          setError(extractApiErrorMessage(res, 'Failed to create bill'));
          return;
        }
        setPreviewBill(res.data.bill);
        setCart([]);
        setCustomerName('');
        setDiscountRupees('0');
        const billsRes = await adminApi.getBills();
        if (billsRes.success && billsRes.data?.bills) {
          setBills(billsRes.data.bills);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bill');
    } finally {
      setCreatingBill(false);
    }
  };

  if (loading) return <LoadingState label="Loading POS & billing workspace..." />;
  if (error) return <ErrorState message={error} onRetry={loadPos} />;

  return (
    <div className="ui-page billing-page">
      <PageHeader
        title="POS & Billing"
        subtitle="Create walk-in counter bills and preview printable thermal receipts"
        actions={
          <div className="ui-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pos'}
              className={`ui-tab ${activeTab === 'pos' ? 'active' : ''}`}
              onClick={() => setActiveTab('pos')}
            >
              POS Counter
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bills'}
              className={`ui-tab ${activeTab === 'bills' ? 'active' : ''}`}
              onClick={() => setActiveTab('bills')}
            >
              Recent Bills ({bills.length})
            </button>
          </div>
        }
      />

      {activeTab === 'pos' ? (
        <div className="pos-layout">
          {/* Menu Catalog */}
          <section className="pos-catalog">
            <div className="ui-toolbar">
              <div className="ui-search-box">
                <Search className="ui-search-icon" size={16} />
                <input
                  type="search"
                  className="ui-search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search menu items..."
                  aria-label="Search POS items"
                />
              </div>
              <select
                className="ui-select ui-select-auto"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter POS items by category"
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            {filteredItems.length === 0 ? (
              <EmptyState title="No items match" message="Try another search query or category." />
            ) : (
              <div className="pos-items-grid">
                {filteredItems.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className="pos-item-card"
                    onClick={() => addToCart(item)}
                  >
                    <img src={item.image} alt={item.name} />
                    <div className="pos-item-info">
                      <span className="pos-item-cat">{item.categoryName}</span>
                      <strong>{item.name}</strong>
                      <span className="pos-item-price tabular-nums">{formatCurrency(item.dinePricePaise)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Bill Cart */}
          <aside className="ui-card pos-cart" aria-label="Current bill">
            <div className="ui-card-header">
              <h2 className="ui-card-title">Current Bill</h2>
              {cart.length > 0 && (
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setCart([])}>
                  Clear
                </button>
              )}
            </div>

            <div className="ui-card-body pos-cart-body">
              <div className="ui-form-grid">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="pos-customer">Customer Name</label>
                  <input
                    id="pos-customer"
                    className="ui-input"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in Guest"
                  />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="pos-order-type">Order Type</label>
                  <select
                    id="pos-order-type"
                    className="ui-select"
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as OrderType)}
                  >
                    <option value="dine_in">Dine In</option>
                    <option value="takeaway">Takeaway</option>
                  </select>
                </div>
              </div>

              <div className="pos-cart-lines">
                {cart.length === 0 ? (
                  <div className="pos-cart-empty">
                    Select menu items on the left to build a bill.
                  </div>
                ) : (
                  cart.map((line) => (
                    <div key={line.menuItemId} className="pos-cart-line">
                      <div className="pos-line-title">
                        <strong>{line.name}</strong>
                        <span className="tabular-nums">{formatCurrency(line.unitPricePaise)} each</span>
                      </div>
                      <div className="pos-line-controls">
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => updateQty(line.menuItemId, -1)} aria-label={`Decrease ${line.name}`}>
                          <Minus size={12} />
                        </button>
                        <span className="tabular-nums">{line.quantity}</span>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => updateQty(line.menuItemId, 1)} aria-label={`Increase ${line.name}`}>
                          <Plus size={12} />
                        </button>
                        <strong className="pos-line-total tabular-nums">{formatCurrency(line.unitPricePaise * line.quantity)}</strong>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => updateQty(line.menuItemId, -line.quantity)} aria-label={`Remove ${line.name}`}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="pos-discount">Discount (₹)</label>
                <input
                  id="pos-discount"
                  type="number"
                  min="0"
                  className="ui-input"
                  value={discountRupees}
                  onChange={(e) => setDiscountRupees(e.target.value)}
                />
              </div>

              <div className="ui-field">
                <span className="ui-label">Payment Method (UI Preview)</span>
                <div className="pos-payment-options">
                  <button
                    type="button"
                    className={`pos-pay-btn ${paymentMethod === 'cash' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('cash')}
                  >
                    <Banknote size={16} /> Cash
                  </button>
                  <button
                    type="button"
                    className={`pos-pay-btn ${paymentMethod === 'upi' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('upi')}
                  >
                    <Smartphone size={16} /> UPI
                  </button>
                </div>
              </div>

              <div className="pos-totals tabular-nums">
                <div><span>Subtotal</span><span>{formatCurrency(subtotalPaise)}</span></div>
                {parsedDiscountPaise > 0 && (
                  <div className="discount"><span>Discount</span><span>-{formatCurrency(parsedDiscountPaise)}</span></div>
                )}
                <div><span>GST ({taxPercent}%)</span><span>{formatCurrency(taxPaise)}</span></div>
                <div className="grand"><strong>Total</strong><strong>{formatCurrency(totalPaise)}</strong></div>
              </div>

              <button
                type="button"
                className="ui-btn ui-btn-primary"
                style={{ width: '100%' }}
                disabled={cart.length === 0 || creatingBill}
                onClick={handleGenerateBill}
              >
                <Receipt size={16} /> {creatingBill ? 'Generating...' : 'Generate Bill & Preview'}
              </button>
            </div>
          </aside>
        </div>
      ) : (
        bills.length === 0 ? (
          <EmptyState title="No bills generated" message="Bills from orders and POS counter appear here." />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Bill #</th>
                  <th>Customer</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Date</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => (
                  <tr key={bill.id}>
                    <td><strong>{bill.billNumber}</strong></td>
                    <td>{bill.customerName || 'Walk-in Guest'}</td>
                    <td>{bill.paymentMethod ? bill.paymentMethod.toUpperCase() : '—'}</td>
                    <td>
                      <StatusBadge tone={bill.status === 'paid' ? 'success' : bill.status === 'refunded' ? 'danger' : 'warning'}>
                        {bill.status}
                      </StatusBadge>
                    </td>
                    <td className="tabular-nums"><strong>{formatCurrency(bill.totalPaise)}</strong></td>
                    <td className="tabular-nums">{formatDateTime(bill.createdAt)}</td>
                    <td>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPreviewBill(bill)}>
                        <Printer size={13} /> Print Preview
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Print Preview Modal */}
      <Modal
        isOpen={Boolean(previewBill)}
        onClose={() => setPreviewBill(null)}
        title="Receipt Print Preview"
        size="sm"
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setPreviewBill(null)}>Close</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => window.print()}>
              <Printer size={15} /> Print Receipt
            </button>
          </>
        }
      >
        {previewBill && (
          <div className="receipt-preview">
            <div className="receipt-header">
              <strong>{settings?.profile.cafeName || 'Prime Patties & Foods'}</strong>
              <span>{settings?.profile.address}</span>
              <span>Tel: {settings?.profile.phone} • GSTIN: {settings?.profile.gstin}</span>
            </div>
            <div className="receipt-meta">
              <div><span>Bill #:</span><strong>{previewBill.billNumber}</strong></div>
              <div><span>Date:</span><span>{formatDateTime(previewBill.createdAt)}</span></div>
              <div><span>Customer:</span><span>{previewBill.customerName || 'Walk-in Guest'}</span></div>
              {previewBill.orderType && <div><span>Type:</span><span>{formatOrderType(previewBill.orderType)}</span></div>}
              <div><span>Payment:</span><span>{previewBill.paymentMethod ? previewBill.paymentMethod.toUpperCase() : 'OPEN'}</span></div>
            </div>
            <table className="receipt-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Amt</th>
                </tr>
              </thead>
              <tbody>
                {(previewBill.items ?? []).map((item, idx) => (
                  <tr key={idx}>
                    <td>{item.name}</td>
                    <td className="tabular-nums">{item.quantity}</td>
                    <td className="tabular-nums">{formatCurrency(item.lineTotalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="receipt-totals tabular-nums">
              <div><span>Subtotal</span><span>{formatCurrency(previewBill.subtotalPaise)}</span></div>
              {previewBill.discountPaise > 0 && (
                <div><span>Discount</span><span>-{formatCurrency(previewBill.discountPaise)}</span></div>
              )}
              <div><span>Tax (GST)</span><span>{formatCurrency(previewBill.taxPaise)}</span></div>
              <div className="grand"><strong>TOTAL</strong><strong>{formatCurrency(previewBill.totalPaise)}</strong></div>
            </div>
            <div className="receipt-footer">
              <p>{settings?.receipt.headerText}</p>
              <p>{settings?.receipt.footerText}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
