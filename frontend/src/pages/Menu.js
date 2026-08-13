import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Box, Card, CardContent, Typography, Button, TextField, Grid,
  Dialog, DialogTitle, DialogContent, DialogActions, Chip,
  Table, TableHead, TableRow, TableCell, TableBody, Switch,
  IconButton, FormControl, InputLabel, Select, MenuItem, CircularProgress,
  Avatar
} from '@mui/material';
import AddIcon         from '@mui/icons-material/Add';
import EditIcon        from '@mui/icons-material/Edit';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import api from '../services/api';
import toast from 'react-hot-toast';

// ── Drag-to-position square crop dialog (pure Canvas, no extra library) ────────
const CROP_SIZE = 300;

function ImageCropDialog({ src, open, onClose, onCrop }) {
  const [pos,       setPos]       = useState({ x: 0, y: 0 });
  const [dragging,  setDragging]  = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, px: 0, py: 0 });
  const [imgSize,   setImgSize]   = useState({ w: 0, h: 0, scale: 1 });
  const cropImgRef = useRef(null);

  useEffect(() => {
    if (open) {
      setPos({ x: 0, y: 0 });
      setDragging(false);
      setImgSize({ w: 0, h: 0, scale: 1 });
    }
  }, [open]);

  const handleLoad = () => {
    const img = cropImgRef.current;
    if (!img) return;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const scale = Math.max(CROP_SIZE / nw, CROP_SIZE / nh);
    setImgSize({ w: nw, h: nh, scale });
    setPos({ x: -(nw * scale - CROP_SIZE) / 2, y: -(nh * scale - CROP_SIZE) / 2 });
  };

  const clamp = (nx, ny, { w, h, scale }) => ({
    x: Math.min(0, Math.max(CROP_SIZE - w * scale, nx)),
    y: Math.min(0, Math.max(CROP_SIZE - h * scale, ny)),
  });

  const startDrag = (cx, cy) => {
    setDragging(true);
    setDragStart({ x: cx, y: cy, px: pos.x, py: pos.y });
  };

  const moveDrag = (cx, cy) => {
    if (!dragging) return;
    setPos(clamp(dragStart.px + (cx - dragStart.x), dragStart.py + (cy - dragStart.y), imgSize));
  };

  const handleCrop = () => {
    const img = cropImgRef.current;
    if (!img) return;
    const canvas = document.createElement('canvas');
    canvas.width = 400; canvas.height = 400;
    const ctx = canvas.getContext('2d');
    const { scale } = imgSize;
    ctx.drawImage(img, -pos.x / scale, -pos.y / scale, CROP_SIZE / scale, CROP_SIZE / scale, 0, 0, 400, 400);
    canvas.toBlob(blob => {
      onCrop(new File([blob], 'menu-item.jpg', { type: 'image/jpeg' }), canvas.toDataURL('image/jpeg', 0.9));
    }, 'image/jpeg', 0.9);
  };

  return (
    <Dialog open={open} maxWidth="xs" fullWidth onClose={onClose}>
      <DialogTitle>Crop Image</DialogTitle>
      <DialogContent>
        <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
          Drag the image to reposition · Will be saved as a square
        </Typography>
        <Box
          sx={{
            width: CROP_SIZE, height: CROP_SIZE, mx: 'auto',
            overflow: 'hidden', position: 'relative',
            cursor: dragging ? 'grabbing' : 'grab',
            borderRadius: 2, border: '3px solid', borderColor: 'primary.main',
            userSelect: 'none', touchAction: 'none',
          }}
          onMouseDown={e => { e.preventDefault(); startDrag(e.clientX, e.clientY); }}
          onMouseMove={e => moveDrag(e.clientX, e.clientY)}
          onMouseUp={() => setDragging(false)}
          onMouseLeave={() => setDragging(false)}
          onTouchStart={e => { e.preventDefault(); startDrag(e.touches[0].clientX, e.touches[0].clientY); }}
          onTouchMove={e => moveDrag(e.touches[0].clientX, e.touches[0].clientY)}
          onTouchEnd={() => setDragging(false)}
        >
          {src && (
            <img
              ref={cropImgRef}
              src={src}
              alt="crop-source"
              onLoad={handleLoad}
              draggable={false}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width:  imgSize.w > 0 ? imgSize.w * imgSize.scale : undefined,
                height: imgSize.h > 0 ? imgSize.h * imgSize.scale : undefined,
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleCrop}>Crop &amp; Use</Button>
      </DialogActions>
    </Dialog>
  );
}

const EMPTY_ITEM = { name: '', description: '', price: '', tax_rate: 0, category_id: '', is_veg: true, is_available: true };

export default function Menu() {
  const [items,        setItems]        = useState([]);
  const [categories,   setCategories]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [dialog,       setDialog]       = useState(false);
  const [editItem,     setEditItem]     = useState(null);
  const [form,         setForm]         = useState(EMPTY_ITEM);
  const [saving,       setSaving]       = useState(false);
  const [filterCat,    setFilterCat]    = useState('all');
  const [imageFile,      setImageFile]      = useState(null);
  const [imagePreview,   setImagePreview]   = useState(null);
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [cropSrc,        setCropSrc]        = useState(null);
  const fileInputRef = useRef(null);

  const fetchData = useCallback(async () => {
    const [itemsRes, catRes] = await Promise.all([
      api.get('/menu'),
      api.get('/menu/categories'),
    ]);
    setItems(itemsRes.data);
    setCategories(catRes.data);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openAdd = () => {
    setEditItem(null); setForm(EMPTY_ITEM);
    setImageFile(null); setImagePreview(null);
    setDialog(true);
  };

  const openEdit = (item) => {
    setEditItem(item);
    setForm({ name: item.name, description: item.description || '', price: item.price,
               tax_rate: item.tax_rate, category_id: item.category_id || '', is_veg: item.is_veg,
               is_available: item.is_available });
    setImageFile(null);
    setImagePreview(item.image_url ? `http://localhost:5000${item.image_url}` : null);
    setDialog(true);
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = ''; // allow re-selecting same file
    setCropSrc(URL.createObjectURL(file));
    setCropDialogOpen(true);
  };

  const handleCropDone = (croppedFile, previewUrl) => {
    setImageFile(croppedFile);
    setImagePreview(previewUrl);
    setCropDialogOpen(false);
    setCropSrc(null);
  };

  const handleSave = async () => {
    if (!form.name || !form.price) return toast.error('Name and price required');
    setSaving(true);
    try {
      let savedItem;
      if (editItem) {
        const { data } = await api.put(`/menu/${editItem.id}`, form);
        savedItem = data;
        toast.success('Item updated');
      } else {
        const { data } = await api.post('/menu', form);
        savedItem = data;
        toast.success('Item added');
      }
      if (imageFile && savedItem?.id) {
        const fd = new FormData();
        fd.append('image', imageFile);
        await api.post(`/menu/${savedItem.id}/image`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      setDialog(false);
      fetchData();
    } finally {
      setSaving(false);
    }
  };

  const toggleAvail = async (item) => {
    await api.patch(`/menu/${item.id}/availability`, { is_available: !item.is_available });
    fetchData();
  };

  const filtered = items.filter(i => filterCat === 'all' || i.category_id === filterCat);

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
        <Typography variant="h5" fontWeight={700}>Menu Management</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>Add Item</Button>
      </Box>

      <Card sx={{ mb: 2 }}>
        <CardContent sx={{ pb: '8px !important' }}>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Filter by Category</InputLabel>
            <Select value={filterCat} label="Filter by Category" onChange={e => setFilterCat(e.target.value)}>
              <MenuItem value="all">All Categories</MenuItem>
              {categories.map(c => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </Select>
          </FormControl>
        </CardContent>
      </Card>

      {loading
        ? <Box display="flex" justifyContent="center" mt={6}><CircularProgress /></Box>
        : (
          <Card>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Image</TableCell>
                  <TableCell>Name</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Price (₹)</TableCell>
                  <TableCell>Tax %</TableCell>
                  <TableCell>Veg</TableCell>
                  <TableCell>Available</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map(item => (
                  <TableRow key={item.id} hover>
                    <TableCell>
                      <Avatar
                        src={item.image_url ? `http://localhost:5000${item.image_url}` : undefined}
                        variant="rounded"
                        sx={{ width: 48, height: 48, bgcolor: 'grey.200' }}
                      >
                        {!item.image_url && item.name.charAt(0).toUpperCase()}
                      </Avatar>
                    </TableCell>
                    <TableCell>{item.name}</TableCell>
                    <TableCell>{item.category_name || '—'}</TableCell>
                    <TableCell>₹{parseFloat(item.price).toFixed(2)}</TableCell>
                    <TableCell>{item.tax_rate}%</TableCell>
                    <TableCell>
                      <Chip label={item.is_veg ? 'Veg' : 'Non-Veg'} size="small"
                        color={item.is_veg ? 'success' : 'error'} />
                    </TableCell>
                    <TableCell>
                      <Switch checked={item.is_available} onChange={() => toggleAvail(item)} size="small" />
                    </TableCell>
                    <TableCell>
                      <IconButton size="small" onClick={() => openEdit(item)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      No items found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        )
      }

      {/* ── Add/Edit Dialog ── */}
      <Dialog open={dialog} maxWidth="sm" fullWidth onClose={() => setDialog(false)}>
        <DialogTitle>{editItem ? 'Edit Item' : 'Add Menu Item'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} mt={0.5}>
            {/* Image Upload */}
            <Grid item xs={12}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Avatar
                  src={imagePreview || undefined}
                  variant="rounded"
                  sx={{ width: 80, height: 80, bgcolor: 'grey.200', cursor: 'pointer',
                        border: '2px dashed', borderColor: 'grey.400' }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <PhotoCameraIcon color="action" />
                </Avatar>
                <Box>
                  <Button size="small" variant="outlined" startIcon={<PhotoCameraIcon />}
                    onClick={() => fileInputRef.current?.click()}>
                    {imagePreview ? 'Change Image' : 'Upload Image'}
                  </Button>
                  <Typography variant="caption" display="block" color="text.secondary" mt={0.5}>
                    Optional · JPEG, PNG, WEBP · max 5 MB · drag to crop
                  </Typography>
                  {imagePreview && (
                    <Button size="small" color="error" sx={{ mt: 0.5 }}
                      onClick={() => { setImageFile(null); setImagePreview(null); }}>
                      Remove
                    </Button>
                  )}
                </Box>
                <input ref={fileInputRef} type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  style={{ display: 'none' }} onChange={handleImageChange} />
              </Box>
            </Grid>

            <Grid item xs={12}>
              <TextField fullWidth label="Item Name" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </Grid>
            <Grid item xs={12}>
              <TextField fullWidth label="Description" multiline rows={2} value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </Grid>
            <Grid item xs={6}>
              <TextField fullWidth label="Price (₹)" type="number" inputProps={{ min: 0, step: 0.01 }}
                value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} required />
            </Grid>
            <Grid item xs={6}>
              <TextField fullWidth label="Tax Rate (%)" type="number" inputProps={{ min: 0, max: 100 }}
                value={form.tax_rate} onChange={e => setForm(f => ({ ...f, tax_rate: e.target.value }))} />
            </Grid>
            <Grid item xs={12}>
              <FormControl fullWidth>
                <InputLabel>Category</InputLabel>
                <Select value={form.category_id} label="Category"
                  onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}>
                  <MenuItem value="">None</MenuItem>
                  {categories.map(c => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={6}>
              <FormControl fullWidth>
                <InputLabel>Type</InputLabel>
                <Select value={form.is_veg ? 'veg' : 'nonveg'} label="Type"
                  onChange={e => setForm(f => ({ ...f, is_veg: e.target.value === 'veg' }))}>
                  <MenuItem value="veg">🟢 Veg</MenuItem>
                  <MenuItem value="nonveg">🔴 Non-Veg</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={6}>
              <FormControl fullWidth>
                <InputLabel>Availability</InputLabel>
                <Select value={form.is_available ? 'yes' : 'no'} label="Availability"
                  onChange={e => setForm(f => ({ ...f, is_available: e.target.value === 'yes' }))}>
                  <MenuItem value="yes">Available</MenuItem>
                  <MenuItem value="no">Unavailable</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? <CircularProgress size={18} color="inherit" /> : (editItem ? 'Update' : 'Add Item')}
          </Button>
        </DialogActions>
      </Dialog>

      <ImageCropDialog
        open={cropDialogOpen}
        src={cropSrc}
        onClose={() => { setCropDialogOpen(false); setCropSrc(null); }}
        onCrop={handleCropDone}
      />
    </Box>
  );
}
