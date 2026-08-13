import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, CardContent, Typography, Chip, Grid, Button,
  Tab, Tabs, CircularProgress, Divider, IconButton, Tooltip,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, FormControl, InputLabel, Select, MenuItem,
  Badge, Stack, InputAdornment, Avatar
} from '@mui/material';
import CheckIcon       from '@mui/icons-material/Check';
import SendIcon        from '@mui/icons-material/Send';
import CancelIcon      from '@mui/icons-material/Cancel';
import AddIcon         from '@mui/icons-material/Add';
import RemoveIcon      from '@mui/icons-material/Remove';
import SearchIcon      from '@mui/icons-material/Search';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import api from '../services/api';
import { onSocketEvent } from '../services/socketService';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  pending:     'warning',
  in_progress: 'info',
  ready:       'success',
  served:      'default',
  cancelled:   'error',
};

// ── New Order Dialog ───────────────────────────────────────────────────────────
function NewOrderDialog({ open, onClose, onCreated }) {
  const [menuItems,   setMenuItems]   = useState([]);
  const [tables,      setTables]      = useState([]);
  const [inventory,   setInventory]   = useState([]);   // stock report for availability check
  const [cart,        setCart]        = useState([]);   // { item, quantity }
  const [tableId,     setTableId]     = useState('');
  const [notes,       setNotes]       = useState('');
  const [search,      setSearch]      = useState('');
  const [loading,     setLoading]     = useState(false);
  const [fetching,    setFetching]    = useState(true);

  useEffect(() => {
    if (!open) return;
    setCart([]); setTableId(''); setNotes(''); setSearch('');
    setFetching(true);
    Promise.all([
      api.get('/menu'),
      api.get('/tables'),
      api.get('/inventory/report'),
    ]).then(([m, t, inv]) => {
      setMenuItems(m.data);
      setTables(t.data); // show ALL tables — same table can have multiple orders
      setInventory(inv.data.items || []);
    }).catch(() => toast.error('Failed to load menu'))
      .finally(() => setFetching(false));
  }, [open]);

  // Build a set of menu_item_ids that are available in non-expired stock
  const stockAvailableIds = new Set(
    inventory
      .filter(i => i.menu_item_id && i.expiry_status !== 'expired' && parseFloat(i.quantity) > 0)
      .map(i => i.menu_item_id)
  );

  // Items that either have linked stock (available, not expired) OR have no stock entry at all
  // (inventory not yet tracked → still orderable)
  const linkedItemIds = new Set(inventory.filter(i => i.menu_item_id).map(i => i.menu_item_id));

  const availableItems = menuItems.filter(item =>
    item.is_available &&
    (!linkedItemIds.has(item.id) || stockAvailableIds.has(item.id))
  );

  const filtered = availableItems.filter(i =>
    i.name.toLowerCase().includes(search.toLowerCase())
  );

  const cartQty = (itemId) => cart.find(c => c.item.id === itemId)?.quantity || 0;

  const addToCart = (item) => {
    setCart(prev => {
      const existing = prev.find(c => c.item.id === item.id);
      if (existing) return prev.map(c => c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c);
      return [...prev, { item, quantity: 1 }];
    });
  };

  const removeFromCart = (item) => {
    setCart(prev => {
      const existing = prev.find(c => c.item.id === item.id);
      if (!existing) return prev;
      if (existing.quantity <= 1) return prev.filter(c => c.item.id !== item.id);
      return prev.map(c => c.item.id === item.id ? { ...c, quantity: c.quantity - 1 } : c);
    });
  };

  const cartTotal = cart.reduce((sum, c) => sum + parseFloat(c.item.price) * c.quantity, 0);
  const totalItems = cart.reduce((sum, c) => sum + c.quantity, 0);

  const handlePlace = async () => {
    if (!cart.length) return toast.error('Add at least one item');
    setLoading(true);
    try {
      await api.post('/orders', {
        table_id: tableId || undefined,
        notes:    notes   || undefined,
        items: cart.map(c => ({
          menu_item_id: c.item.id,
          quantity:     c.quantity,
        })),
      });
      toast.success('Order placed!');
      onCreated();
      onClose();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to place order');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        New Order
        <Badge badgeContent={totalItems} color="primary" showZero={false}>
          <ShoppingCartIcon />
        </Badge>
      </DialogTitle>
      <Divider />
      <DialogContent sx={{ p: 0, display: 'flex', height: 520 }}>
        {/* Left — menu items */}
        <Box sx={{ flex: 1, overflowY: 'auto', p: 2, borderRight: '1px solid #eee' }}>
          <TextField
            fullWidth size="small" placeholder="Search items…"
            value={search} onChange={e => setSearch(e.target.value)}
            sx={{ mb: 2 }}
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          />
          {fetching ? (
            <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
          ) : filtered.length === 0 ? (
            <Typography color="text.secondary" align="center" mt={4}>No available items</Typography>
          ) : (
            filtered.map(item => {
              const qty = cartQty(item.id);
              const inStock = stockAvailableIds.has(item.id);
              return (
                <Box key={item.id} sx={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  p: 1.5, mb: 1, borderRadius: 2, border: '1px solid #eee',
                  bgcolor: qty > 0 ? '#e8f4fd' : 'white',
                }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography fontWeight={600} fontSize={14}>{item.name}</Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="body2" color="primary">₹{parseFloat(item.price).toFixed(2)}</Typography>
                      {item.is_veg !== undefined && (
                        <Chip label={item.is_veg ? 'Veg' : 'Non-Veg'} size="small"
                          color={item.is_veg ? 'success' : 'error'} variant="outlined" sx={{ height: 18, fontSize: 10 }} />
                      )}
                      {linkedItemIds.has(item.id) && (
                        <Chip label="In Stock" size="small" color="success" sx={{ height: 18, fontSize: 10 }} />
                      )}
                    </Stack>
                  </Box>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    {qty > 0 && (
                      <IconButton size="small" onClick={() => removeFromCart(item)}
                        sx={{ bgcolor: '#f0f0f0' }}><RemoveIcon fontSize="small" /></IconButton>
                    )}
                    {qty > 0 && (
                      <Typography fontWeight={700} minWidth={24} textAlign="center">{qty}</Typography>
                    )}
                    <IconButton size="small" color="primary" onClick={() => addToCart(item)}
                      sx={{ bgcolor: '#e3f2fd' }}><AddIcon fontSize="small" /></IconButton>
                  </Stack>
                </Box>
              );
            })
          )}
        </Box>

        {/* Right — cart + options */}
        <Box sx={{ width: 260, p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Table (optional)</InputLabel>
            <Select value={tableId} label="Table (optional)" onChange={e => setTableId(e.target.value)}>
              <MenuItem value="">— No table (Takeaway) —</MenuItem>
              {tables.map(t => (
                <MenuItem key={t.id} value={t.id}>
                  {t.table_number} {t.floor ? `· ${t.floor}` : ''}
                  {t.status === 'occupied' ? ' 🔴' : t.status === 'reserved' ? ' 🟡' : ' 🟢'}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField size="small" label="Notes" multiline rows={2} fullWidth
            value={notes} onChange={e => setNotes(e.target.value)} />

          <Divider />

          <Typography variant="subtitle2" fontWeight={700}>Cart</Typography>
          <Box sx={{ flex: 1, overflowY: 'auto' }}>
            {cart.length === 0 ? (
              <Typography variant="body2" color="text.secondary" align="center" mt={2}>
                No items added yet
              </Typography>
            ) : (
              cart.map(c => (
                <Box key={c.item.id} sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="body2" sx={{ flex: 1 }} noWrap>{c.quantity}× {c.item.name}</Typography>
                  <Typography variant="body2" fontWeight={600}>
                    ₹{(parseFloat(c.item.price) * c.quantity).toFixed(2)}
                  </Typography>
                </Box>
              ))
            )}
          </Box>

          {cart.length > 0 && (
            <>
              <Divider />
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography fontWeight={700}>Total</Typography>
                <Typography fontWeight={700} color="primary">₹{cartTotal.toFixed(2)}</Typography>
              </Box>
            </>
          )}
        </Box>
      </DialogContent>
      <Divider />
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handlePlace} disabled={loading || !cart.length}>
          {loading ? 'Placing…' : `Place Order (${totalItems} item${totalItems !== 1 ? 's' : ''})`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Orders Page ────────────────────────────────────────────────────────────────
export default function Orders() {
  const [orders,     setOrders]     = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [activeTab,  setActiveTab]  = useState('pending');
  const [newOrderOpen, setNewOrderOpen] = useState(false);

  const fetchOrders = useCallback(async () => {
    try {
      const { data } = await api.get(`/orders?status=${activeTab}`);
      setOrders(data);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  useEffect(() => {
    const unsub1 = onSocketEvent('order:created', fetchOrders);
    const unsub2 = onSocketEvent('order:status',  fetchOrders);
    const unsub3 = onSocketEvent('kot:new',        fetchOrders);
    return () => { unsub1(); unsub2(); unsub3(); };
  }, [fetchOrders]);

  const sendKot = async (orderId) => {
    try {
      await api.post('/kot', { order_id: orderId });
      toast.success('KOT sent to kitchen');
      fetchOrders();
    } catch { /* toasted */ }
  };

  const updateStatus = async (orderId, status) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      fetchOrders();
    } catch { /* toasted */ }
  };

  const tabs = ['pending', 'in_progress', 'ready', 'served', 'cancelled'];

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>Orders</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNewOrderOpen(true)}>
          New Order
        </Button>
      </Box>

      <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)} variant="scrollable" sx={{ mb: 3 }}>
        {tabs.map(t => (
          <Tab key={t} label={t.replace('_', ' ').toUpperCase()} value={t} />
        ))}
      </Tabs>

      {loading
        ? <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
        : (
          <Grid container spacing={2}>
            {orders.map(order => (
              <Grid item xs={12} sm={6} md={4} key={order.id}>
                <Card>
                  <CardContent>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                      <Typography fontWeight={700}>Order #{order.order_number}</Typography>
                      <Chip label={order.status.replace('_',' ')} color={STATUS_COLORS[order.status]} size="small" />
                    </Box>
                    {order.table_number && (
                      <Typography variant="body2" color="text.secondary" mb={1}>
                        Table: {order.table_number}
                      </Typography>
                    )}
                    {!order.table_number && (
                      <Typography variant="body2" color="text.secondary" mb={1}>Takeaway</Typography>
                    )}
                    <Typography variant="caption" color="text.secondary">
                      {new Date(order.created_at).toLocaleTimeString()}
                    </Typography>
                    <Divider sx={{ my: 1 }} />
                    {(order.items || []).filter(Boolean).map((item, i) => (
                      <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography variant="body2">
                          {item.quantity}× {item.name}
                          {item.is_served && <Chip label="Served" size="small" color="success" sx={{ ml: 1, height: 16, fontSize: 10 }} />}
                        </Typography>
                      </Box>
                    ))}
                    {order.notes && (
                      <Typography variant="caption" color="text.secondary" mt={1} display="block">
                        Note: {order.notes}
                      </Typography>
                    )}
                    <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap' }}>
                      {order.status === 'pending' && (
                        <Button size="small" variant="outlined" startIcon={<SendIcon />}
                          onClick={() => sendKot(order.id)}>
                          Send KOT
                        </Button>
                      )}
                      {order.status === 'in_progress' && (
                        <Button size="small" variant="contained" color="success" startIcon={<CheckIcon />}
                          onClick={() => updateStatus(order.id, 'ready')}>
                          Mark Ready
                        </Button>
                      )}
                      {order.status === 'ready' && (
                        <Button size="small" variant="contained" startIcon={<CheckIcon />}
                          onClick={() => updateStatus(order.id, 'served')}>
                          Mark Served
                        </Button>
                      )}
                      {['pending', 'in_progress'].includes(order.status) && (
                        <Tooltip title="Cancel Order">
                          <IconButton size="small" color="error"
                            onClick={() => updateStatus(order.id, 'cancelled')}>
                            <CancelIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
            {orders.length === 0 && (
              <Grid item xs={12}>
                <Typography align="center" color="text.secondary" py={6}>
                  No {activeTab.replace('_', ' ')} orders
                </Typography>
              </Grid>
            )}
          </Grid>
        )
      }

      <NewOrderDialog
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        onCreated={() => { setActiveTab('pending'); fetchOrders(); }}
      />
    </Box>
  );
}

