import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../config/api_config.dart';

class ApiService {
  static final ApiService _instance = ApiService._internal();
  factory ApiService() => _instance;
  ApiService._internal();

  final _storage = const FlutterSecureStorage();

  late final Dio _dio = Dio(BaseOptions(
    baseUrl:        ApiConfig.baseUrl,
    connectTimeout: ApiConfig.connectTimeout,
    receiveTimeout: ApiConfig.receiveTimeout,
    headers:        {'Content-Type': 'application/json'},
  ))..interceptors.addAll([
      // Attach JWT
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _storage.read(key: ApiConfig.tokenKey);
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          if (error.response?.statusCode == 401) {
            // Try refresh
            final refreshToken = await _storage.read(key: ApiConfig.refreshKey);
            if (refreshToken != null) {
              try {
                final resp = await Dio().post(
                  '${ApiConfig.baseUrl}/auth/refresh',
                  data: {'refresh_token': refreshToken},
                );
                final newToken = resp.data['token'] as String;
                await _storage.write(key: ApiConfig.tokenKey, value: newToken);
                error.requestOptions.headers['Authorization'] = 'Bearer $newToken';
                handler.resolve(await _dio.fetch(error.requestOptions));
                return;
              } catch (_) {
                await _storage.deleteAll();
              }
            }
          }
          handler.next(error);
        },
      ),
      LogInterceptor(requestBody: false, responseBody: false),
    ]);

  Future<Response> get(String path, {Map<String, dynamic>? params}) =>
      _dio.get(path, queryParameters: params);

  Future<Response> post(String path, {dynamic data}) =>
      _dio.post(path, data: data);

  Future<Response> put(String path, {dynamic data}) =>
      _dio.put(path, data: data);

  Future<Response> patch(String path, {dynamic data}) =>
      _dio.patch(path, data: data);

  Future<Response> delete(String path) => _dio.delete(path);

  Future<void> saveToken(String token, String refresh) async {
    await _storage.write(key: ApiConfig.tokenKey,   value: token);
    await _storage.write(key: ApiConfig.refreshKey, value: refresh);
  }

  Future<String?> getToken() => _storage.read(key: ApiConfig.tokenKey);

  Future<void> clearTokens() => _storage.deleteAll();
}
