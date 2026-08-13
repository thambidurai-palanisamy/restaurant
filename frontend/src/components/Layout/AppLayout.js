import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import Sidebar from './Sidebar';
import TopBar from './TopBar';

const DRAWER_WIDTH = 240;

export default function AppLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      {/* Reserve space for permanent sidebar so content isn't hidden behind it */}
      <Box
        component="nav"
        sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}
      >
        <Sidebar
          drawerWidth={DRAWER_WIDTH}
          mobileOpen={mobileOpen}
          onClose={() => setMobileOpen(false)}
        />
      </Box>
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <TopBar
          drawerWidth={DRAWER_WIDTH}
          onMenuClick={() => setMobileOpen(true)}
        />
        <Box
          component="main"
          sx={{ flexGrow: 1, p: 3, bgcolor: 'background.default', mt: '64px' }}
        >
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
