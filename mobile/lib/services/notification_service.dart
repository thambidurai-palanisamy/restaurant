import 'package:firebase_messaging/firebase_messaging.dart';

class NotificationService {
  static Future<void> initialize() async {
    final messaging = FirebaseMessaging.instance;

    await messaging.requestPermission(alert: true, badge: true, sound: true);

    // Handle foreground messages
    FirebaseMessaging.onMessage.listen((message) {
      // Show in-app notification if needed
      print('FCM foreground: ${message.notification?.title}');
    });

    // Background / terminated message handlers
    FirebaseMessaging.onBackgroundMessage(_backgroundHandler);
  }

  static Future<String?> getToken() => FirebaseMessaging.instance.getToken();
}

@pragma('vm:entry-point')
Future<void> _backgroundHandler(RemoteMessage message) async {
  // Handle background notification
  print('FCM background: ${message.notification?.title}');
}
