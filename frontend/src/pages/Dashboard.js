import React, { useEffect, useState } from 'react';
import {
  Grid, Card, CardContent, Typography, Box, CircularProgress,
  List, ListItem, ListItemText, Chip, Divider
} from '@mui/material';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import ReceiptIcon    from '@mui/icons-material/Receipt';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import ReactApexChart from 'react-apexcharts';
import api from '../services/api';
import { onSocketEvent } from '../services/socketService';

const StatCard = ({ title, value, icon, color }) => (
  <Card>
    <CardContent>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary">{title}</Typography>
          <Typography variant="h5" fontWeight={700} mt={0.5}>{value}</Typography>
        </Box>
        <Box sx={{ bgcolor: `${color}.light`, p: 1.5, borderRadius: '50%', display: 'flex' }}>
          {React.cloneElement(icon, { sx: { color: `${color}.main`, fontSize: 28 } })}
        </Box>
      </Box>
    </CardContent>
  </Card>
);

const fmt = (n) => parseFloat(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export default function Dashboard() {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = async () => {
    try {
      const { data: d } = await api.get('/reports/dashboard');
      setData(d);
    } catch {
      // user may not have access to full reports; show empty dashboard
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
    const unsubBill  = onSocketEvent('bill:closed',  fetchDashboard);
    const unsubOrder = onSocketEvent('order:created', fetchDashboard);
    return () => { unsubBill(); unsubOrder(); };
  }, []);

  if (loading) return <Box display="flex" justifyContent="center" mt={8}><CircularProgress /></Box>;
  if (!data)   return (
    <Box display="flex" justifyContent="center" alignItems="center" mt={8} flexDirection="column" gap={2}>
      <Typography variant="h6" color="text.secondary">Welcome!</Typography>
      <Typography variant="body2" color="text.secondary">Dashboard stats are not available for your role.</Typography>
    </Box>
  );

  const { summary, orderStatus, topItems, recentBills } = data;

  const chartOptions = {
    chart: { type: 'bar', toolbar: { show: false } },
    xaxis: { categories: topItems.map(i => i.name.length > 15 ? i.name.slice(0, 15) + '…' : i.name) },
    colors: ['#1976d2'],
    plotOptions: { bar: { borderRadius: 4, horizontal: true } },
    dataLabels: { enabled: false },
  };
  const chartSeries = [{ name: 'Qty Sold', data: topItems.map(i => parseInt(i.sold_qty)) }];

  const orderStatusMap = Object.fromEntries((orderStatus || []).map(s => [s.status, s.count]));

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} mb={3}>Dashboard</Typography>

      <Grid container spacing={3} mb={3}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Today's Revenue" value={`₹${fmt(summary?.today_revenue)}`}
            icon={<TrendingUpIcon />} color="primary" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Total Revenue" value={`₹${fmt(summary?.total_revenue)}`}
            icon={<TrendingUpIcon />} color="success" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard title="Total Bills" value={summary?.total_bills || 0}
            icon={<ReceiptIcon />} color="info" />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Active Orders"
            value={(parseInt(orderStatusMap.pending || 0) + parseInt(orderStatusMap.in_progress || 0))}
            icon={<ShoppingCartIcon />} color="warning"
          />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        {/* Top Items Chart */}
        <Grid item xs={12} md={7}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={2}>Top Items Today</Typography>
              {topItems.length > 0
                ? <ReactApexChart options={chartOptions} series={chartSeries} type="bar" height={220} />
                : <Typography color="text.secondary" align="center" py={4}>No sales today</Typography>
              }
            </CardContent>
          </Card>
        </Grid>

        {/* Recent Bills */}
        <Grid item xs={12} md={5}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={1}>Recent Bills</Typography>
              <List dense>
                {recentBills.map((b, i) => (
                  <React.Fragment key={b.id}>
                    {i > 0 && <Divider />}
                    <ListItem>
                      <ListItemText
                        primary={`Bill #${b.bill_number}`}
                        secondary={new Date(b.created_at).toLocaleTimeString()}
                      />
                      <Chip
                        label={`₹${fmt(b.total_amount)}`}
                        color={b.status === 'paid' ? 'success' : 'default'}
                        size="small"
                      />
                    </ListItem>
                  </React.Fragment>
                ))}
                {recentBills.length === 0 && (
                  <Typography color="text.secondary" align="center" py={3}>No bills yet</Typography>
                )}
              </List>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
