import 'package:flutter/foundation.dart';
import '../models/bill.dart';
import '../models/order.dart';
import '../services/api_service.dart';

class BillingProvider extends ChangeNotifier {
  final _api = ApiService();

  // Cart state
  final List<CartItem> _cart = [];
  double _discountPct = 0;

  List<CartItem> get cart            => List.unmodifiable(_cart);
  double         get discountPct     => _discountPct;
  bool           get cartIsEmpty     => _cart.isEmpty;

  double get subtotal =>
      _cart.fold(0.0, (s, c) => s + c.item.price * c.quantity);
  double get taxTotal =>
      _cart.fold(0.0, (s, c) => s + c.item.price * c.quantity * (c.item.taxRate / 100));
  double get discount => subtotal * _discountPct / 100;
  double get total    => subtotal + taxTotal - discount;

  void addItem(CartItem item) {
    final idx = _cart.indexWhere((c) => c.item.id == item.item.id);
    if (idx >= 0) {
      _cart[idx].quantity++;
    } else {
      _cart.add(item);
    }
    notifyListeners();
  }

  void updateQty(String itemId, int delta) {
    final idx = _cart.indexWhere((c) => c.item.id == itemId);
    if (idx < 0) return;
    _cart[idx].quantity += delta;
    if (_cart[idx].quantity <= 0) _cart.removeAt(idx);
    notifyListeners();
  }

  void removeItem(String itemId) {
    _cart.removeWhere((c) => c.item.id == itemId);
    notifyListeners();
  }

  void setDiscount(double pct) {
    _discountPct = pct.clamp(0, 100);
    notifyListeners();
  }

  void clearCart() {
    _cart.clear();
    _discountPct = 0;
    notifyListeners();
  }

  // ── Recent bills list ────────────────────────────────────────────────────
  List<BillModel> _bills    = [];
  bool            _loading  = false;
  List<BillModel> get bills   => _bills;
  bool            get loading => _loading;

  Future<void> fetchBills({String? status}) async {
    _loading = true;
    notifyListeners();
    try {
      final params = <String, dynamic>{};
      if (status != null) params['status'] = status;
      final resp = await _api.get('/billing', params: params);
      _bills = (resp.data as List<dynamic>)
          .map((j) => BillModel.fromJson(j as Map<String, dynamic>))
          .toList();
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  /// Creates bill + records payment + closes bill
  Future<BillModel?> checkout(String paymentMethod) async {
    try {
      final items = _cart.map((c) => {
        'menu_item_id': c.item.id,
        'name':         c.item.name,
        'price':        c.item.price,
        'tax_rate':     c.item.taxRate,
        'quantity':     c.quantity,
      }).toList();

      // 1. Create bill
      final billResp = await _api.post('/billing', data: {
        'items':        items,
        'discount_pct': _discountPct,
        'platform':     defaultTargetPlatform.name.toLowerCase(),
      });
      final bill = billResp.data as Map<String, dynamic>;
      final billId = bill['id'] as String;

      // 2. Record payment
      await _api.post('/billing/$billId/payments', data: {
        'method': paymentMethod,
        'amount': total,
        'platform': defaultTargetPlatform.name.toLowerCase(),
      });

      // 3. Close bill
      final closeResp = await _api.post('/billing/$billId/close');
      final closedBill = BillModel.fromJson(
        (await _api.get('/billing/$billId')).data as Map<String, dynamic>
      );

      clearCart();
      return closedBill;
    } catch (_) {
      return null;
    }
  }
}
