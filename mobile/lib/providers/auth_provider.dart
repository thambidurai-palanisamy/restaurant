import 'package:flutter/foundation.dart';
import '../models/user.dart';
import '../services/auth_service.dart';

class AuthProvider extends ChangeNotifier {
  final _authService = AuthService();

  UserModel? _user;
  bool       _isLoading = true;
  String?    _error;

  UserModel? get user      => _user;
  bool       get isLoggedIn => _user != null;
  bool       get isLoading  => _isLoading;
  String?    get error      => _error;

  AuthProvider() { _tryAutoLogin(); }

  Future<void> _tryAutoLogin() async {
    try {
      _user = await _authService.tryAutoLogin();
    } catch (_) {
      _user = null;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<bool> login({String? email, String? phone, required String password}) async {
    _error = null;
    try {
      _user = await _authService.login(email: email, phone: phone, password: password);
      notifyListeners();
      return true;
    } catch (e) {
      _error = _parseError(e);
      notifyListeners();
      return false;
    }
  }

  Future<bool> pinLogin({
    required String restaurantId,
    required String phone,
    required String pin,
  }) async {
    _error = null;
    try {
      _user = await _authService.pinLogin(
        restaurantId: restaurantId, phone: phone, pin: pin);
      notifyListeners();
      return true;
    } catch (e) {
      _error = _parseError(e);
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    await _authService.logout();
    _user = null;
    notifyListeners();
  }

  String _parseError(dynamic e) {
    final msg = e?.response?.data?['error'] as String?;
    return msg ?? e.toString();
  }
}
