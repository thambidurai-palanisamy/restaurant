import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, CardContent, Typography, Grid, Chip,
  IconButton, Button, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, CircularProgress
} from '@mui/material';
import AddIcon  from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import api from '../services/api';
import { onSocketEvent } from '../services/socketService';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  available: 'success',
  occupied:  'error',
  reserved:  'warning',
  cleaning:  'info',
};

export default function Tables() {
  const [tables,  setTables]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialog,  setDialog]  = useState(false);
  const [form,    setForm]    = useState({ table_number: '', floor: 'Ground', capacity: 4 });
  const [saving,  setSaving]  = useState(false);

  const fetchTables = useCallback(async () => {
    try {
      const { data } = await api.get('/tables');
      setTables(data);
    } catch { /* handled by api interceptor toast */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTables(); }, [fetchTables]);

  useEffect(() => {
    const unsub = onSocketEvent('table:status', fetchTables);
    return unsub;
  }, [fetchTables]);

  const handleAdd = async () => {
    if (!form.table_number) return toast.error('Table number required');
    setSaving(true);
    try {
      await api.post('/tables', form);
      toast.success('Table added');
      setDialog(false);
      fetchTables();
    } finally {
      setSaving(false);
    }
  };

  const cycleStatus = async (table) => {
    const cycle = { available: 'occupied', occupied: 'cleaning', cleaning: 'available', reserved: 'available' };
    await api.patch(`/tables/${table.id}/status`, { status: cycle[table.status] });
    fetchTables();
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>Tables</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog(true)}>Add Table</Button>
      </Box>

      {loading
        ? <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
        : (
          <Grid container spacing={2}>
            {tables.map(t => (
              <Grid item xs={6} sm={4} md={3} key={t.id}>
                <Card
                  sx={{ textAlign: 'center', cursor: 'pointer', '&:hover': { boxShadow: 4 } }}
                  onClick={() => cycleStatus(t)}
                >
                  <CardContent>
                    <Typography variant="h4" fontWeight={700}>{t.table_number}</Typography>
                    <Typography variant="caption" color="text.secondary">{t.floor} · {t.capacity} seats</Typography>
                    <Box mt={1}>
                      <Chip label={t.status} color={STATUS_COLORS[t.status]} size="small" />
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
            {tables.length === 0 && (
              <Grid item xs={12}>
                <Typography align="center" color="text.secondary" py={6}>
                  No tables configured. Add your first table.
                </Typography>
              </Grid>
            )}
          </Grid>
        )
      }

      <Dialog open={dialog} maxWidth="xs" fullWidth onClose={() => setDialog(false)}>
        <DialogTitle>Add Table</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="Table Number/Name" sx={{ mt: 2 }}
            value={form.table_number} onChange={e => setForm(f => ({ ...f, table_number: e.target.value }))} />
          <TextField fullWidth label="Floor" sx={{ mt: 2 }}
            value={form.floor} onChange={e => setForm(f => ({ ...f, floor: e.target.value }))} />
          <TextField fullWidth label="Capacity" type="number" sx={{ mt: 2 }}
            inputProps={{ min: 1 }} value={form.capacity}
            onChange={e => setForm(f => ({ ...f, capacity: parseInt(e.target.value) }))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleAdd} disabled={saving}>
            {saving ? <CircularProgress size={18} color="inherit" /> : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
