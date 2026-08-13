import React, { useEffect, useState } from 'react';
import {
  Grid, Card, CardContent, Typography, Box, CircularProgress,
  Chip, Avatar, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Paper, Tooltip
} from '@mui/material';
import StorefrontIcon   from '@mui/icons-material/Storefront';
import CheckCircleIcon  from '@mui/icons-material/CheckCircle';
import CancelIcon       from '@mui/icons-material/Cancel';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import TrendingUpIcon   from '@mui/icons-material/TrendingUp';
import ReceiptIcon      from '@mui/icons-material/Receipt';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import api from '../../services/api';

const fmt = (n) =>
  parseFloat(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

const StatCard = ({ title, value, icon, color, sub }) => (
  <Card sx={{ height: '100%' }}>
    <CardContent>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary">{title}</Typography>
          <Typography variant="h5" fontWeight={700} mt={0.5}>{value}</Typography>
          {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
        </Box>
        <Box sx={{ bgcolor: `${color}.light`, p: 1.5, borderRadius: '50%', display: 'flex' }}>
          {React.cloneElement(icon, { sx: { color: `${color}.main`, fontSize: 28 } })}
        </Box>
      </Box>
    </CardContent>
  </Card>
);

const expiryChip = (dateStr) => {
  if (!dateStr) return <Chip label="No Expiry" size="small" />;
  const diff = (new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24);
  if (diff < 0)  return <Chip label="Expired"       size="small" color="error" />;
  if (diff < 30) return <Chip label={`${Math.ceil(diff)}d left`} size="small" color="warning" />;
  return <Chip label={new Date(dateStr).toLocaleDateString()} size="small" color="success" />;
};

export default function AdminDashboard() {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/dashboard')
      .then(({ data: d }) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <Box display="flex" justifyContent="center" mt={8}><CircularProgress /></Box>
  );

  if (!data) return (
    <Box mt={8} textAlign="center">
      <Typography color="text.secondary">Failed to load dashboard stats.</Typography>
    </Box>
  );

  const { restaurants: rs, revenue: rev, active_orders, per_restaurant } = data;

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} mb={3}>Super Admin Dashboard</Typography>

      {/* Restaurant counts */}
      <Typography variant="subtitle1" fontWeight={600} mb={2} color="text.secondary">
        Restaurants Overview
      </Typography>
      <Grid container spacing={2} mb={4}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Total Restaurants" value={rs.total}
            icon={<StorefrontIcon />} color="primary" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Active" value={rs.active}
            icon={<CheckCircleIcon />} color="success" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Inactive" value={rs.inactive}
            icon={<CancelIcon />} color="error" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Expiring in 30 days" value={rs.expiring_soon}
            icon={<WarningAmberIcon />} color="warning"
            sub={`${rs.expired} already expired`} />
        </Grid>
      </Grid>

      {/* Revenue stats */}
      <Typography variant="subtitle1" fontWeight={600} mb={2} color="text.secondary">
        Revenue Overview (All Restaurants)
      </Typography>
      <Grid container spacing={2} mb={4}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Today's Revenue" value={`₹${fmt(rev.today)}`}
            icon={<TrendingUpIcon />} color="primary"
            sub={`${rev.today_bills} bills today`} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="This Month" value={`₹${fmt(rev.month)}`}
            icon={<TrendingUpIcon />} color="info" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Total Revenue" value={`₹${fmt(rev.total)}`}
            icon={<TrendingUpIcon />} color="success"
            sub={`${rev.total_bills} total bills`} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Active Orders" value={active_orders}
            icon={<ShoppingCartIcon />} color="warning" />
        </Grid>
      </Grid>

      {/* Per-restaurant table */}
      <Typography variant="subtitle1" fontWeight={600} mb={2} color="text.secondary">
        Per-Restaurant Performance
      </Typography>
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: 'primary.main' }}>
              {['Restaurant', 'Status', 'Expiry', "Today's Revenue", 'Total Revenue', 'Bills', 'Active Orders', 'Users'].map(h => (
                <TableCell key={h} sx={{ color: '#fff', fontWeight: 700 }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {per_restaurant.map((r) => (
              <TableRow key={r.id} hover>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Avatar src={r.logo_url} sx={{ width: 32, height: 32, bgcolor: 'primary.light' }}>
                      {r.name?.[0]}
                    </Avatar>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
                      {r.owner_name && (
                        <Typography variant="caption" color="text.secondary">{r.owner_name}</Typography>
                      )}
                    </Box>
                  </Box>
                </TableCell>
                <TableCell>
                  <Chip
                    label={r.is_active ? 'Active' : 'Inactive'}
                    size="small"
                    color={r.is_active ? 'success' : 'default'}
                  />
                </TableCell>
                <TableCell>{expiryChip(r.sub_expires)}</TableCell>
                <TableCell>₹{fmt(r.today_revenue)}</TableCell>
                <TableCell>₹{fmt(r.total_revenue)}</TableCell>
                <TableCell>{r.total_bills}</TableCell>
                <TableCell>
                  {parseInt(r.active_orders) > 0
                    ? <Chip label={r.active_orders} size="small" color="warning" />
                    : 0}
                </TableCell>
                <TableCell>{r.user_count}</TableCell>
              </TableRow>
            ))}
            {per_restaurant.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  No restaurants yet. Create one from the Restaurants page.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
