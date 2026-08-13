import 'dart:convert';
import '../models/user.dart';
import 'api_service.dart';
import '../config/api_config.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class AuthService {
  static final AuthService _instance = AuthService._();
  factory AuthService() => _instance;
  AuthService._();

  final _api     = ApiService();
  final _storage = const FlutterSecureStorage();

  Future<UserModel> login({String? email, String? phone, required String password}) async {
    final resp = await _api.post('/auth/login', data: {
      if (email != null) 'email': email,
      if (phone != null) 'phone': phone,
      'password': password,
    });

    final token   = resp.data['token']         as String;
    final refresh = resp.data['refresh_token'] as String;
    await _api.saveToken(token, refresh);

    final user = UserModel.fromJson(resp.data['user'] as Map<String, dynamic>);
    await _storage.write(key: ApiConfig.userKey, value: jsonEncode(user.toJson()));
    return user;
  }

  Future<UserModel> pinLogin({
    required String restaurantId,
    required String phone,
    required String pin,
  }) async {
    final resp = await _api.post('/auth/pin-login', data: {
      'restaurant_id': restaurantId,
      'phone': phone,
      'pin': pin,
    });
    final token = resp.data['token'] as String;
    await _storage.write(key: ApiConfig.tokenKey, value: token);

    final user = UserModel.fromJson(resp.data['user'] as Map<String, dynamic>);
    await _storage.write(key: ApiConfig.userKey, value: jsonEncode(user.toJson()));
    return user;
  }

  Future<UserModel?> tryAutoLogin() async {
    final token    = await _storage.read(key: ApiConfig.tokenKey);
    final userJson = await _storage.read(key: ApiConfig.userKey);
    if (token == null || userJson == null) return null;

    try {
      final resp = await _api.get('/auth/me');
      final user = UserModel.fromJson(resp.data as Map<String, dynamic>);
      await _storage.write(key: ApiConfig.userKey, value: jsonEncode(user.toJson()));
      return user;
    } catch (_) {
      await _storage.deleteAll();
      return null;
    }
  }

  Future<void> logout() async {
    try { await _api.post('/auth/logout'); } catch (_) {}
    await _api.clearTokens();
  }
}
