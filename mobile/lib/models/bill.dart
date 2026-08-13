class BillItemModel {
  final String  id;
  final String  name;
  final double  price;
  final double  taxRate;
  final int     quantity;
  final double  lineTotal;
  final double  taxTotal;

  const BillItemModel({
    required this.id,
    required this.name,
    required this.price,
    this.taxRate = 0,
    required this.quantity,
    required this.lineTotal,
    this.taxTotal = 0,
  });

  factory BillItemModel.fromJson(Map<String, dynamic> json) => BillItemModel(
        id:        json['id'] as String,
        name:      json['name'] as String,
        price:     double.parse(json['price'].toString()),
        taxRate:   double.parse((json['tax_rate'] ?? 0).toString()),
        quantity:  json['quantity'] as int,
        lineTotal: double.parse(json['line_total'].toString()),
        taxTotal:  double.parse((json['tax_total'] ?? 0).toString()),
      );
}

class PaymentModel {
  final String  id;
  final String  method;
  final double  amount;
  final String? reference;

  const PaymentModel({
    required this.id,
    required this.method,
    required this.amount,
    this.reference,
  });

  factory PaymentModel.fromJson(Map<String, dynamic> json) => PaymentModel(
        id:        json['id'] as String,
        method:    json['method'] as String,
        amount:    double.parse(json['amount'].toString()),
        reference: json['reference'] as String?,
      );
}

class BillModel {
  final String  id;
  final int     billNumber;
  final double  subtotal;
  final double  discountAmount;
  final double  taxAmount;
  final double  totalAmount;
  final String  status;
  final List<BillItemModel>  items;
  final List<PaymentModel>   payments;
  final DateTime createdAt;

  const BillModel({
    required this.id,
    required this.billNumber,
    required this.subtotal,
    this.discountAmount = 0,
    required this.taxAmount,
    required this.totalAmount,
    required this.status,
    required this.items,
    required this.payments,
    required this.createdAt,
  });

  factory BillModel.fromJson(Map<String, dynamic> json) => BillModel(
        id:             json['id'] as String,
        billNumber:     json['bill_number'] as int,
        subtotal:       double.parse(json['subtotal'].toString()),
        discountAmount: double.parse((json['discount_amount'] ?? 0).toString()),
        taxAmount:      double.parse(json['tax_amount'].toString()),
        totalAmount:    double.parse(json['total_amount'].toString()),
        status:         json['status'] as String,
        items:          (json['items'] as List<dynamic>? ?? [])
            .map((i) => BillItemModel.fromJson(i as Map<String, dynamic>))
            .toList(),
        payments:       (json['payments'] as List<dynamic>? ?? [])
            .map((p) => PaymentModel.fromJson(p as Map<String, dynamic>))
            .toList(),
        createdAt:      DateTime.parse(json['created_at'] as String),
      );

  double get paidAmount => payments.fold(0.0, (s, p) => s + p.amount);
  double get dueAmount  => totalAmount - paidAmount;
}
