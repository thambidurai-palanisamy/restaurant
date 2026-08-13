import 'menu_item.dart';

class CartItem {
  final MenuItemModel item;
  int quantity;
  String? notes;

  CartItem({required this.item, this.quantity = 1, this.notes});

  double get lineTotal  => item.price * quantity;
  double get taxTotal   => lineTotal * (item.taxRate / 100);
  double get totalWithTax => lineTotal + taxTotal;
}

class OrderItemModel {
  final String  id;
  final String  name;
  final double  price;
  final double  taxRate;
  final int     quantity;
  final String? notes;
  final bool    isServed;
  final bool    kotSent;

  const OrderItemModel({
    required this.id,
    required this.name,
    required this.price,
    this.taxRate  = 0,
    required this.quantity,
    this.notes,
    this.isServed = false,
    this.kotSent  = false,
  });

  factory OrderItemModel.fromJson(Map<String, dynamic> json) => OrderItemModel(
        id:       json['id'] as String,
        name:     json['name'] as String,
        price:    double.parse(json['price'].toString()),
        taxRate:  double.parse((json['tax_rate'] ?? 0).toString()),
        quantity: json['quantity'] as int,
        notes:    json['notes'] as String?,
        isServed: json['is_served'] as bool? ?? false,
        kotSent:  json['kot_sent']  as bool? ?? false,
      );
}

class OrderModel {
  final String            id;
  final int               orderNumber;
  final String?           tableId;
  final String?           tableNumber;
  final String            status;
  final List<OrderItemModel> items;
  final String?           notes;
  final DateTime          createdAt;

  const OrderModel({
    required this.id,
    required this.orderNumber,
    this.tableId,
    this.tableNumber,
    required this.status,
    required this.items,
    this.notes,
    required this.createdAt,
  });

  factory OrderModel.fromJson(Map<String, dynamic> json) => OrderModel(
        id:          json['id'] as String,
        orderNumber: json['order_number'] as int,
        tableId:     json['table_id'] as String?,
        tableNumber: json['table_number'] as String?,
        status:      json['status'] as String,
        items:       (json['items'] as List<dynamic>? ?? [])
            .where((i) => i != null)
            .map((i) => OrderItemModel.fromJson(i as Map<String, dynamic>))
            .toList(),
        notes:       json['notes'] as String?,
        createdAt:   DateTime.parse(json['created_at'] as String),
      );
}
