import 'package:flutter/foundation.dart';
import '../models/order.dart';
import '../models/menu_item.dart';
import '../services/api_service.dart';

class OrderProvider extends ChangeNotifier {
  final _api = ApiService();

  List<OrderModel> _orders = [];
  bool             _loading = false;
  String?          _error;

  List<OrderModel> get orders  => _orders;
  bool             get loading => _loading;
  String?          get error   => _error;

  List<OrderModel> byStatus(String status) =>
      _orders.where((o) => o.status == status).toList();

  Future<void> fetchOrders({String? status}) async {
    _loading = true;
    _error   = null;
    notifyListeners();
    try {
      final params = <String, dynamic>{};
      if (status != null) params['status'] = status;
      final resp = await _api.get('/orders', params: params);
      _orders = (resp.data as List<dynamic>)
          .map((j) => OrderModel.fromJson(j as Map<String, dynamic>))
          .toList();
    } catch (e) {
      _error = 'Failed to load orders';
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<OrderModel?> createOrder({
    String? tableId,
    required List<CartItem> cartItems,
    String? notes,
  }) async {
    try {
      final items = cartItems.map((c) => {
        'menu_item_id': c.item.id,
        'quantity':     c.quantity,
        'notes':        c.notes,
      }).toList();

      final resp = await _api.post('/orders', data: {
        if (tableId != null) 'table_id': tableId,
        'items':    items,
        'notes':    notes,
        'platform': defaultTargetPlatform.name.toLowerCase(),
      });
      final newOrder = OrderModel.fromJson(resp.data as Map<String, dynamic>);
      _orders.insert(0, newOrder);
      notifyListeners();
      return newOrder;
    } catch (_) {
      return null;
    }
  }

  Future<bool> sendKot(String orderId) async {
    try {
      await _api.post('/kot', data: {'order_id': orderId});
      await fetchOrders();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<bool> updateStatus(String orderId, String status) async {
    try {
      await _api.patch('/orders/$orderId/status', data: {'status': status});
      _orders = _orders.map((o) {
        if (o.id == orderId) {
          return OrderModel.fromJson({
            'id': o.id, 'order_number': o.orderNumber,
            'table_id': o.tableId, 'table_number': o.tableNumber,
            'status': status, 'items': [], 'notes': o.notes,
            'created_at': o.createdAt.toIso8601String(),
          });
        }
        return o;
      }).toList();
      notifyListeners();
      return true;
    } catch (_) {
      return false;
    }
  }
}
