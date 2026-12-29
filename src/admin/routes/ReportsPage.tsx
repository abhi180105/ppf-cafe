import { useState, useEffect, useCallback } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { formatCurrency } from '@/admin/utils/format';
import { ErrorState, LoadingState, PageHeader, StatCard } from '@/admin/components/ui';
import { BarChart3, Download, IndianRupee, ShoppingCart, Receipt, AlertTriangle } from 'lucide-react';

interface OwnerReport {
  orders: {
    total_orders: number;
    pending_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    avg_order_value_paise: number;
    unpaid_orders_paise: number;
  };
  payments: {
    paid_amount_paise: number;
    cash_collections_paise: number;
    upi_collections_paise: number;
    refund_total_paise: number;
  };
  expenses: {
    total_expenses_paise: number;
    by_category: Array<{ category: string; total_paise: number }>;
  };
  inventory: {
    total_items: number;
    low_stock_count: number;
  };
  profit_overview: {
    paid_revenue_paise: number;
    refund_total_paise: number;
    expenses_total_paise: number;
    estimated_operating_surplus_paise: number;
    is_estimate: boolean;
    note: string;
  };
}

const EMPTY_REPORT: OwnerReport = {
  orders: { total_orders: 0, pending_orders: 0, completed_orders: 0, cancelled_orders: 0, avg_order_value_paise: 0, unpaid_orders_paise: 0 },
  payments: { paid_amount_paise: 0, cash_collections_paise: 0, upi_collections_paise: 0, refund_total_paise: 0 },
  expenses: { total_expenses_paise: 0, by_category: [] },
  inventory: { total_items: 0, low_stock_count: 0 },
  profit_overview: { paid_revenue_paise: 0, refund_total_paise: 0, expenses_total_paise: 0, estimated_operating_surplus_paise: 0, is_estimate: true, note: 'Preview mode (no live report data).' },
};

export const ReportsPage = () => {
  const [fromDate, setFromDate] = useState(() => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<OwnerReport>(EMPTY_REPORT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        setReport(EMPTY_REPORT);
      } else {
        const res = await adminApi.getOwnerReports({
          from: `${fromDate}T00:00:00.000Z`,
          to: `${toDate}T23:59:59.999Z`,
          timezone: 'Asia/Kolkata',
        });
        if (!res.success || !res.data?.report) {
          setError(extractApiErrorMessage(res, 'Failed to load reports'));
          return;
        }
        setReport(res.data.report);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async (type: 'sales' | 'orders' | 'expenses' | 'payments' | 'inventory') => {
    if (ADMIN_UI_MOCK_MODE) return;
    try {
      const csv = await adminApi.exportReportCsv(type, `${fromDate}T00:00:00.000Z`, `${toDate}T23:59:59.999Z`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ppf-${type}-${fromDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  if (loading) return <LoadingState label="Generating owner reports..." />;
  if (error) return <ErrorState message={error} onRetry={loadReports} />;

  return (
    <div className="ui-page">
      <PageHeader
        title="Reports & Exports"
        subtitle="Sales, orders, Cash/UPI collections, expenses, and estimated operating surplus"
        actions={
          <div className="ui-filter-row">
            <input type="date" className="ui-input ui-select-auto" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="Report from date" />
            <input type="date" className="ui-input ui-select-auto" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="Report to date" />
          </div>
        }
      />

      <section className="ui-stat-grid">
        <StatCard label="Confirmed Revenue" value={formatCurrency(report.payments.paid_amount_paise)} meta={`Cash: ${formatCurrency(report.payments.cash_collections_paise)} • UPI: ${formatCurrency(report.payments.upi_collections_paise)}`} icon={IndianRupee} tone="success" />
        <StatCard label="Orders" value={report.orders.total_orders} meta={`${report.orders.completed_orders} completed • ${report.orders.cancelled_orders} cancelled`} icon={ShoppingCart} tone="primary" />
        <StatCard label="Expenses" value={formatCurrency(report.expenses.total_expenses_paise)} meta={`Refunds: ${formatCurrency(report.payments.refund_total_paise)}`} icon={Receipt} tone="warning" />
        <StatCard label="Est. Operating Surplus" value={formatCurrency(report.profit_overview.estimated_operating_surplus_paise)} meta="Estimate only (rev - refunds - expenses)" icon={BarChart3} tone="info" />
      </section>

      <div className="ui-card">
        <div className="ui-card-header">
          <h2 className="ui-card-title">CSV Exports</h2>
        </div>
        <div className="ui-card-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {(['orders', 'payments', 'expenses', 'inventory'] as const).map((t) => (
            <button key={t} type="button" className="ui-btn ui-btn-secondary" onClick={() => handleExport(t)} disabled={ADMIN_UI_MOCK_MODE}>
              <Download size={14} /> Export {t.charAt(0).toUpperCase() + t.slice(1)} CSV
            </button>
          ))}
        </div>
      </div>

      {report.inventory.low_stock_count > 0 && (
        <div className="ui-notice-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} /> {report.inventory.low_stock_count} inventory item(s) at or below low-stock threshold.
          </span>
        </div>
      )}
    </div>
  );
};

export default ReportsPage;

