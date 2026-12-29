import { useState, useEffect, useCallback } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { formatCurrency, formatDateTime } from '@/admin/utils/format';
import { EmptyState, ErrorState, LoadingState, Modal, PageHeader, StatCard, StatusBadge } from '@/admin/components/ui';
import { Package, Plus, AlertTriangle, ArrowUpDown } from 'lucide-react';

interface InventoryItemRow {
  id: string;
  name: string;
  sku: string;
  unit: 'kg' | 'g' | 'litre' | 'ml' | 'pieces';
  current_stock: number;
  low_stock_threshold: number;
  unit_cost_paise: number;
  is_active: boolean;
}

interface MovementRow {
  id: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  notes: string;
  created_at: string;
  inventory_items?: { name?: string; unit?: string };
}

export const InventoryPage = () => {
  const [items, setItems] = useState<InventoryItemRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<'kg' | 'g' | 'litre' | 'ml' | 'pieces'>('kg');
  const [openingStock, setOpeningStock] = useState('0');
  const [threshold, setThreshold] = useState('5');
  const [unitCostRupees, setUnitCostRupees] = useState('0');
  const [savingItem, setSavingItem] = useState(false);

  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveItemId, setMoveItemId] = useState('');
  const [moveType, setMoveType] = useState<'purchase' | 'adjustment' | 'wastage' | 'correction'>('purchase');
  const [moveDelta, setMoveDelta] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [savingMove, setSavingMove] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        setItems([]);
        setMovements([]);
      } else {
        const [itemsRes, movRes] = await Promise.all([
          adminApi.getInventoryItems(),
          adminApi.getInventoryMovements(),
        ]);
        if (!itemsRes.success) {
          setError(extractApiErrorMessage(itemsRes, 'Failed to load inventory'));
          return;
        }
        setItems(itemsRes.data?.items ?? []);
        setMovements(movRes.data?.movements ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingItem(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const mockItem: InventoryItemRow = {
          id: `inv-${Date.now()}`,
          name: name.trim(),
          sku: '',
          unit,
          current_stock: Number(openingStock) || 0,
          low_stock_threshold: Number(threshold) || 0,
          unit_cost_paise: Math.round((Number(unitCostRupees) || 0) * 100),
          is_active: true,
        };
        setItems((prev) => [mockItem, ...prev]);
      } else {
        const res = await adminApi.createInventoryItem({
          name: name.trim(),
          unit,
          opening_stock: Number(openingStock) || 0,
          low_stock_threshold: Number(threshold) || 0,
          unit_cost_paise: Math.round((Number(unitCostRupees) || 0) * 100),
        });
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to create inventory item'));
          return;
        }
        await loadInventory();
      }
      setItemModalOpen(false);
      setName('');
      setNotice('Inventory item added.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawDelta = Number(moveDelta);
    if (!moveItemId || !Number.isFinite(rawDelta) || rawDelta === 0) return;
    const signedDelta = moveType === 'wastage' ? -Math.abs(rawDelta) : rawDelta;
    setSavingMove(true);
    try {
      if (!ADMIN_UI_MOCK_MODE) {
        const res = await adminApi.recordInventoryMovement({
          inventory_item_id: moveItemId,
          movement_type: moveType,
          quantity_delta: signedDelta,
          notes: moveNotes.trim(),
        });
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to record stock movement'));
          return;
        }
        await loadInventory();
      }
      setMoveModalOpen(false);
      setMoveDelta('');
      setMoveNotes('');
      setNotice('Stock movement recorded.');
    } finally {
      setSavingMove(false);
    }
  };

  if (loading) return <LoadingState label="Loading inventory..." />;
  if (error) return <ErrorState message={error} onRetry={loadInventory} />;

  const lowStockCount = items.filter((i) => i.is_active && Number(i.current_stock) <= Number(i.low_stock_threshold)).length;

  return (
    <div className="ui-page">
      <PageHeader
        title="Inventory"
        subtitle="Track ingredients, stock movements, and low-stock thresholds"
        actions={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => { setMoveItemId(items[0]?.id || ''); setMoveModalOpen(true); }} disabled={items.length === 0}>
              <ArrowUpDown size={15} /> Record Movement
            </button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => setItemModalOpen(true)}>
              <Plus size={15} /> Add Item
            </button>
          </>
        }
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <section className="ui-stat-grid">
        <StatCard label="Tracked Items" value={items.length} meta="Active stock items" icon={Package} tone="primary" />
        <StatCard label="Low Stock Alerts" value={lowStockCount} meta="At or below threshold" icon={AlertTriangle} tone={lowStockCount > 0 ? 'warning' : 'success'} />
        <StatCard label="Recent Movements" value={movements.length} meta="Immutable ledger entries" icon={ArrowUpDown} tone="info" />
      </section>

      {items.length === 0 ? (
        <div className="ui-card">
          <EmptyState compact icon={Package} title="No inventory items yet" message="Add ingredients or packaged drinks to track stock levels." />
        </div>
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Unit</th>
                <th>Current Stock</th>
                <th>Low Threshold</th>
                <th>Unit Cost</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const isLow = Number(item.current_stock) <= Number(item.low_stock_threshold);
                return (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.unit}</td>
                    <td className="tabular-nums"><strong>{item.current_stock}</strong></td>
                    <td className="tabular-nums">{item.low_stock_threshold}</td>
                    <td className="tabular-nums">{formatCurrency(item.unit_cost_paise)}</td>
                    <td>
                      <StatusBadge tone={isLow ? 'warning' : 'success'}>{isLow ? 'Low Stock' : 'In Stock'}</StatusBadge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {movements.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Item</th>
                <th>Type</th>
                <th>Delta</th>
                <th>Balance After</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {movements.slice(0, 20).map((m) => (
                <tr key={m.id}>
                  <td className="tabular-nums">{formatDateTime(m.created_at)}</td>
                  <td>{m.inventory_items?.name || '—'}</td>
                  <td><StatusBadge tone="neutral">{m.movement_type}</StatusBadge></td>
                  <td className="tabular-nums">{m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}</td>
                  <td className="tabular-nums">{m.balance_after}</td>
                  <td>{m.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={itemModalOpen} onClose={() => setItemModalOpen(false)} title="Add Inventory Item" size="sm">
        <form onSubmit={handleCreateItem} className="ui-form-grid">
          <div className="ui-field full">
            <label className="ui-label" htmlFor="inv-name">Item Name</label>
            <input id="inv-name" className="ui-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="inv-unit">Unit</label>
            <select id="inv-unit" className="ui-select" value={unit} onChange={(e) => setUnit(e.target.value as InventoryItemRow['unit'])}>
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="litre">litre</option>
              <option value="ml">ml</option>
              <option value="pieces">pieces</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="inv-open">Opening Stock</label>
            <input id="inv-open" type="number" step="0.001" min="0" className="ui-input" value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="inv-thresh">Low Threshold</label>
            <input id="inv-thresh" type="number" step="0.001" min="0" className="ui-input" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="inv-cost">Unit Cost (₹)</label>
            <input id="inv-cost" type="number" step="0.01" min="0" className="ui-input" value={unitCostRupees} onChange={(e) => setUnitCostRupees(e.target.value)} />
          </div>
          <div className="ui-field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setItemModalOpen(false)}>Cancel</button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={savingItem}>{savingItem ? 'Saving...' : 'Save Item'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={moveModalOpen} onClose={() => setMoveModalOpen(false)} title="Record Stock Movement" size="sm">
        <form onSubmit={handleRecordMovement} className="ui-form-grid">
          <div className="ui-field full">
            <label className="ui-label" htmlFor="mov-item">Item</label>
            <select id="mov-item" className="ui-select" value={moveItemId} onChange={(e) => setMoveItemId(e.target.value)}>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.current_stock} {i.unit})</option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="mov-type">Type</label>
            <select id="mov-type" className="ui-select" value={moveType} onChange={(e) => setMoveType(e.target.value as typeof moveType)}>
              <option value="purchase">Purchase (+)</option>
              <option value="adjustment">Adjustment (+/-)</option>
              <option value="wastage">Wastage (-)</option>
              <option value="correction">Correction (+/-)</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="mov-qty">Quantity</label>
            <input id="mov-qty" type="number" step="0.001" className="ui-input" value={moveDelta} onChange={(e) => setMoveDelta(e.target.value)} required />
          </div>
          <div className="ui-field full">
            <label className="ui-label" htmlFor="mov-notes">Notes</label>
            <input id="mov-notes" className="ui-input" value={moveNotes} onChange={(e) => setMoveNotes(e.target.value)} />
          </div>
          <div className="ui-field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setMoveModalOpen(false)}>Cancel</button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={savingMove}>{savingMove ? 'Recording...' : 'Record'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default InventoryPage;

