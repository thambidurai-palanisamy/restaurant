import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Drawer, List, ListItem, ListItemIcon, ListItemText,
  Toolbar, Divider, Typography, Box
} from '@mui/material';
import DashboardIcon   from '@mui/icons-material/Dashboard';
import StorefrontIcon  from '@mui/icons-material/Storefront';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import { useAuth } from '../../contexts/AuthContext';

const ADMIN_NAV = [
  { label: 'Dashboard',    path: '/admin',              icon: <DashboardIcon />,          end: true },
  { label: 'Restaurants',  path: '/admin/restaurants',  icon: <StorefrontIcon /> },
];

const DrawerContent = ({ user }) => (
  <Box>
    <Toolbar sx={{ bgcolor: 'primary.dark' }}>
      <AdminPanelSettingsIcon sx={{ color: '#fff', mr: 1 }} />
      <Typography variant="h6" sx={{ color: '#fff', fontWeight: 700 }}>
        Super Admin
      </Typography>
    </Toolbar>
    <Divider />
    <Box sx={{ px: 2, py: 1.5, bgcolor: 'primary.main', color: '#fff' }}>
      <Typography variant="body2" fontWeight={600}>{user?.name}</Typography>
      <Typography variant="caption">SUPER ADMIN</Typography>
    </Box>
    <Divider />
    <List>
      {ADMIN_NAV.map(({ label, path, icon, end }) => (
        <ListItem
          key={path}
          component={NavLink}
          to={path}
          end={end}
          sx={{
            '&.active': { bgcolor: 'primary.light', '& .MuiListItemIcon-root': { color: 'primary.main' } },
            borderRadius: 1, mx: 1, mb: 0.5,
          }}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>{icon}</ListItemIcon>
          <ListItemText primary={label} />
        </ListItem>
      ))}
    </List>
  </Box>
);

const DRAWER_WIDTH = 240;

export default function AdminSidebar({ mobileOpen, onClose }) {
  const { user } = useAuth();

  return (
    <>
      {/* Mobile */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH },
        }}
      >
        <DrawerContent user={user} />
      </Drawer>
      {/* Desktop */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' },
        }}
        open
      >
        <DrawerContent user={user} />
      </Drawer>
    </>
  );
}
