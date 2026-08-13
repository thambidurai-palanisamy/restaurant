import 'package:flutter/foundation.dart';
import '../models/menu_item.dart';
import '../services/api_service.dart';
import '../services/local_db_service.dart';
import 'package:connectivity_plus/connectivity_plus.dart';

class MenuProvider extends ChangeNotifier {
  final _api     = ApiService();
  final _localDb = LocalDbService();

  List<MenuItemModel>     _items      = [];
  List<Map<String, dynamic>> _categories = [];
  bool                    _loading    = false;
  String?                 _filterCategoryId;
  String                  _search     = '';

  List<MenuItemModel>        get items      => _filteredItems;
  List<Map<String, dynamic>> get categories => _categories;
  bool                       get loading    => _loading;

  List<MenuItemModel> get _filteredItems => _items.where((i) {
    final catMatch = _filterCategoryId == null || i.categoryId == _filterCategoryId;
    final searchMatch = _search.isEmpty ||
        i.name.toLowerCase().contains(_search.toLowerCase()) ||
        (i.barcode?.contains(_search) ?? false);
    return catMatch && searchMatch;
  }).toList();

  void setFilter(String? categoryId) {
    _filterCategoryId = categoryId;
    notifyListeners();
  }

  void setSearch(String q) {
    _search = q;
    notifyListeners();
  }

  Future<void> fetchMenu() async {
    _loading = true;
    notifyListeners();

    final connectivity = await Connectivity().checkConnectivity();
    final isOnline = connectivity != ConnectivityResult.none;

    try {
      if (isOnline) {
        final [menuResp, catResp] = await Future.wait([
          _api.get('/menu?available=true'),
          _api.get('/menu/categories'),
        ]);

        final rawItems = (menuResp.data as List<dynamic>).cast<Map<String, dynamic>>();
        _items = rawItems.map(MenuItemModel.fromJson).toList();
        _categories = (catResp.data as List<dynamic>).cast<Map<String, dynamic>>();

        // Cache locally for offline use
        await _localDb.cacheMenuItems(rawItems);
      } else {
        // Offline: load from local cache
        final cached = await _localDb.getCachedMenuItems();
        _items = cached.map((row) => MenuItemModel.fromJson(row)).toList();
      }
    } catch (_) {
      // Fall back to local cache
      final cached = await _localDb.getCachedMenuItems();
      _items = cached.map((row) => MenuItemModel.fromJson(row)).toList();
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<bool> toggleAvailability(String id, bool available) async {
    try {
      await _api.patch('/menu/$id/availability', data: {'is_available': available});
      _items = _items.map((i) =>
          i.id == id ? MenuItemModel(
            id: i.id, name: i.name, description: i.description,
            price: i.price, taxRate: i.taxRate, categoryId: i.categoryId,
            categoryName: i.categoryName, isAvailable: available,
            isVeg: i.isVeg, imageUrl: i.imageUrl, barcode: i.barcode,
          ) : i
      ).toList();
      notifyListeners();
      return true;
    } catch (_) {
      return false;
    }
  }
}
