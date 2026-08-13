class MenuItemModel {
  final String id;
  final String name;
  final String? description;
  final double price;
  final double taxRate;
  final String? categoryId;
  final String? categoryName;
  final bool isAvailable;
  final bool isVeg;
  final String? imageUrl;
  final String? barcode;

  const MenuItemModel({
    required this.id,
    required this.name,
    this.description,
    required this.price,
    this.taxRate = 0,
    this.categoryId,
    this.categoryName,
    this.isAvailable = true,
    this.isVeg = true,
    this.imageUrl,
    this.barcode,
  });

  factory MenuItemModel.fromJson(Map<String, dynamic> json) => MenuItemModel(
        id:           json['id'] as String,
        name:         json['name'] as String,
        description:  json['description'] as String?,
        price:        double.parse(json['price'].toString()),
        taxRate:      double.parse((json['tax_rate'] ?? 0).toString()),
        categoryId:   json['category_id'] as String?,
        categoryName: json['category_name'] as String?,
        isAvailable:  json['is_available'] as bool? ?? true,
        isVeg:        json['is_veg'] as bool? ?? true,
        imageUrl:     json['image_url'] as String?,
        barcode:      json['barcode'] as String?,
      );

  double get priceWithTax => price + (price * taxRate / 100);
}
