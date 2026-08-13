import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, CardContent, Typography, Grid, Button,
  TextField, Tab, Tabs, CircularProgress, Divider
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import ReactApexChart from 'react-apexcharts';
import api from '../services/api';
import dayjs from 'dayjs';

const fmt = (n) => parseFloat(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export default function Reports() {
  const [tab,     setTab]     = useState('sales');
  const [from,    setFrom]    = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
  const [to,      setTo]      = useState(dayjs().format('YYYY-MM-DD'));
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const { data: d } = await api.get(`/reports/${tab}?from=${from}&to=${to}`);
      setData(d);
    } catch { /* handled by api interceptor toast */ } finally {
      setLoading(false);
    }
  }, [tab, from, to]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  const exportFile = async (type) => {
    const url = `/api/v1/reports/export/${type}?from=${from}&to=${to}`;
    window.open(url, '_blank');
  };

  // ── Chart configs ─────────────────────────────────────────────────────────
  const salesChart = data && tab === 'sales' ? {
    options: {
      chart: { type: 'area', toolbar: { show: false } },
      xaxis: { categories: data.map(r => r.date) },
      yaxis: { labels: { formatter: v => `₹${v.toLocaleString('en-IN')}` } },
      colors: ['#1976d2'],
      stroke: { curve: 'smooth' },
      fill:   { type: 'gradient' },
      dataLabels: { enabled: false },
      tooltip:    { y: { formatter: v => `₹${v.toLocaleString('en-IN')}` } },
    },
    series: [{ name: 'Revenue', data: data.map(r => parseFloat(r.total_revenue || 0).toFixed(2)) }]
  } : null;

  const paymentChart = data && tab === 'payments' ? {
    options: {
      chart: { type: 'pie' },
      labels: data.map(r => (r.method || 'unknown').toUpperCase()),
      colors: ['#1976d2','#f50057','#ff9800','#4caf50'],
      legend: { position: 'bottom' },
      tooltip: { y: { formatter: v => `₹${parseFloat(v).toLocaleString('en-IN')}` } },
    },
    series: data.map(r => parseFloat(r.total_amount || 0))
  } : null;

  const hourlyChart = data && tab === 'hourly' ? {
    options: {
      chart: { type: 'bar', toolbar: { show: false } },
      xaxis: { categories: data.map(r => `${String(r.hour).padStart(2,'0')}:00`) },
      colors: ['#ff9800'],
      dataLabels: { enabled: false },
    },
    series: [{ name: 'Revenue', data: data.map(r => parseFloat(r.revenue || 0).toFixed(2)) }]
  } : null;

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
        <Typography variant="h5" fontWeight={700}>Reports</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <TextField size="small" type="date" label="From" InputLabelProps={{ shrink: true }}
            value={from} onChange={e => setFrom(e.target.value)} />
          <TextField size="small" type="date" label="To" InputLabelProps={{ shrink: true }}
            value={to} onChange={e => setTo(e.target.value)} />
          <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => exportFile('excel')}>Excel</Button>
          <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => exportFile('pdf')}>PDF</Button>
        </Box>
      </Box>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3 }} variant="scrollable">
        {[['sales','Daily Sales'],['items','Item-wise'],['payments','Payments'],['tax','Tax'],['staff','Staff'],['hourly','Hourly']].map(([v,l]) => (
          <Tab key={v} value={v} label={l} />
        ))}
      </Tabs>

      {loading
        ? <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
        : (
          <Card>
            <CardContent>
              {/* Daily Sales */}
              {tab === 'sales' && salesChart && data.length > 0 && (
                <>
                  <Grid container spacing={2} mb={3}>
                    {[
                      ['Total Bills', data.reduce((s, r) => s + parseInt(r.bill_count || 0), 0)],
                      ['Revenue', `₹${fmt(data.reduce((s, r) => s + parseFloat(r.total_revenue || 0), 0))}`],
                      ['Tax Collected', `₹${fmt(data.reduce((s, r) => s + parseFloat(r.total_tax || 0), 0))}`],
                      ['Discounts given', `₹${fmt(data.reduce((s, r) => s + parseFloat(r.total_discount || 0), 0))}`],
                    ].map(([label, value]) => (
                      <Grid item xs={6} md={3} key={label}>
                        <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'primary.light', borderRadius: 2 }}>
                          <Typography variant="h6" fontWeight={700} color="primary.contrastText">{value}</Typography>
                          <Typography variant="caption" color="primary.contrastText">{label}</Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                  <ReactApexChart options={salesChart.options} series={salesChart.series} type="area" height={300} />
                </>
              )}

              {/* Item-wise */}
              {tab === 'items' && Array.isArray(data) && (
                <Box sx={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                        {['Item Name','Qty Sold','Revenue','Tax Collected'].map(h => (
                          <th key={h} style={{ textAlign: 'left', padding: '8px', fontWeight: 600 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                          <td style={{ padding: '8px' }}>{r.name}</td>
                          <td style={{ padding: '8px' }}>{r.qty_sold}</td>
                          <td style={{ padding: '8px' }}>₹{fmt(r.revenue)}</td>
                          <td style={{ padding: '8px' }}>₹{fmt(r.tax_collected)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Box>
              )}

              {/* Payments */}
              {tab === 'payments' && paymentChart && data.length > 0 && (
                <Grid container spacing={3} alignItems="center">
                  <Grid item xs={12} md={5}>
                    <ReactApexChart options={paymentChart.options} series={paymentChart.series} type="pie" height={280} />
                  </Grid>
                  <Grid item xs={12} md={7}>
                    {data.map((r, i) => (
                      <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                        <Typography variant="body2">{(r.method || 'Unknown').toUpperCase()}</Typography>
                        <Typography variant="body2" fontWeight={600}>₹{fmt(r.total_amount)} ({r.txn_count} txns)</Typography>
                      </Box>
                    ))}
                  </Grid>
                </Grid>
              )}

              {/* Tax */}
              {tab === 'tax' && Array.isArray(data) && (
                <Box sx={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                        {['Tax Rate','Taxable Amount','Tax Collected'].map(h => (
                          <th key={h} style={{ textAlign: 'left', padding: '8px', fontWeight: 600 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                          <td style={{ padding: '8px' }}>{r.tax_rate}%</td>
                          <td style={{ padding: '8px' }}>₹{fmt(r.taxable_amount)}</td>
                          <td style={{ padding: '8px' }}>₹{fmt(r.tax_collected)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Box>
              )}

              {/* Staff */}
              {tab === 'staff' && Array.isArray(data) && (
                <Box sx={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e0e0e0' }}>
                        {['Name','Role','Bills Handled','Revenue','Orders Created'].map(h => (
                          <th key={h} style={{ textAlign: 'left', padding: '8px', fontWeight: 600 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                          <td style={{ padding: '8px' }}>{r.name}</td>
                          <td style={{ padding: '8px' }}>{r.role}</td>
                          <td style={{ padding: '8px' }}>{r.bills_handled}</td>
                          <td style={{ padding: '8px' }}>₹{fmt(r.revenue_handled)}</td>
                          <td style={{ padding: '8px' }}>{r.orders_created}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Box>
              )}

              {/* Hourly */}
              {tab === 'hourly' && hourlyChart && (
                <ReactApexChart options={hourlyChart.options} series={hourlyChart.series} type="bar" height={300} />
              )}

              {(!data || (Array.isArray(data) && data.length === 0)) && !loading && (
                <Typography align="center" color="text.secondary" py={6}>
                  No data for selected period
                </Typography>
              )}
            </CardContent>
          </Card>
        )
      }
    </Box>
  );
}
