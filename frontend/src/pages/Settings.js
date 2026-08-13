import React, { useState, useEffect } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button,
  Grid, Divider, CircularProgress
} from '@mui/material';
import api from '../services/api';
import toast from 'react-hot-toast';

export default function Settings() {
  const [settings, setSettings] = useState({
    receipt_footer: '',
    currency_symbol: '₹',
    tax_label: 'GST',
    theme_color: '#1976d2',
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/restaurants/me/settings').catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/restaurants/me/settings', settings);
      toast.success('Settings saved');
    } finally {
      setSaving(false);
    }
  };

  const f = (key) => (e) => setSettings(s => ({ ...s, [key]: e.target.value }));

  if (loading) return <Box display="flex" justifyContent="center" mt={8}><CircularProgress /></Box>;

  return (
    <Box maxWidth={700}>
      <Typography variant="h5" fontWeight={700} mb={3}>Restaurant Settings</Typography>
      <Card>
        <CardContent>
          <Typography variant="h6" mb={2}>Receipt & Display</Typography>
          <Grid container spacing={2}>
            <Grid item xs={6}>
              <TextField fullWidth label="Currency Symbol" value={settings.currency_symbol} onChange={f('currency_symbol')} />
            </Grid>
            <Grid item xs={6}>
              <TextField fullWidth label="Tax Label (e.g. GST)" value={settings.tax_label} onChange={f('tax_label')} />
            </Grid>
            <Grid item xs={12}>
              <TextField fullWidth label="Receipt Footer Message" multiline rows={3}
                value={settings.receipt_footer} onChange={f('receipt_footer')}
                placeholder="Thank you for visiting! Please visit again." />
            </Grid>
          </Grid>
          <Divider sx={{ my: 3 }} />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="contained" onClick={handleSave} disabled={saving}>
              {saving ? <CircularProgress size={18} color="inherit" /> : 'Save Settings'}
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
