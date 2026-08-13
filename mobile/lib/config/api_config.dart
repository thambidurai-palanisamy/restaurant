class ApiConfig {
  // Change this to your server IP/domain before building
  static const String baseUrl = 'http://10.0.2.2:5000/api/v1'; // Android emulator → localhost
  // For physical device use: 'http://192.168.1.100:5000/api/v1'
  // For production: 'https://your-domain.com/api/v1'

  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 30);

  static const String tokenKey   = 'rms_token';
  static const String refreshKey = 'rms_refresh_token';
  static const String userKey    = 'rms_user';

  // WebSocket URL
  static const String socketUrl  = 'http://10.0.2.2:5000';
}
