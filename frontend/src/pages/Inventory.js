import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Button, Card, CardContent, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, FormControl, Grid,
  IconButton, InputAdornment, InputLabel, MenuItem, Paper,
  Select, Stack, Tab, Tabs, TextField, Tooltip, Typography
} from '@mui/material';
import AddIcon        from '@mui/icons-material/Add';
import EditIcon       from '@mui/icons-material/Edit';
import DeleteIcon     from '@mui/icons-material/Delete';
import WarningIcon    from '@mui/icons-material/Warning';
import ErrorIcon      from '@mui/icons-material/Error';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import InventoryIcon  from '@mui/icons-material/Inventory2';
import SearchIcon     from '@mui/icons-material/Search';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import dayjs from 'dayjs';

const UNITS = ['pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'box', 'pack', 'bottle'];

const EMPTY_FORM = {
  menu_item_id: '', name: '', description: '', category: '',
  purchase_price: '', selling_price: '', tax_rate: '',
  quantity: '', unit: 'pcs', expiry_date: '', batch_number: '', notes: ''
};

const expiryChip = (status) => {
  if (status === 'expired')
    return <Chip icon={<ErrorIcon />}   label="Expired"        color="error"   size="small" />;
  if (status === 'expiring_soon')
    return <Chip icon={<WarningIcon />} label="Expires Soon"   color="warning" size="small" />;
  return <Chip icon={<CheckCircleIcon />} label="OK"           color="success" size="small" />;
};

const rowBg = (status) => {
  if (status === 'expired')       return '#fff0f0';
  if (status === 'expiring_soon') return '#fff8e1';
  return 'transparent';
};

export default function Inventory() {
  const [tab, setTab]             = useState(0); // 0=report, 1=manage
  const [report, setReport]       = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [open, setOpen]           = useState(false);
  const [editing, setEditing]     = useState(null);
  const [form, setForm]           = useState(EMPTY_FORM);
  const [search, setSearch]       = useState('');
  const [loading, setLoading]     = useState(false);

  const loadReport = useCallback(async () => {
    try {
      const { data } = await api.get('/inventory/report');
      setReport(data);
    } catch { toast.error('Failed to load stock report'); }
  }, []);

  useEffect(() => {
    loadReport();
    api.get('/menu').then(r => setMenuItems(r.data)).catch(() => {});
  }, [loadReport]);

  const openAdd = () => { setEditing(null); setForm(EMPTY_FORM); setOpen(true); };
  const openEdit = (item) => {
    setEditing(item);
    setForm({
      menu_item_id:   item.menu_item_id  || '',
      name:           item.name          || '',
      description:    item.description   || '',
      category:       item.category      || '',
      purchase_price: item.purchase_price || '',
      selling_price:  item.selling_price  || '',
      tax_rate:       item.tax_rate       || '',
      quantity:       item.quantity       || '',
      unit:           item.unit           || 'pcs',
      expiry_date:    item.expiry_date    || '',
      batch_number:   item.batch_number   || '',
      notes:          item.notes          || '',
    });
    setOpen(true);
  };

  const handleMenuSelect = (e) => {
    const id = e.target.value;
    setForm(f => {
      if (!id) return { ...f, menu_item_id: '' };
      const m = menuItems.find(m => m.id === id);
      return {
        ...f,
        menu_item_id:  id,
        name:          m ? m.name        : f.name,
        category:      m ? (m.category_name || f.category) : f.category,
        selling_price: m ? m.price       : f.selling_price,
        tax_rate:      m ? m.tax_rate    : f.tax_rate,
      };
    });
  };

  const handleSave = async () => {
    if (!form.name.trim())    return toast.error('Name is required');
    if (form.quantity === '') return toast.error('Quantity is required');
    setLoading(true);
    try {
      const payload = {
        ...form,
        purchase_price: parseFloat(form.purchase_price) || 0,
        selling_price:  parseFloat(form.selling_price)  || 0,
        tax_rate:       parseFloat(form.tax_rate)        || 0,
        quantity:       parseFloat(form.quantity),
        menu_item_id:   form.menu_item_id || undefined,
        expiry_date:    form.expiry_date  || undefined,
      };
      if (editing) {
        await api.put(`/inventory/${editing.id}`, payload);
        toast.success('Stock entry updated');
      } else {
        await api.post('/inventory', payload);
        toast.success('Stock entry added');
      }
      setOpen(false);
      loadReport();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Save failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this stock entry?')) return;
    try {
      await api.delete(`/inventory/${id}`);
      toast.success('Deleted');
      loadReport();
    } catch { toast.error('Delete failed'); }
  };

  const items = report?.items || [];
  const filtered = items.filter(i =>
    i.name.toLowerCase().includes(search.toLowerCase()) ||
    (i.category || '').toLowerCase().includes(search.toLowerCase())
  );

  const summary = report?.summary || {};

  return (
    <Box>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>
          <InventoryIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
          Stock Inventory
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>
          Add Stock
        </Button>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {[
          { label: 'Total Items',    value: summary.total        || 0, color: '#1976d2' },
          { label: 'Expired',        value: summary.expired      || 0, color: '#d32f2f' },
          { label: 'Expiring Soon',  value: summary.expiring_soon|| 0, color: '#f57c00' },
          { label: 'Good Stock',     value: summary.ok           || 0, color: '#388e3c' },
        ].map(c => (
          <Grid item xs={6} md={3} key={c.label}>
            <Card sx={{ borderTop: `4px solid ${c.color}` }}>
              <CardContent sx={{ textAlign: 'center', py: 1.5 }}>
                <Typography variant="h4" fontWeight={700} color={c.color}>{c.value}</Typography>
                <Typography variant="body2" color="text.secondary">{c.label}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Tabs */}
      <Paper sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Stock Report" />
          <Tab label={`All Entries (${items.length})`} />
        </Tabs>
      </Paper>

      {/* Search bar */}
      <TextField
        size="small" placeholder="Search by name or category…"
        value={search} onChange={e => setSearch(e.target.value)}
        sx={{ mb: 2, width: 320 }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
      />

      {/* Table */}
      <Paper sx={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ background: '#f4f6f8' }}>
              {['Name','Category','Qty','Unit','Purchase Price','Selling Price','Tax%','Expiry Date','Batch','Status','Actions']
                .map(h => (
                  <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={11} style={{ textAlign: 'center', padding: 32, color: '#999' }}>No stock entries found</td></tr>
            )}
            {filtered
              .filter(i => tab === 0
                ? (i.expiry_status === 'expired' || i.expiry_status === 'expiring_soon' || true)
                : true
              )
              .map(i => (
                <tr key={i.id} style={{ background: rowBg(i.expiry_status), borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '8px 12px', fontWeight: 500 }}>
                    {i.name}
                    {i.description && (
                      <Typography variant="caption" display="block" color="text.secondary">{i.description}</Typography>
                    )}
                  </td>
                  <td style={{ padding: '8px 12px' }}>{i.category || '—'}</td>
                  <td style={{ padding: '8px 12px', fontWeight: 600 }}>{parseFloat(i.quantity).toFixed(2)}</td>
                  <td style={{ padding: '8px 12px' }}>{i.unit}</td>
                  <td style={{ padding: '8px 12px' }}>₹{parseFloat(i.purchase_price || 0).toFixed(2)}</td>
                  <td style={{ padding: '8px 12px' }}>₹{parseFloat(i.selling_price || 0).toFixed(2)}</td>
                  <td style={{ padding: '8px 12px' }}>{i.tax_rate || 0}%</td>
                  <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                    {i.expiry_date
                      ? dayjs(i.expiry_date).format('DD MMM YYYY')
                      : '—'}
                  </td>
                  <td style={{ padding: '8px 12px' }}>{i.batch_number || '—'}</td>
                  <td style={{ padding: '8px 12px' }}>{expiryChip(i.expiry_status)}</td>
                  <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                    <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(i)}><EditIcon fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="Delete"><IconButton size="small" color="error" onClick={() => handleDelete(i.id)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </Paper>

      {/* Add/Edit Dialog */}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing ? 'Edit Stock Entry' : 'Add Stock Entry'}</DialogTitle>
        <Divider />
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            {/* Link to menu item */}
            <Grid item xs={12}>
              <FormControl fullWidth size="small">
                <InputLabel>Link to Menu Item (optional)</InputLabel>
                <Select
                  value={form.menu_item_id}
                  label="Link to Menu Item (optional)"
                  onChange={handleMenuSelect}
                >
                  <MenuItem value="">— Standalone item —</MenuItem>
                  {menuItems.map(m => (
                    <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={6}>
              <TextField fullWidth size="small" label="Item Name *" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField fullWidth size="small" label="Category" value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))} />
            </Grid>

            <Grid item xs={12}>
              <TextField fullWidth size="small" label="Description" value={form.description}
                multiline rows={2}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </Grid>

            <Grid item xs={6} md={3}>
              <TextField fullWidth size="small" label="Quantity *" type="number"
                value={form.quantity}
                onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} />
            </Grid>
            <Grid item xs={6} md={3}>
              <FormControl fullWidth size="small">
                <InputLabel>Unit</InputLabel>
                <Select value={form.unit} label="Unit"
                  onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                  {UNITS.map(u => <MenuItem key={u} value={u}>{u}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField fullWidth size="small" label="Purchase Price (₹)" type="number"
                value={form.purchase_price}
                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                onChange={e => setForm(f => ({ ...f, purchase_price: e.target.value }))} />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField fullWidth size="small" label="Selling Price (₹)" type="number"
                value={form.selling_price}
                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                onChange={e => setForm(f => ({ ...f, selling_price: e.target.value }))} />
            </Grid>

            <Grid item xs={6} md={3}>
              <TextField fullWidth size="small" label="Tax Rate (%)" type="number"
                value={form.tax_rate}
                InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                onChange={e => setForm(f => ({ ...f, tax_rate: e.target.value }))} />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField fullWidth size="small" label="Expiry Date" type="date"
                value={form.expiry_date}
                InputLabelProps={{ shrink: true }}
                onChange={e => setForm(f => ({ ...f, expiry_date: e.target.value }))} />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField fullWidth size="small" label="Batch Number" value={form.batch_number}
                onChange={e => setForm(f => ({ ...f, batch_number: e.target.value }))} />
            </Grid>

            <Grid item xs={12}>
              <TextField fullWidth size="small" label="Notes" value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </Grid>
          </Grid>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={loading}>
            {loading ? 'Saving…' : editing ? 'Update' : 'Add Stock'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
