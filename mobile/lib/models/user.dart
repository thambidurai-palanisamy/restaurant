class UserModel {
  final String id;
  final String name;
  final String? email;
  final String? phone;
  final String role;
  final String restaurantId;
  final String? restaurantName;

  const UserModel({
    required this.id,
    required this.name,
    this.email,
    this.phone,
    required this.role,
    required this.restaurantId,
    this.restaurantName,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) => UserModel(
        id:             json['id'] as String,
        name:           json['name'] as String,
        email:          json['email'] as String?,
        phone:          json['phone'] as String?,
        role:           json['role'] as String,
        restaurantId:   json['restaurant_id'] as String,
        restaurantName: json['restaurant_name'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id':              id,
        'name':            name,
        'email':           email,
        'phone':           phone,
        'role':            role,
        'restaurant_id':   restaurantId,
        'restaurant_name': restaurantName,
      };

  bool get isAdmin    => role == 'admin'   || role == 'super_admin';
  bool get isManager  => role == 'manager' || isAdmin;
  bool get isCashier  => role == 'cashier' || isManager;
  bool get isService  => role == 'service';
}
