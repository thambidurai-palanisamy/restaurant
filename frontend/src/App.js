import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';
import { useAuth } from './contexts/AuthContext';
import AppLayout from './components/Layout/AppLayout';
import AdminLayout from './components/Layout/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Billing from './pages/Billing';
import Orders from './pages/Orders';
import Menu from './pages/Menu';
import Reports from './pages/Reports';
import Users from './pages/Users';
import Tables from './pages/Tables';
import Settings from './pages/Settings';
import Inventory from './pages/Inventory';
import AdminDashboard from './pages/admin/AdminDashboard';
import RestaurantList from './pages/admin/RestaurantList';

const theme = createTheme({
  palette: {
    primary:   { main: '#1976d2' },
    secondary: { main: '#f50057' },
    background: { default: '#f4f6f8' },
  },
  typography: {
    fontFamily: 'Roboto, sans-serif',
  },
  shape: { borderRadius: 8 },
});

// ── Guards ────────────────────────────────────────────────────────────────────
const PrivateRoute = ({ children, roles, page }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user)   return <Navigate to="/login" replace />;

  // Super admin should always be in the /admin subtree
  if (user.role === 'super_admin' && !roles?.includes('super_admin')) {
    return <Navigate to="/admin" replace />;
  }

  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;

  if (page && !['super_admin', 'admin'].includes(user.role)) {
    const allowedPages = Array.isArray(user.allowed_pages) ? user.allowed_pages : null;
    const perms        = Array.isArray(user.permissions)   ? user.permissions   : [];

    // Restaurant's granted pages
    if (allowedPages && !allowedPages.includes(page)) {
      const first = perms.find(p => allowedPages.includes(p)) || allowedPages[0];
      const pathMap = { dashboard:'/', billing:'/billing', orders:'/orders', tables:'/tables', inventory:'/inventory', menu:'/menu', reports:'/reports', users:'/users', settings:'/settings' };
      return <Navigate to={first ? (pathMap[first] || '/') : '/login'} replace />;
    }
    // User's individual permissions
    if (!perms.includes(page)) {
      const first = perms[0];
      const pathMap = { dashboard:'/', billing:'/billing', orders:'/orders', tables:'/tables', inventory:'/inventory', menu:'/menu', reports:'/reports', users:'/users', settings:'/settings' };
      return <Navigate to={first ? (pathMap[first] || '/') : '/login'} replace />;
    }
  }
  return children;
};

// Super-admin-only guard
const AdminRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user)   return <Navigate to="/login" replace />;
  if (user.role !== 'super_admin') return <Navigate to="/" replace />;
  return children;
};

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* ── Super Admin routes ───────────────────────────────────── */}
        <Route path="/admin" element={
          <AdminRoute><AdminLayout /></AdminRoute>
        }>
          <Route index element={<AdminDashboard />} />
          <Route path="restaurants" element={<RestaurantList />} />
        </Route>

        {/* ── Restaurant user routes ───────────────────────────────── */}
        <Route path="/" element={
          <PrivateRoute><AppLayout /></PrivateRoute>
        }>
          <Route index element={<Dashboard />} />
          <Route path="billing"   element={<PrivateRoute page="billing"><Billing /></PrivateRoute>} />
          <Route path="orders"    element={<PrivateRoute page="orders"><Orders /></PrivateRoute>} />
          <Route path="menu"      element={
            <PrivateRoute roles={['admin','manager']} page="menu"><Menu /></PrivateRoute>
          } />
          <Route path="reports"   element={
            <PrivateRoute roles={['admin','manager','cashier']} page="reports"><Reports /></PrivateRoute>
          } />
          <Route path="users"     element={
            <PrivateRoute roles={['admin']} page="users"><Users /></PrivateRoute>
          } />
          <Route path="tables"    element={<PrivateRoute page="tables"><Tables /></PrivateRoute>} />
          <Route path="inventory" element={
            <PrivateRoute roles={['admin','manager','cashier']} page="inventory"><Inventory /></PrivateRoute>
          } />
          <Route path="settings"  element={
            <PrivateRoute roles={['admin']} page="settings"><Settings /></PrivateRoute>
          } />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ThemeProvider>
  );
}

export default App;
