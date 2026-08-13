import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Grid, Card, CardContent, Typography, Button, TextField,
  List, ListItem, ListItemText, ListItemSecondaryAction, IconButton,
  Divider, Chip, Select, MenuItem, FormControl, InputLabel,
  Dialog, DialogTitle, DialogContent, DialogActions, CircularProgress,
  Badge, Tooltip, Paper, Stack
} from '@mui/material';
import AddIcon          from '@mui/icons-material/Add';
import RemoveIcon       from '@mui/icons-material/Remove';
import DeleteIcon       from '@mui/icons-material/Delete';
import PrintIcon        from '@mui/icons-material/Print';
import CheckCircleIcon  from '@mui/icons-material/CheckCircle';
import TableBarIcon     from '@mui/icons-material/TableBar';
import RefreshIcon      from '@mui/icons-material/Refresh';
import api from '../services/api';
import toast from 'react-hot-toast';
import { onSocketEvent } from '../services/socketService';

const fmt = (n) => parseFloat(n || 0).toFixed(2);

export default function Billing() {
  const [menuItems,      setMenuItems]    = useState([]);
  const [categories,     setCategories]   = useState([]);
  const [tableOrders,    setTableOrders]  = useState([]);   // orders ready for billing
  const [cart,           setCart]         = useState([]);
  const [linkedOrder,    setLinkedOrder]  = useState(null); // order_id linked to current bill
  const [linkedTable,    setLinkedTable]  = useState(null); // table info
  const [discountPct,    setDiscountPct]  = useState(0);
  const [payMethod,      setPayMethod]    = useState('cash');
  const [loading,        setLoading]      = useState(false);
  const [activeBill,     setActiveBill]   = useState(null);
  const [payDialog,      setPayDialog]    = useState(false);
  const [filterCat,      setFilterCat]    = useState('all');
  const [search,         setSearch]       = useState('');
  const [popularOrder,   setPopularOrder]  = useState({});  // { menu_item_id: rank }

  const fetchMenu = useCallback(async () => {
    const [menuRes, catRes, popRes] = await Promise.all([
      api.get('/menu?available=true'),
      api.get('/menu/categories'),
      api.get('/menu/popular').catch(() => ({ data: [] })),
    ]);
    setMenuItems(menuRes.data);
    setCategories(catRes.data);
    // Build a rank map: lower rank = more popular
    const rankMap = {};
    popRes.data.forEach((p, idx) => { rankMap[p.menu_item_id] = idx; });
    setPopularOrder(rankMap);
  }, []);

  const fetchTableOrders = useCallback(async () => {
    try {
      const { data } = await api.get('/orders/ready-for-billing');
      setTableOrders(data);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchMenu();
    fetchTableOrders();
  }, [fetchMenu, fetchTableOrders]);

  // Refresh table orders on socket events
  useEffect(() => {
    const u1 = onSocketEvent('order:created',   fetchTableOrders);
    const u2 = onSocketEvent('order:status',    fetchTableOrders);
    const u3 = onSocketEvent('bill:closed',     fetchTableOrders);
    return () => { u1(); u2(); u3(); };
  }, [fetchTableOrders]);

  // ── Group orders by table for the banner ────────────────────────────────
  const tableGroups = React.useMemo(() => {
    const groups = {};
    for (const order of tableOrders) {
      const key = order.table_id || `takeaway-${order.id}`;
      if (!groups[key]) groups[key] = { table_id: order.table_id, table_number: order.table_number, orders: [] };
      groups[key].orders.push(order);
    }
    return Object.values(groups);
  }, [tableOrders]);

  // ── Load all orders for a table group into the billing cart ────────────────
  const loadTableGroup = (group) => {
    if (cart.length > 0 && !window.confirm('Replace current cart with these orders?')) return;
    // Merge items across all orders, combining duplicates
    const merged = {};
    for (const order of group.orders) {
      for (const i of order.items) {
        const key = i.menu_item_id || i.id;
        if (merged[key]) {
          merged[key].quantity += i.quantity;
        } else {
          merged[key] = {
            item: { id: key, name: i.name, price: i.price, tax_rate: i.tax_rate || 0, is_veg: true },
            quantity: i.quantity,
          };
        }
      }
    }
    setCart(Object.values(merged));
    // Link to the first order's id; all orders for this table get covered in one bill
    setLinkedOrder(group.orders.map(o => o.id));
    setLinkedTable(group.table_number ? { id: group.table_id, number: group.table_number } : null);
    setDiscountPct(0);
    setActiveBill(null);
    const label = group.table_number ? `Table ${group.table_number}` : 'Takeaway';
    const totalItems = Object.values(merged).reduce((s, e) => s + e.quantity, 0);
    toast.success(`${label} — ${group.orders.length} order${group.orders.length > 1 ? 's' : ''}, ${totalItems} item${totalItems !== 1 ? 's' : ''} loaded`);
  };

  // Keep backward-compat helper for single order load (takeaway orders)
  const loadOrder = (order) => loadTableGroup({ table_id: order.table_id, table_number: order.table_number, orders: [order] });

  const addToCart = (item) => {
    setCart(prev => {
      const existing = prev.find(c => c.item.id === item.id);
      if (existing) return prev.map(c => c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c);
      return [...prev, { item, quantity: 1 }];
    });
  };

  const updateQty = (id, delta) => {
    setCart(prev => prev
      .map(c => c.item.id === id ? { ...c, quantity: c.quantity + delta } : c)
      .filter(c => c.quantity > 0)
    );
  };

  const clearCart = () => {
    setCart([]); setDiscountPct(0);
    setLinkedOrder(null); setLinkedTable(null);
    setActiveBill(null);
  };

  // ── Totals ─────────────────────────────────────────────────────────────────
  const subtotal = cart.reduce((s, c) => s + parseFloat(c.item.price) * c.quantity, 0);
  const taxTotal  = cart.reduce((s, c) => s + parseFloat(c.item.price) * c.quantity * (parseFloat(c.item.tax_rate || 0) / 100), 0);
  const discount  = subtotal * (parseFloat(discountPct || 0) / 100);
  const total     = subtotal + taxTotal - discount;

  // ── Create Bill & Record Payment ───────────────────────────────────────────
  const handleCheckout = async () => {
    if (!cart.length) return toast.error('Cart is empty');
    setLoading(true);
    try {
      const items = cart.map(c => ({
        menu_item_id: c.item.id,
        name:         c.item.name,
        price:        c.item.price,
        tax_rate:     c.item.tax_rate,
        quantity:     c.quantity,
      }));
      const { data: bill } = await api.post('/billing', {
        items,
        order_id:     Array.isArray(linkedOrder) ? linkedOrder[0] : (linkedOrder || undefined),
        order_ids:    Array.isArray(linkedOrder) ? linkedOrder : (linkedOrder ? [linkedOrder] : undefined),
        discount_pct: discountPct,
        platform:    'website',
      });
      setActiveBill(bill);
      setPayDialog(true);
    } catch {
      /* error toasted by interceptor */
    } finally {
      setLoading(false);
    }
  };

  const handlePayment = async () => {
    setLoading(true);
    try {
      await api.post(`/billing/${activeBill.id}/payments`, { method: payMethod, amount: total });
      await api.post(`/billing/${activeBill.id}/close`);
      toast.success(`Bill #${activeBill.bill_number} paid!${linkedTable ? ` Table ${linkedTable.number} is now free.` : ''}`);
      clearCart();
      setPayDialog(false);
      fetchTableOrders();   // refresh pending table orders
    } catch {
      /* error toasted */
    } finally {
      setLoading(false);
    }
  };

  const filtered = menuItems
    .filter(m => filterCat === 'all' || m.category_id === filterCat)
    .filter(m => m.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      const ra = popularOrder[a.id] ?? Number.MAX_SAFE_INTEGER;
      const rb = popularOrder[b.id] ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} mb={2}>Billing</Typography>

      {/* ── Table Orders Banner ─────────────────────────────────────────── */}
      {tableOrders.length > 0 && (
        <Paper variant="outlined" sx={{ mb: 2, p: 1.5, borderColor: 'primary.light', bgcolor: '#f0f7ff' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <TableBarIcon color="primary" fontSize="small" />
              <Typography variant="subtitle2" fontWeight={700}>
                Pending Table Orders ({tableGroups.length} table{tableGroups.length !== 1 ? 's' : ''})
              </Typography>
            </Box>
            <Tooltip title="Refresh"><IconButton size="small" onClick={fetchTableOrders}><RefreshIcon fontSize="small" /></IconButton></Tooltip>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {tableGroups.map(group => {
              const isActive = Array.isArray(linkedOrder)
                ? group.orders.some(o => linkedOrder.includes(o.id))
                : group.orders.some(o => o.id === linkedOrder);
              const totalItems = group.orders.reduce((s, o) => s + o.items.length, 0);
              const label = group.table_number
                ? `Table ${group.table_number}`
                : `Takeaway #${group.orders[0]?.order_number}`;
              return (
                <Chip
                  key={group.table_id || group.orders[0]?.id}
                  icon={<TableBarIcon />}
                  label={`${label} · ${group.orders.length} order${group.orders.length !== 1 ? 's' : ''} · ${totalItems} item${totalItems !== 1 ? 's' : ''}`}
                  color={isActive ? 'primary' : 'default'}
                  variant={isActive ? 'filled' : 'outlined'}
                  onClick={() => loadTableGroup(group)}
                  sx={{ cursor: 'pointer', fontWeight: isActive ? 700 : 400 }}
                />
              );
            })}
          </Stack>
        </Paper>
      )}

      <Grid container spacing={2}>

        {/* ── Menu Panel ── */}
        <Grid item xs={12} md={7}>
          <Card sx={{ mb: 2 }}>
            <CardContent sx={{ pb: '8px !important' }}>
              <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <TextField
                  size="small" placeholder="Search items…" value={search}
                  onChange={e => setSearch(e.target.value)} sx={{ flex: 1, minWidth: 180 }}
                />
                <FormControl size="small" sx={{ minWidth: 150 }}>
                  <InputLabel>Category</InputLabel>
                  <Select value={filterCat} label="Category" onChange={e => setFilterCat(e.target.value)}>
                    <MenuItem value="all">All</MenuItem>
                    {categories.map(c => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
                  </Select>
                </FormControl>
              </Box>
            </CardContent>
          </Card>
          <Grid container spacing={1}>
            {filtered.map(item => (
              <Grid item xs={6} sm={4} key={item.id}>
                <Card
                  sx={{ cursor: 'pointer', '&:hover': { boxShadow: 4 }, transition: 'box-shadow .2s' }}
                  onClick={() => addToCart(item)}
                >
                  <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>
                    {/* Left: text content 60% */}
                    <Box sx={{ flex: 1, p: '12px', minWidth: 0 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                        <Typography variant="caption" color={item.is_veg ? 'success.main' : 'error.main'} fontWeight={700}>
                          {item.is_veg ? '🟢' : '🔴'}
                        </Typography>
                        {item.tax_rate > 0 && <Chip label={`+${item.tax_rate}%`} size="small" variant="outlined" sx={{ fontSize: 10 }} />}
                      </Box>
                      <Typography variant="body2" fontWeight={600} noWrap>{item.name}</Typography>
                      <Typography variant="body2" color="primary.main" fontWeight={700}>₹{fmt(item.price)}</Typography>
                    </Box>
                    {/* Right: square image 40% */}
                    <Box sx={{ width: '40%', aspectRatio: '1', flexShrink: 0, overflow: 'hidden',
                                bgcolor: 'grey.100', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {item.image_url ? (
                        <Box
                          component="img"
                          src={`http://localhost:5000${item.image_url}`}
                          alt={item.name}
                          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          onError={e => { e.target.style.display = 'none'; }}
                        />
                      ) : (
                        <Typography variant="h6" color="text.disabled">{item.name.charAt(0).toUpperCase()}</Typography>
                      )}
                    </Box>
                  </Box>
                </Card>
              </Grid>
            ))}
            {filtered.length === 0 && (
              <Grid item xs={12}>
                <Typography align="center" color="text.secondary" py={4}>No items found</Typography>
              </Grid>
            )}
          </Grid>
        </Grid>

        {/* ── Bill Panel ── */}
        <Grid item xs={12} md={5}>
          <Card sx={{ position: 'sticky', top: 80 }}>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6">
                  Current Bill
                  {linkedTable && (
                    <Chip label={`Table ${linkedTable.number}`} size="small" color="primary" sx={{ ml: 1 }} />
                  )}
                </Typography>
              </Box>

              {cart.length === 0
                ? <Typography color="text.secondary" align="center" py={4}>
                    Add items from the menu<br/>or click a pending table order above
                  </Typography>
                : (
                  <List dense disablePadding>
                    {cart.map(({ item, quantity }) => (
                      <React.Fragment key={item.id}>
                        <ListItem disableGutters>
                          <ListItemText
                            primary={item.name}
                            secondary={`₹${fmt(item.price)} × ${quantity} = ₹${fmt(item.price * quantity)}`}
                          />
                          <ListItemSecondaryAction>
                            <IconButton size="small" onClick={() => updateQty(item.id, -1)}><RemoveIcon fontSize="small" /></IconButton>
                            <Typography component="span" sx={{ mx: 0.5 }}>{quantity}</Typography>
                            <IconButton size="small" onClick={() => updateQty(item.id, 1)}><AddIcon fontSize="small" /></IconButton>
                            <IconButton size="small" color="error" onClick={() => setCart(c => c.filter(x => x.item.id !== item.id))}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </ListItemSecondaryAction>
                        </ListItem>
                        <Divider />
                      </React.Fragment>
                    ))}
                  </List>
                )
              }

              {cart.length > 0 && (
                <Box mt={2}>
                  <TextField
                    size="small" fullWidth label="Discount %" type="number"
                    inputProps={{ min: 0, max: 100 }}
                    value={discountPct}
                    onChange={e => setDiscountPct(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                    sx={{ mb: 2 }}
                  />
                  <Box sx={{ bgcolor: 'grey.50', borderRadius: 1, p: 1.5 }}>
                    {[['Subtotal', subtotal], ['Tax', taxTotal], ['Discount', -discount]].map(([l, v]) => (
                      <Box key={l} sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography variant="body2" color="text.secondary">{l}</Typography>
                        <Typography variant="body2">₹{fmt(Math.abs(v))}</Typography>
                      </Box>
                    ))}
                    <Divider sx={{ my: 1 }} />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography fontWeight={700}>Total</Typography>
                      <Typography fontWeight={700} color="primary.main">₹{fmt(total)}</Typography>
                    </Box>
                  </Box>
                  <Button
                    fullWidth variant="contained" size="large" sx={{ mt: 2 }}
                    onClick={handleCheckout} disabled={loading}
                    startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <CheckCircleIcon />}
                  >
                    Checkout
                  </Button>
                  <Button fullWidth variant="outlined" color="error" sx={{ mt: 1 }} onClick={clearCart}>
                    Clear Bill
                  </Button>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* ── Payment Dialog ── */}
      <Dialog open={payDialog} maxWidth="xs" fullWidth>
        <DialogTitle>
          Record Payment
          {linkedTable && <Chip label={`Table ${linkedTable.number}`} size="small" color="primary" sx={{ ml: 1 }} />}
        </DialogTitle>
        <DialogContent>
          <Typography mb={2}>Bill #{activeBill?.bill_number} · Total: <b>₹{fmt(total)}</b></Typography>
          <FormControl fullWidth>
            <InputLabel>Payment Method</InputLabel>
            <Select value={payMethod} label="Payment Method" onChange={e => setPayMethod(e.target.value)}>
              {['cash','card','upi','wallet'].map(m => (
                <MenuItem key={m} value={m}>{m.toUpperCase()}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPayDialog(false)}>Cancel</Button>
          <Button
            variant="contained" onClick={handlePayment} disabled={loading}
            startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <PrintIcon />}
          >
            Confirm & Pay
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

