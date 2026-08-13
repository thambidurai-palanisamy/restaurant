-- =============================================================
-- Seed: Sample menu categories, items, and food images
-- Uses placehold.co for placeholder images (replace with real
-- uploaded images via POST /api/v1/menu/:id/image in production)
-- =============================================================

-- ── Helper: insert a demo restaurant if none exists ────────────────────────
INSERT INTO restaurants (id, name, address, phone, email, currency)
VALUES (
    'aaaaaaaa-0000-0000-0000-000000000001',
    'Demo Restaurant',
    '123 Main Street, Food City',
    '+91 98765 43210',
    'demo@restaurant.com',
    'INR'
) ON CONFLICT (email) DO NOTHING;

-- ── Categories ─────────────────────────────────────────────────────────────
INSERT INTO menu_categories (id, restaurant_id, name, description, sort_order) VALUES
    ('cat00001-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Starters',     'Appetisers and soups',         1),
    ('cat00001-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Main Course',  'Rice, rotis and curries',      2),
    ('cat00001-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Breads',       'Naan, paratha and more',       3),
    ('cat00001-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Beverages',    'Hot and cold drinks',          4),
    ('cat00001-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'Desserts',     'Sweets and ice cream',         5),
    ('cat00001-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'Snacks',       'Quick bites',                  6)
ON CONFLICT (restaurant_id, name) DO NOTHING;

-- ── Menu Items (with placeholder image URLs) ───────────────────────────────
-- Images use placehold.co: feel free to replace with real /uploads/menu-items/ paths
INSERT INTO menu_items
    (id, restaurant_id, category_id, name, description, price, tax_rate, image_url, is_veg, sort_order)
VALUES

-- Starters
('item0001-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000001',
 'Paneer Tikka',
 'Marinated cottage cheese cubes grilled in a tandoor',
 220.00, 5, 'https://placehold.co/400x300/ff6b35/ffffff?text=Paneer+Tikka',
 TRUE, 1),

('item0001-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000001',
 'Chicken 65',
 'Spicy deep-fried chicken with curry leaves and chillies',
 280.00, 5, 'https://placehold.co/400x300/c0392b/ffffff?text=Chicken+65',
 FALSE, 2),

('item0001-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000001',
 'Veg Spring Rolls',
 'Crispy rolls stuffed with mixed vegetables',
 160.00, 5, 'https://placehold.co/400x300/f39c12/ffffff?text=Spring+Rolls',
 TRUE, 3),

('item0001-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000001',
 'Soup of the Day',
 'Chef''s special freshly made soup',
 120.00, 0, 'https://placehold.co/400x300/27ae60/ffffff?text=Soup',
 TRUE, 4),

-- Main Course
('item0001-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000002',
 'Butter Chicken',
 'Tender chicken in a rich tomato and butter gravy',
 350.00, 5, 'https://placehold.co/400x300/e74c3c/ffffff?text=Butter+Chicken',
 FALSE, 1),

('item0001-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000002',
 'Dal Makhani',
 'Slow-cooked black lentils in a creamy buttery sauce',
 260.00, 5, 'https://placehold.co/400x300/7d3c98/ffffff?text=Dal+Makhani',
 TRUE, 2),

('item0001-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000002',
 'Palak Paneer',
 'Cottage cheese cubes in a smooth spinach gravy',
 280.00, 5, 'https://placehold.co/400x300/1e8449/ffffff?text=Palak+Paneer',
 TRUE, 3),

('item0001-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000002',
 'Veg Biryani',
 'Fragrant basmati rice cooked with seasonal vegetables and spices',
 300.00, 5, 'https://placehold.co/400x300/d4ac0d/ffffff?text=Veg+Biryani',
 TRUE, 4),

('item0001-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000002',
 'Chicken Biryani',
 'Aromatic long-grain rice layered with spiced chicken',
 380.00, 5, 'https://placehold.co/400x300/b7770d/ffffff?text=Chicken+Biryani',
 FALSE, 5),

-- Breads
('item0001-0000-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000003',
 'Butter Naan',
 'Soft leavened bread baked in tandoor with butter',
 60.00, 0, 'https://placehold.co/400x300/d5a458/ffffff?text=Butter+Naan',
 TRUE, 1),

('item0001-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000003',
 'Garlic Naan',
 'Naan topped with garlic and butter',
 70.00, 0, 'https://placehold.co/400x300/c8a04a/ffffff?text=Garlic+Naan',
 TRUE, 2),

('item0001-0000-0000-0000-000000000012', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000003',
 'Aloo Paratha',
 'Whole wheat bread stuffed with spiced mashed potato',
 90.00, 0, 'https://placehold.co/400x300/a9793b/ffffff?text=Aloo+Paratha',
 TRUE, 3),

-- Beverages
('item0001-0000-0000-0000-000000000013', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000004',
 'Mango Lassi',
 'Chilled yoghurt drink blended with fresh mango',
 120.00, 0, 'https://placehold.co/400x300/f8c471/000000?text=Mango+Lassi',
 TRUE, 1),

('item0001-0000-0000-0000-000000000014', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000004',
 'Masala Chai',
 'Traditional Indian spiced milk tea',
 60.00, 0, 'https://placehold.co/400x300/a04000/ffffff?text=Masala+Chai',
 TRUE, 2),

('item0001-0000-0000-0000-000000000015', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000004',
 'Fresh Lime Soda',
 'Freshly squeezed lime juice with soda, sweet or salted',
 80.00, 0, 'https://placehold.co/400x300/a9cce3/000000?text=Lime+Soda',
 TRUE, 3),

-- Desserts
('item0001-0000-0000-0000-000000000016', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000005',
 'Gulab Jamun',
 'Soft milk-solid dumplings soaked in rose-flavoured sugar syrup',
 100.00, 0, 'https://placehold.co/400x300/922b21/ffffff?text=Gulab+Jamun',
 TRUE, 1),

('item0001-0000-0000-0000-000000000017', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000005',
 'Kulfi',
 'Traditional Indian ice cream in saffron and pistachio flavour',
 130.00, 0, 'https://placehold.co/400x300/f0e6a2/000000?text=Kulfi',
 TRUE, 2),

-- Snacks
('item0001-0000-0000-0000-000000000018', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000006',
 'Samosa (2 pcs)',
 'Crispy pastry filled with spiced potato and peas',
 80.00, 0, 'https://placehold.co/400x300/d4ac0d/ffffff?text=Samosa',
 TRUE, 1),

('item0001-0000-0000-0000-000000000019', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000006',
 'Pav Bhaji',
 'Spiced mashed vegetable curry served with buttered bread rolls',
 150.00, 0, 'https://placehold.co/400x300/e67e22/ffffff?text=Pav+Bhaji',
 TRUE, 2),

('item0001-0000-0000-0000-000000000020', 'aaaaaaaa-0000-0000-0000-000000000001',
 'cat00001-0000-0000-0000-000000000006',
 'French Fries',
 'Golden crispy fries served with ketchup',
 140.00, 0, 'https://placehold.co/400x300/f5cba7/000000?text=French+Fries',
 TRUE, 3)

ON CONFLICT (restaurant_id, name) DO UPDATE
    SET image_url = EXCLUDED.image_url;
