import { BrowserRouter, Routes, Route, Navigate, useInRouterContext } from 'react-router-dom';
import { AuthProvider } from '@/admin/hooks/useAuth';
import { AdminLayout } from './components/AdminLayout';
import { ProtectedRoute, PublicRoute } from './components/ProtectedRoute';
import { Login } from './routes/Login';
import { Dashboard } from './routes/Dashboard';
import { OrdersPage } from './routes/OrdersPage';
import { OrderDetailsPage } from './routes/OrderDetailsPage';
import { MenuPage } from './routes/MenuPage';
import { BillingPage } from './routes/BillingPage';
import { ExpensesPage } from './routes/ExpensesPage';
import { RefundsPage } from './routes/RefundsPage';
import { CombosPage } from './routes/CombosPage';
import { PromotionsPage } from './routes/PromotionsPage';
import { ReviewsPage } from './routes/ReviewsPage';
import { AuditPage } from './routes/AuditPage';
import { InventoryPage } from './routes/InventoryPage';
import { ReportsPage } from './routes/ReportsPage';
import { SettingsPage } from './routes/SettingsPage';

import './admin.css';
import './styles/admin-ui.css';

const AdminRoutes = () => (
  <AuthProvider>
    <Routes>
      <Route
        path="login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailsPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="combos" element={<CombosPage />} />
        <Route path="promotions" element={<PromotionsPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="expenses" element={<ExpensesPage />} />
        <Route path="refunds" element={<RefundsPage />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
      </Route>
    </Routes>
  </AuthProvider>
);

export const AdminApp = () => {
  const inRouter = useInRouterContext();

  return (
    <div className="admin-panel">
      {inRouter ? (
        <AdminRoutes />
      ) : (
        <BrowserRouter basename="/admin">
          <AdminRoutes />
        </BrowserRouter>
      )}
    </div>
  );
};
