import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '@/admin/hooks/useAuth';
import {
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  User,
  LayoutDashboard,
  ShoppingCart,
  UtensilsCrossed,
  Layers,
  Tag,
  CreditCard,
  Receipt,
  RotateCcw,
  MessageSquare,
  ShieldCheck,
  Package,
  BarChart3,
  Settings,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import './AdminLayout.css';

const navigation = [
  { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
  { name: 'Orders', href: '/admin/orders', icon: ShoppingCart },
  { name: 'Menu', href: '/admin/menu', icon: UtensilsCrossed },
  { name: 'Combos', href: '/admin/combos', icon: Layers },
  { name: 'Promotions', href: '/admin/promotions', icon: Tag },
  { name: 'POS & Billing', href: '/admin/billing', icon: CreditCard },
  { name: 'Expenses', href: '/admin/expenses', icon: Receipt },
  { name: 'Refunds', href: '/admin/refunds', icon: RotateCcw },
  { name: 'Reviews', href: '/admin/reviews', icon: MessageSquare },
  { name: 'Audit Logs', href: '/admin/audit', icon: ShieldCheck },
  { name: 'Inventory', href: '/admin/inventory', icon: Package },
  { name: 'Reports', href: '/admin/reports', icon: BarChart3 },
  { name: 'Settings', href: '/admin/settings', icon: Settings },
];

export const AdminLayout = () => {
  const { user, isMockMode, signOut } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('adminDarkMode') === 'true';
    }
    return false;
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('adminDarkMode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('adminDarkMode', 'false');
    }
  }, [darkMode]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className={`admin-layout ${darkMode ? 'dark' : ''} ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <div
        className="sidebar-overlay"
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className="admin-sidebar" role="navigation" aria-label="Admin navigation">
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <span className="logo-icon-wrap" aria-hidden="true">
              <img src="/ppflogo.png" alt="" className="sidebar-brand-img" />
            </span>
            <div className="logo-stack">
              <span className="logo-text">PPF Cafe</span>
              <span className="logo-subtext">Admin Console</span>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <ul>
            {navigation.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <NavLink
                    to={item.href}
                    className={({ isActive }) =>
                      `nav-link ${isActive ? 'active' : ''}`
                    }
                    onClick={() => setSidebarOpen(false)}
                  >
                    <Icon className="nav-icon" aria-hidden="true" size={18} />
                    <span className="nav-text">{item.name}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div className="user-info">
            <div className="user-avatar">
              <User size={18} />
            </div>
            <div className="user-details">
              <span className="user-email">{user?.email || 'admin@ppf-cafe.com'}</span>
              <span className="user-role">Owner</span>
            </div>
          </div>
          <button
            type="button"
            className="sign-out-btn"
            onClick={handleSignOut}
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="admin-main" role="main">
        <header className="admin-header">
          <div className="header-left">
            <button
              type="button"
              className="menu-toggle"
              onClick={() => setSidebarOpen(true)}
              aria-label="Toggle menu"
              aria-expanded={sidebarOpen}
            >
              <Menu size={22} />
            </button>
            {isMockMode && (
              <span className="mode-pill" title="Using isolated mock data while Supabase is under maintenance">
                UI Preview • Mock Data
              </span>
            )}
          </div>

          <div className="header-right">
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setDarkMode(!darkMode)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={darkMode}
            >
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="user-menu">
              <span className="user-name">{user?.email || 'Administrator'}</span>
            </div>
          </div>
        </header>

        <div className="admin-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
};
