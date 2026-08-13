import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, Typography, Button, TextField, Grid,
  Dialog, DialogTitle, DialogContent, DialogActions,
  Table, TableHead, TableRow, TableCell, TableBody,
  Chip, IconButton, FormControl, InputLabel, Select, MenuItem, CircularProgress,
  FormGroup, FormControlLabel, Checkbox, Divider
} from '@mui/material';
import AddIcon  from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import BlockIcon from '@mui/icons-material/Block';
import api from '../services/api';
import toast from 'react-hot-toast';

const ROLES = ['admin','manager','cashier','service'];

const ALL_PAGES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'billing',   label: 'Billing' },
  { key: 'orders',    label: 'Orders' },
  { key: 'tables',    label: 'Tables' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'menu',      label: 'Menu' },
  { key: 'reports',   label: 'Reports' },
  { key: 'users',     label: 'Users' },
  { key: 'settings',  label: 'Settings' },
];

const EMPTY = { name: '', email: '', phone: '', password: '', role: 'cashier', pin: '', permissions: [] };

export default function Users() {
  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialog,  setDialog]  = useState(false);
  const [edit,    setEdit]    = useState(null);
  const [form,    setForm]    = useState(EMPTY);
  const [saving,  setSaving]  = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await api.get('/users');
      setUsers(data);
    } catch { /* handled by api interceptor toast */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const openAdd  = () => { setEdit(null); setForm(EMPTY); setDialog(true); };
  const openEdit = (u) => {
    setEdit(u);
    setForm({ name: u.name, email: u.email || '', phone: u.phone || '', password: '', role: u.role, pin: '', permissions: Array.isArray(u.permissions) ? u.permissions : [] });
    setDialog(true);
  };

  const handleSave = async () => {
    if (!form.name) return toast.error('Name required');
    if (!edit && form.password.length < 8) return toast.error('Password must be ≥ 8 characters');
    setSaving(true);
    try {
      if (edit) {
        const { password, ...rest } = form;
        await api.put(`/users/${edit.id}`, rest);
        toast.success('User updated');
      } else {
        await api.post('/users', form);
        toast.success('User created');
      }
      setDialog(false);
      fetchUsers();
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (id) => {
    if (!window.confirm('Deactivate this user?')) return;
    await api.delete(`/users/${id}`);
    toast.success('User deactivated');
    fetchUsers();
  };

  const togglePermission = (key) => {
    setForm(p => ({
      ...p,
      permissions: p.permissions.includes(key)
        ? p.permissions.filter(k => k !== key)
        : [...p.permissions, key]
    }));
  };

  const f = (field) => (e) => setForm(p => ({ ...p, [field]: e.target.value }));

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>User Management</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>Add User</Button>
      </Box>

      {loading
        ? <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
        : (
          <Card>
            <Table>
              <TableHead>
                <TableRow>
                  {['Name','Email','Phone','Role','Status','Last Login','Actions'].map(h => (
                    <TableCell key={h}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map(u => (
                  <TableRow key={u.id} hover>
                    <TableCell>{u.name}</TableCell>
                    <TableCell>{u.email || '—'}</TableCell>
                    <TableCell>{u.phone || '—'}</TableCell>
                    <TableCell><Chip label={u.role} size="small" /></TableCell>
                    <TableCell>
                      <Chip label={u.is_active ? 'Active' : 'Inactive'}
                        color={u.is_active ? 'success' : 'default'} size="small" />
                    </TableCell>
                    <TableCell>
                      {u.last_login ? new Date(u.last_login).toLocaleDateString() : '—'}
                    </TableCell>
                    <TableCell>
                      <IconButton size="small" onClick={() => openEdit(u)}><EditIcon fontSize="small" /></IconButton>
                      {u.is_active && (
                        <IconButton size="small" color="error" onClick={() => deactivate(u.id)}>
                          <BlockIcon fontSize="small" />
                        </IconButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )
      }

      <Dialog open={dialog} maxWidth="sm" fullWidth onClose={() => setDialog(false)}>
        <DialogTitle>{edit ? 'Edit User' : 'Add User'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} mt={0.5}>
            <Grid item xs={12}><TextField fullWidth label="Full Name" value={form.name} onChange={f('name')} required /></Grid>
            <Grid item xs={6}><TextField fullWidth label="Email" type="email" value={form.email} onChange={f('email')} /></Grid>
            <Grid item xs={6}><TextField fullWidth label="Phone" value={form.phone} onChange={f('phone')} /></Grid>
            {!edit && (
              <Grid item xs={6}>
                <TextField fullWidth label="Password" type="password" value={form.password} onChange={f('password')} required />
              </Grid>
            )}
            <Grid item xs={edit ? 6 : 6}>
              <TextField fullWidth label="PIN (4-6 digits)" inputProps={{ maxLength: 6 }}
                value={form.pin} onChange={f('pin')} />
            </Grid>
            <Grid item xs={12}>
              <FormControl fullWidth>
                <InputLabel>Role</InputLabel>
                <Select value={form.role} label="Role" onChange={f('role')}>
                  {ROLES.map(r => <MenuItem key={r} value={r}>{r.charAt(0).toUpperCase()+r.slice(1)}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>

            {/* Page Permissions — admins always have full access, picker for other roles */}
            {!['admin', 'super_admin'].includes(form.role) && (
              <Grid item xs={12}>
                <Divider sx={{ mb: 1 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                  <Typography variant="subtitle2" color="text.secondary">Page Permissions</Typography>
                  <Box>
                    <Button size="small" onClick={() => setForm(p => ({ ...p, permissions: ALL_PAGES.map(pg => pg.key) }))}>
                      All
                    </Button>
                    <Button size="small" onClick={() => setForm(p => ({ ...p, permissions: [] }))}>
                      None
                    </Button>
                  </Box>
                </Box>
                <FormGroup row>
                  {ALL_PAGES.map(pg => (
                    <FormControlLabel
                      key={pg.key}
                      control={
                        <Checkbox
                          size="small"
                          checked={form.permissions.includes(pg.key)}
                          onChange={() => togglePermission(pg.key)}
                        />
                      }
                      label={pg.label}
                      sx={{ width: '50%', m: 0 }}
                    />
                  ))}
                </FormGroup>
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? <CircularProgress size={18} color="inherit" /> : (edit ? 'Update' : 'Create')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
