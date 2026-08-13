import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';

/// Monitors network connectivity and notifies listeners.
///
/// Usage:
///   final connectivity = ConnectivityService();
///   connectivity.onConnected(() => syncService.sync());
///   connectivity.onDisconnected(() => showOfflineBanner());
class ConnectivityService {
  static final ConnectivityService _instance = ConnectivityService._();
  factory ConnectivityService() => _instance;
  ConnectivityService._();

  final _connectivity = Connectivity();
  late final StreamController<bool> _controller =
      StreamController<bool>.broadcast();

  bool _isOnline = true;

  bool get isOnline => _isOnline;

  /// Broadcast stream of online (true) / offline (false) transitions.
  Stream<bool> get onStatusChange => _controller.stream;

  StreamSubscription<List<ConnectivityResult>>? _sub;

  /// Start listening to connectivity changes.
  /// Call once on app startup.
  Future<void> start() async {
    // Check initial status
    final results = await _connectivity.checkConnectivity();
    _isOnline = _hasConnection(results);

    _sub = _connectivity.onConnectivityChanged.listen((results) {
      final online = _hasConnection(results);
      if (online != _isOnline) {
        _isOnline = online;
        _controller.add(online);
      }
    });
  }

  bool _hasConnection(List<ConnectivityResult> results) {
    return results.any((r) =>
        r == ConnectivityResult.mobile ||
        r == ConnectivityResult.wifi ||
        r == ConnectivityResult.ethernet);
  }

  /// Register a callback when connectivity is restored.
  StreamSubscription<bool> onConnected(void Function() callback) {
    return onStatusChange
        .where((online) => online)
        .listen((_) => callback());
  }

  /// Register a callback when connectivity is lost.
  StreamSubscription<bool> onDisconnected(void Function() callback) {
    return onStatusChange
        .where((online) => !online)
        .listen((_) => callback());
  }

  void dispose() {
    _sub?.cancel();
    _controller.close();
  }
}
