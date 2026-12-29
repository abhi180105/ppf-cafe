import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { DashboardData, OrderStatus } from '@/admin/types/admin';
import { formatCurrency, formatCurrencyCompact, formatOrderType, formatTimeOnly } from '@/admin/utils/format';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard, StatusBadge, type BadgeTone } from '@/admin/components/ui';
import {
  ShoppingCart,
  IndianRupee,
  Clock,
  TrendingUp,
  CreditCard,
  UtensilsCrossed,
  Layers,
  Tag,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import './Dashboard.css';

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: 'warning',
  confirmed: 'info',
  preparing: 'primary',
  ready: 'success',
  completed: 'success',
  cancelled: 'danger',
};

export const Dashboard = () => {
  const [stats, setStats] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeDayIndex, setActiveDayIndex] = useState<number | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      if (ADMIN_UI_MOCK_MODE) {
        const data = await mockAdminService.getDashboardStats();
        setStats(data);
        setActiveDayIndex(data.salesSeries.length - 1);
      } else {
        const res = await adminApi.getDashboardStats();
        if (res.success && res.data) {
          setStats(res.data);
          setActiveDayIndex(res.data.salesSeries.length > 0 ? res.data.salesSeries.length - 1 : null);
        } else {
          setError(extractApiErrorMessage(res, 'Failed to load dashboard data'));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (loading) {
    return <LoadingState label="Loading cafe dashboard..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={fetchStats} />;
  }

  const salesSeries = stats?.salesSeries ?? [];
  const maxRevenue = Math.max(...salesSeries.map((d) => d.revenuePaise), 1);
  const selectedDay = activeDayIndex !== null ? salesSeries[activeDayIndex] : salesSeries[salesSeries.length - 1];

  return (
    <div className="ui-page dashboard">
      <PageHeader
        title="Dashboard"
        subtitle="Daily sales, active kitchen queue, and cafe performance"
        actions={
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={fetchStats}>
              <RefreshCw size={15} /> Refresh
            </button>
            <Link to="/admin/billing" className="ui-btn ui-btn-primary">
              <CreditCard size={15} /> Open POS Billing
            </Link>
          </>
        }
      />

      <section className="ui-stat-grid" aria-label="Key Performance Indicators">
        <StatCard
          label="Today's Sales"
          value={formatCurrency(stats?.todayRevenue ?? 0)}
          meta="Completed & settled orders"
          icon={IndianRupee}
          tone="success"
          to="/admin/billing"
        />
        <StatCard
          label="Total Orders"
          value={stats?.todayOrders ?? 0}
          meta={`${stats?.completedOrders ?? 0} completed overall`}
          icon={ShoppingCart}
          tone="primary"
          to="/admin/orders"
        />
        <StatCard
          label="Average Order Value"
          value={formatCurrency(stats?.avgOrderValue ?? 0)}
          meta="Across completed orders"
          icon={TrendingUp}
          tone="info"
        />
        <StatCard
          label="Pending Orders"
          value={stats?.pendingOrders ?? 0}
          meta="Awaiting confirmation"
          icon={Clock}
          tone="warning"
          to="/admin/orders?status=pending"
        />
      </section>

      <section className="dashboard-grid-main">
        {/* Sales Chart */}
        <div className="ui-card">
          <div className="ui-card-header">
            <div>
              <h2 className="ui-card-title">7-Day Sales Overview</h2>
              {selectedDay && (
                <p className="chart-caption">
                  {selectedDay.label} ({selectedDay.date}): <strong>{formatCurrency(selectedDay.revenuePaise)}</strong> across {selectedDay.orders} orders
                </p>
              )}
            </div>
            <StatusBadge tone="neutral">Owner View</StatusBadge>
          </div>
          <div className="ui-card-body">
            {salesSeries.length > 0 ? (
              <div className="sales-chart" role="img" aria-label="7 day sales bar chart">
                {salesSeries.map((point, index) => {
                  const pct = Math.max(12, Math.round((point.revenuePaise / maxRevenue) * 100));
                  const isActive = activeDayIndex === index;
                  return (
                    <button
                      type="button"
                      key={point.date}
                      className={`chart-col ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveDayIndex(index)}
                      onMouseEnter={() => setActiveDayIndex(index)}
                    >
                      <span className="chart-val tabular-nums">{formatCurrencyCompact(point.revenuePaise)}</span>
                      <div className="chart-bar-track">
                        <div className="chart-bar-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="chart-day">{point.label}</span>
                      <span className="chart-orders">{point.orders} ord</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                compact
                icon={TrendingUp}
                title="No sales history yet"
                message="Daily revenue bars will populate automatically as orders are completed."
              />
            )}
          </div>
        </div>

        {/* Popular Menu Items */}
        <div className="ui-card">
          <div className="ui-card-header">
            <h2 className="ui-card-title">Popular Menu Items</h2>
            <Link to="/admin/menu" className="card-link">
              Manage Menu <ArrowRight size={14} />
            </Link>
          </div>
          <div className="ui-card-body">
            {(stats?.popularItems ?? []).length > 0 ? (
              <div className="popular-list">
                {(stats?.popularItems ?? []).map((item, idx) => (
                  <div key={item.id} className="popular-row">
                    <span className="popular-rank">#{idx + 1}</span>
                    <img src={item.image} alt={item.name} className="popular-thumb" />
                    <div className="popular-meta">
                      <span className="popular-name">{item.name}</span>
                      <span className="popular-cat">{item.category}</span>
                    </div>
                    <div className="popular-stats tabular-nums">
                      <strong>{item.ordersCount} sold</strong>
                      <span>{formatCurrencyCompact(item.revenuePaise)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={UtensilsCrossed}
                title="No item breakdown yet"
                message="Top-selling items will appear here once order item analytics are available."
                action={
                  <Link to="/admin/menu" className="ui-btn ui-btn-secondary ui-btn-sm">
                    Open Menu
                  </Link>
                }
              />
            )}
          </div>
        </div>
      </section>

      <section className="dashboard-grid-bottom">
        {/* Recent Orders */}
        <div className="ui-card">
          <div className="ui-card-header">
            <h2 className="ui-card-title">Recent Orders</h2>
            <Link to="/admin/orders" className="card-link">
              View All Orders <ArrowRight size={14} />
            </Link>
          </div>
          {stats?.recentOrders && stats.recentOrders.length > 0 ? (
            <div className="recent-table-scroll">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Customer</th>
                    <th>Type</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to={`/admin/orders/${order.id}`} className="order-link">
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td>{order.customerName}</td>
                      <td>{formatOrderType(order.orderType)}</td>
                      <td className="tabular-nums"><strong>{formatCurrency(order.total)}</strong></td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[order.status]}>{order.status}</StatusBadge>
                      </td>
                      <td className="tabular-nums">{formatTimeOnly(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ui-card-body">
              <EmptyState
                compact
                icon={ShoppingCart}
                title="No recent orders"
                message="New customer and POS orders will appear here in real time."
                action={
                  <Link to="/admin/orders" className="ui-btn ui-btn-secondary ui-btn-sm">
                    Go to Orders
                  </Link>
                }
              />
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="ui-card">
          <div className="ui-card-header">
            <h2 className="ui-card-title">Quick Actions</h2>
          </div>
          <div className="ui-card-body">
            <div className="quick-actions-list">
              <Link to="/admin/billing" className="quick-action-item">
                <CreditCard size={18} />
                <div>
                  <strong>Create POS Bill</strong>
                  <span>Ring up walk-in Cash or UPI orders</span>
                </div>
              </Link>
              <Link to="/admin/orders?status=pending" className="quick-action-item">
                <ShoppingCart size={18} />
                <div>
                  <strong>Review Pending Orders</strong>
                  <span>Confirm and track kitchen prep</span>
                </div>
              </Link>
              <Link to="/admin/menu" className="quick-action-item">
                <UtensilsCrossed size={18} />
                <div>
                  <strong>Update Menu Availability</strong>
                  <span>{stats?.menuItems ?? 0} active items on menu</span>
                </div>
              </Link>
              <Link to="/admin/combos" className="quick-action-item">
                <Layers size={18} />
                <div>
                  <strong>Manage Combos</strong>
                  <span>Bundle snacks &amp; beverages</span>
                </div>
              </Link>
              <Link to="/admin/promotions" className="quick-action-item">
                <Tag size={18} />
                <div>
                  <strong>Promotions &amp; Coupons</strong>
                  <span>Configure discount codes</span>
                </div>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
