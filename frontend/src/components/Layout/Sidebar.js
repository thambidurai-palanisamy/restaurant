import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Drawer, List, ListItem, ListItemIcon, ListItemText,
  Toolbar, Divider, Typography, Box
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import ReceiptIcon    from '@mui/icons-material/Receipt';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import RestaurantMenuIcon from '@mui/icons-material/RestaurantMenu';
import BarChartIcon   from '@mui/icons-material/BarChart';
import PeopleIcon     from '@mui/icons-material/People';
import TableRestaurantIcon from '@mui/icons-material/TableRestaurant';
import SettingsIcon   from '@mui/icons-material/Settings';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import { useAuth } from '../../contexts/AuthContext';

const NAV_ITEMS = [
  { label: 'Dashboard',  path: '/',          page: 'dashboard', icon: <DashboardIcon />,       roles: ['super_admin','admin','manager','cashier','service'] },
  { label: 'Billing',    path: '/billing',   page: 'billing',   icon: <ReceiptIcon />,         roles: ['super_admin','admin','manager','cashier'] },
  { label: 'Orders',     path: '/orders',    page: 'orders',    icon: <ShoppingCartIcon />,    roles: ['super_admin','admin','manager','cashier','service'] },
  { label: 'Tables',     path: '/tables',    page: 'tables',    icon: <TableRestaurantIcon />, roles: ['super_admin','admin','manager','cashier','service'] },
  { label: 'Inventory',  path: '/inventory', page: 'inventory', icon: <Inventory2Icon />,      roles: ['super_admin','admin','manager','cashier'] },
  { label: 'Menu',       path: '/menu',      page: 'menu',      icon: <RestaurantMenuIcon />,  roles: ['super_admin','admin','manager'] },
  { label: 'Reports',    path: '/reports',   page: 'reports',   icon: <BarChartIcon />,        roles: ['super_admin','admin','manager','cashier'] },
  { label: 'Users',      path: '/users',     page: 'users',     icon: <PeopleIcon />,          roles: ['super_admin','admin'] },
  { label: 'Settings',   path: '/settings',  page: 'settings',  icon: <SettingsIcon />,        roles: ['super_admin','admin'] },
];

const isNavVisible = (item, user) => {
  if (!user) return false;
  // super_admin uses AdminSidebar — never show regular nav to them
  if (user.role === 'super_admin') return false;

  // Check restaurant-level allowed pages (set by super admin)
  const allowedPages = Array.isArray(user.allowed_pages) ? user.allowed_pages : null;
  if (allowedPages && !allowedPages.includes(item.page)) return false;

  // admin role can see everything that the restaurant allows
  if (user.role === 'admin') return true;

  // For other roles: check individual user permissions
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes(item.page);
};

const DrawerContent = ({ user }) => (
  <Box>
    <Toolbar sx={{ bgcolor: 'primary.main' }}>
      <Typography variant="h6" sx={{ color: '#fff', fontWeight: 700 }}>
        🍽 RestaurantOS
      </Typography>
    </Toolbar>
    <Divider />
    {user && (
      <Box sx={{ px: 2, py: 1.5, bgcolor: 'primary.light', color: '#fff' }}>
        <Typography variant="body2" fontWeight={600}>{user.name}</Typography>
        <Typography variant="caption">{user.role.toUpperCase()} · {user.restaurant_name || ''}</Typography>
      </Box>
    )}
    <Divider />
    <List>
      {NAV_ITEMS.filter(n => isNavVisible(n, user)).map(({ label, path, icon }) => (
        <ListItem
          key={path}
          component={NavLink}
          to={path}
          end={path === '/'}
          sx={{
            '&.active': { bgcolor: 'primary.light', '& .MuiListItemIcon-root': { color: 'primary.main' } },
            borderRadius: 1, mx: 1, mb: 0.5
          }}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>{icon}</ListItemIcon>
          <ListItemText primary={label} />
        </ListItem>
      ))}
    </List>
  </Box>
);

export default function Sidebar({ drawerWidth, mobileOpen, onClose }) {
  const { user } = useAuth();

  return (
    <>
      {/* Mobile drawer */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: drawerWidth } }}
      >
        <DrawerContent user={user} />
      </Drawer>

      {/* Desktop permanent drawer */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          '& .MuiDrawer-paper': { width: drawerWidth, boxSizing: 'border-box' }
        }}
        open
      >
        <DrawerContent user={user} />
      </Drawer>
    </>
  );
}
