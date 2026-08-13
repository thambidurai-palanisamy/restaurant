import React, { useEffect, useState, useCallback } from 'react';
import {
  Box, Typography, Button, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Paper, Chip, Avatar,
  IconButton, Tooltip, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, FormGroup, FormControlLabel, Checkbox,
  Grid, CircularProgress, InputAdornment, Divider, Stack,
  Alert, AlertTitle
} from '@mui/material';
import AddIcon          from '@mui/icons-material/Add';
import EditIcon         from '@mui/icons-material/Edit';
import LockResetIcon    from '@mui/icons-material/LockReset';
import AutorenewIcon    from '@mui/icons-material/Autorenew';
import DeleteIcon       from '@mui/icons-material/Delete';
import PowerOffIcon     from '@mui/icons-material/PowerOff';
import PowerIcon        from '@mui/icons-material/Power';
import Visibility       from '@mui/icons-material/Visibility';
import VisibilityOff    from '@mui/icons-material/VisibilityOff';
import UploadFileIcon   from '@mui/icons-material/UploadFile';
import api from '../../services/api';
import toast from 'react-hot-toast';

// ── Constants ─────────────────────────────────────────────────────────────────
const ALL_PAGES = [
  { key: 'dashboard',  label: 'Dashboard' },
  { key: 'billing',    label: 'Billing' },
  { key: 'orders',     label: 'Orders' },
  { key: 'tables',     label: 'Tables' },
  { key: 'menu',       label: 'Menu' },
  { key: 'reports',    label: 'Reports' },
  { key: 'users',      label: 'Users' },
  { key: 'inventory',  label: 'Inventory' },
  { key: 'settings',   label: 'Settings' },
];

const DEFAULT_FORM = {
  name: '', owner_name: '', address: '',
  phone: '', mobile_personal: '', email: '',
  sub_expires: '', allowed_pages: ALL_PAGES.map(p => p.key),
  admin_name: '', admin_password: '',
  logo: null, logoPreview: null,
};

const expiryChip = (dateStr) => {
  if (!dateStr) return <Chip label="None" size="small" />;
  const diff = (new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24);
  if (diff < 0)  return <Chip label="Expired"           size="small" color="error" />;
  if (diff < 30) return <Chip label={`${Math.ceil(diff)}d left`} size="small" color="warning" />;
  return <Chip label={new Date(dateStr).toLocaleDateString('en-IN')} size="small" color="success" />;
};

// ── Restaurant Form Dialog ─────────────────────────────────────────────────────
function RestaurantFormDialog({ open, editRow, onClose, onSaved }) {
  const isEdit = Boolean(editRow);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving]   = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [createdCreds, setCreatedCreds] = useState(null);

  useEffect(() => {
    if (open) {
      if (editRow) {
        const pages = (() => {
          try { return Array.isArray(editRow.allowed_pages)
            ? editRow.allowed_pages
            : JSON.parse(editRow.allowed_pages || '[]'); } catch { return []; }
        })();
        setForm({
          ...DEFAULT_FORM,
          name:            editRow.name            || '',
          owner_name:      editRow.owner_name      || '',
          address:         editRow.address         || '',
          phone:           editRow.phone           || '',
          mobile_personal: editRow.mobile_personal || '',
          email:           editRow.email           || '',
          sub_expires:     editRow.sub_expires ? editRow.sub_expires.slice(0, 10) : '',
          allowed_pages:   pages,
          admin_name: '', admin_password: '',
          logo: null, logoPreview: editRow.logo_url || null,
        });
      } else {
        setForm({ ...DEFAULT_FORM, allowed_pages: ALL_PAGES.map(p => p.key) });
      }
      setCreatedCreds(null);
    }
  }, [open, editRow]);

  const set = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }));

  const togglePage = (key) => {
    setForm(f => ({
      ...f,
      allowed_pages: f.allowed_pages.includes(key)
        ? f.allowed_pages.filter(p => p !== key)
        : [...f.allowed_pages, key],
    }));
  };

  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error('Logo must be under 2 MB'); return; }
    setForm(f => ({ ...f, logo: file, logoPreview: URL.createObjectURL(file) }));
  };

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error('Restaurant name and email are required');
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      ['name','owner_name','address','phone','mobile_personal','email','sub_expires','admin_name','admin_password'].forEach(k => {
        if (form[k]) fd.append(k, form[k]);
      });
      fd.append('allowed_pages', JSON.stringify(form.allowed_pages));
      if (form.logo) fd.append('logo', form.logo);

      const cfg = { headers: { 'Content-Type': 'multipart/form-data' } };

      if (isEdit) {
        await api.put(`/restaurants/${editRow.id}`, fd, cfg);
        toast.success('Restaurant updated');
        onSaved();
        onClose();
      } else {
        const { data } = await api.post('/restaurants', fd, cfg);
        setCreatedCreds({
          email:    data.admin_user?.email,
          password: data.admin_password,
        });
        toast.success('Restaurant created!');
        onSaved();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  // After successful create, show credentials before closing
  if (createdCreds) {
    return (
      <Dialog open={open} maxWidth="sm" fullWidth>
        <DialogTitle>Restaurant Created</DialogTitle>
        <DialogContent>
          <Alert severity="success" sx={{ mb: 2 }}>
            <AlertTitle>Admin credentials — share these securely!</AlertTitle>
            <Typography variant="body2"><b>Email:</b> {createdCreds.email}</Typography>
            <Typography variant="body2"><b>Password:</b> {createdCreds.password}</Typography>
          </Alert>
          <Typography variant="body2" color="text.secondary">
            Ask the restaurant admin to change the password on first login.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={onClose}>Done</Button>
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{isEdit ? 'Edit Restaurant' : 'Create New Restaurant'}</DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={2}>
          {/* Logo */}
          <Grid item xs={12}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <Avatar
                src={form.logoPreview}
                sx={{ width: 72, height: 72, bgcolor: 'primary.light', fontSize: 28 }}
              >
                {form.name?.[0] || '🏪'}
              </Avatar>
              <Button component="label" startIcon={<UploadFileIcon />} variant="outlined" size="small">
                {form.logo ? form.logo.name : 'Upload Logo'}
                <input type="file" accept="image/*" hidden onChange={handleLogoChange} />
              </Button>
              <Typography variant="caption" color="text.secondary">Max 2 MB · JPEG/PNG/GIF/WEBP</Typography>
            </Box>
          </Grid>

          {/* Restaurant Info */}
          <Grid item xs={12}><Typography variant="subtitle2" color="primary">Restaurant Information</Typography><Divider /></Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Restaurant Name *" value={form.name} onChange={set('name')} size="small" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Owner Name" value={form.owner_name} onChange={set('owner_name')} size="small" />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth label="Address" value={form.address} onChange={set('address')} size="small" multiline rows={2} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Shop Mobile Number" value={form.phone} onChange={set('phone')} size="small" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Owner Personal Mobile" value={form.mobile_personal} onChange={set('mobile_personal')} size="small" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Email *" type="email" value={form.email} onChange={set('email')} size="small"
              disabled={isEdit} helperText={isEdit ? 'Email cannot be changed' : ''} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Access Expiry Date" type="date" value={form.sub_expires}
              onChange={set('sub_expires')} size="small" InputLabelProps={{ shrink: true }} />
          </Grid>

          {/* Admin user — only on create */}
          {!isEdit && (
            <>
              <Grid item xs={12}><Typography variant="subtitle2" color="primary" mt={1}>Admin Login</Typography><Divider /></Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Admin Name" value={form.admin_name} onChange={set('admin_name')} size="small"
                  helperText="Leave blank to use owner name" />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth label="Admin Password" size="small"
                  type={showPass ? 'text' : 'password'}
                  value={form.admin_password} onChange={set('admin_password')}
                  helperText="Min 8 chars · blank = Change@123"
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton size="small" onClick={() => setShowPass(s => !s)}>
                          {showPass ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
            </>
          )}

          {/* Page Access */}
          <Grid item xs={12}><Typography variant="subtitle2" color="primary" mt={1}>Page Access</Typography><Divider /></Grid>
          <Grid item xs={12}>
            <FormGroup row>
              {ALL_PAGES.map(({ key, label }) => (
                <FormControlLabel
                  key={key}
                  control={
                    <Checkbox
                      size="small"
                      checked={form.allowed_pages.includes(key)}
                      onChange={() => togglePage(key)}
                    />
                  }
                  label={label}
                  sx={{ minWidth: 120 }}
                />
              ))}
            </FormGroup>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={saving}>
          {saving ? <CircularProgress size={20} /> : (isEdit ? 'Save Changes' : 'Create Restaurant')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Renew Dialog ──────────────────────────────────────────────────────────────
function RenewDialog({ open, restaurant, onClose, onSaved }) {
  const [date, setDate]     = useState('');
  const [plan, setPlan]     = useState('pro');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && restaurant?.sub_expires) {
      const d = new Date(restaurant.sub_expires);
      d.setMonth(d.getMonth() + 1);
      setDate(d.toISOString().slice(0, 10));
    } else if (open) {
      const d = new Date();
      d.setMonth(d.getMonth() + 1);
      setDate(d.toISOString().slice(0, 10));
    }
  }, [open, restaurant]);

  const handleSave = async () => {
    if (!date) { toast.error('Select an expiry date'); return; }
    setSaving(true);
    try {
      await api.post(`/restaurants/${restaurant.id}/renew`, { sub_expires: date, subscription: plan });
      toast.success('Subscription renewed');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Renewal failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Renew — {restaurant?.name}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} mt={1}>
          <TextField select label="Plan" value={plan} onChange={e => setPlan(e.target.value)} size="small"
            SelectProps={{ native: true }}>
            {['trial','basic','pro','enterprise'].map(p => <option key={p} value={p}>{p}</option>)}
          </TextField>
          <TextField label="New Expiry Date" type="date" value={date}
            onChange={e => setDate(e.target.value)} size="small" InputLabelProps={{ shrink: true }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>
          {saving ? <CircularProgress size={20} /> : 'Renew'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Reset Password Dialog ─────────────────────────────────────────────────────
function ResetPasswordDialog({ open, restaurant, onClose }) {
  const [pw, setPw]         = useState('');
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setPw(''); }, [open]);

  const handleSave = async () => {
    if (!pw || pw.length < 8) { toast.error('Password must be at least 8 characters'); return; }
    setSaving(true);
    try {
      await api.post(`/restaurants/${restaurant.id}/reset-password`, { new_password: pw });
      toast.success('Admin password reset');
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Reset Admin Password — {restaurant?.name}</DialogTitle>
      <DialogContent dividers>
        <TextField
          fullWidth label="New Password" type={showPw ? 'text' : 'password'}
          value={pw} onChange={e => setPw(e.target.value)} size="small" sx={{ mt: 1 }}
          helperText="Minimum 8 characters"
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setShowPw(s => !s)}>
                  {showPw ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="warning" onClick={handleSave} disabled={saving}>
          {saving ? <CircularProgress size={20} /> : 'Reset Password'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Delete Confirm Dialog ─────────────────────────────────────────────────────
function DeleteDialog({ open, restaurant, onClose, onConfirm }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Delete Restaurant</DialogTitle>
      <DialogContent>
        <Typography>
          Are you sure you want to <b>permanently delete</b> <i>{restaurant?.name}</i>?
          This will remove ALL data including orders, bills, and users.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="error" onClick={onConfirm}>Delete Permanently</Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function RestaurantList() {
  const [rows, setRows]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editRow, setEditRow]   = useState(null);
  const [renewRow, setRenewRow] = useState(null);
  const [resetRow, setResetRow] = useState(null);
  const [deleteRow, setDeleteRow] = useState(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/restaurants');
      setRows(data);
    } catch {
      toast.error('Failed to load restaurants');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadRestaurants(); }, [loadRestaurants]);

  const handleToggleActive = async (row) => {
    try {
      if (row.is_active) {
        await api.delete(`/restaurants/${row.id}`);
        toast.success(`${row.name} deactivated`);
      } else {
        await api.put(`/restaurants/${row.id}`, { is_active: true });
        toast.success(`${row.name} activated`);
      }
      loadRestaurants();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Action failed');
    }
  };

  const handleHardDelete = async () => {
    try {
      await api.delete(`/restaurants/${deleteRow.id}/hard`);
      toast.success('Restaurant permanently deleted');
      setDeleteRow(null);
      loadRestaurants();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Delete failed');
    }
  };

  const openCreate = () => { setEditRow(null); setFormOpen(true); };
  const openEdit   = (row) => { setEditRow(row); setFormOpen(true); };

  const pages = (row) => {
    try { return Array.isArray(row.allowed_pages) ? row.allowed_pages : JSON.parse(row.allowed_pages || '[]'); }
    catch { return []; }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>Restaurants</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          Add Restaurant
        </Button>
      </Box>

      {loading ? (
        <Box display="flex" justifyContent="center" mt={8}><CircularProgress /></Box>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: 'primary.main' }}>
                {['Restaurant', 'Owner', 'Contact', 'Pages', 'Expiry', 'Status', 'Actions'].map(h => (
                  <TableCell key={h} sx={{ color: '#fff', fontWeight: 700 }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover sx={{ opacity: row.is_active ? 1 : 0.5 }}>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Avatar src={row.logo_url} sx={{ width: 36, height: 36, bgcolor: 'primary.light' }}>
                        {row.name?.[0]}
                      </Avatar>
                      <Box>
                        <Typography variant="body2" fontWeight={600}>{row.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{row.admin_email || row.email}</Typography>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{row.owner_name || '—'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" display="block">{row.phone || '—'}</Typography>
                    <Typography variant="caption" color="text.secondary">{row.mobile_personal || ''}</Typography>
                  </TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.25 }}>
                      {pages(row).slice(0, 3).map(p => (
                        <Chip key={p} label={p} size="small" sx={{ fontSize: 10, height: 18 }} />
                      ))}
                      {pages(row).length > 3 && (
                        <Tooltip title={pages(row).slice(3).join(', ')}>
                          <Chip label={`+${pages(row).length - 3}`} size="small" sx={{ fontSize: 10, height: 18 }} />
                        </Tooltip>
                      )}
                    </Box>
                  </TableCell>
                  <TableCell>{expiryChip(row.sub_expires)}</TableCell>
                  <TableCell>
                    <Chip label={row.is_active ? 'Active' : 'Inactive'}
                      size="small" color={row.is_active ? 'success' : 'default'} />
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openEdit(row)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Renew Subscription">
                        <IconButton size="small" color="info" onClick={() => setRenewRow(row)}>
                          <AutorenewIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Reset Admin Password">
                        <IconButton size="small" color="warning" onClick={() => setResetRow(row)}>
                          <LockResetIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={row.is_active ? 'Deactivate' : 'Activate'}>
                        <IconButton size="small" color={row.is_active ? 'error' : 'success'}
                          onClick={() => handleToggleActive(row)}>
                          {row.is_active ? <PowerOffIcon fontSize="small" /> : <PowerIcon fontSize="small" />}
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Permanently Delete">
                        <IconButton size="small" color="error" onClick={() => setDeleteRow(row)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                    No restaurants found. Click "Add Restaurant" to create one.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Dialogs */}
      <RestaurantFormDialog
        open={formOpen}
        editRow={editRow}
        onClose={() => setFormOpen(false)}
        onSaved={loadRestaurants}
      />
      <RenewDialog
        open={Boolean(renewRow)}
        restaurant={renewRow}
        onClose={() => setRenewRow(null)}
        onSaved={loadRestaurants}
      />
      <ResetPasswordDialog
        open={Boolean(resetRow)}
        restaurant={resetRow}
        onClose={() => setResetRow(null)}
      />
      <DeleteDialog
        open={Boolean(deleteRow)}
        restaurant={deleteRow}
        onClose={() => setDeleteRow(null)}
        onConfirm={handleHardDelete}
      />
    </Box>
  );
}
