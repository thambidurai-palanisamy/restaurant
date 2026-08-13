import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../providers/menu_provider.dart';
import '../models/menu_item.dart';

class MenuScreen extends StatefulWidget {
  const MenuScreen({super.key});
  @override
  State<MenuScreen> createState() => _MenuScreenState();
}

class _MenuScreenState extends State<MenuScreen> {
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<MenuProvider>().fetchMenu();
    });
  }

  @override
  void dispose() { _searchCtrl.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Menu'),
        actions: [
          IconButton(
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: _openScanner,
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => context.read<MenuProvider>().fetchMenu(),
          ),
        ],
      ),
      body: Consumer<MenuProvider>(
        builder: (context, menu, _) {
          return Column(children: [
            Padding(
              padding: const EdgeInsets.all(12),
              child: TextField(
                controller: _searchCtrl,
                decoration: const InputDecoration(
                  hintText: 'Search items or scan barcode…',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged: menu.setSearch,
              ),
            ),
            // Category filter
            if (menu.categories.isNotEmpty)
              SizedBox(
                height: 40,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        label: const Text('All'),
                        selected: true,
                        onSelected: (_) => menu.setFilter(null),
                      ),
                    ),
                    ...menu.categories.map((c) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        label: Text(c['name'] as String),
                        selected: false,
                        onSelected: (_) => menu.setFilter(c['id'] as String),
                      ),
                    )),
                  ],
                ),
              ),

            Expanded(
              child: menu.loading
                  ? const Center(child: CircularProgressIndicator())
                  : RefreshIndicator(
                      onRefresh: menu.fetchMenu,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(12),
                        itemCount: menu.items.length,
                        separatorBuilder: (_, __) => const Divider(height: 1),
                        itemBuilder: (_, i) => _MenuItemTile(menu.items[i], menu),
                      ),
                    ),
            ),
          ]);
        },
      ),
    );
  }

  void _openScanner() {
    showModalBottomSheet(
      context: context,
      builder: (_) => SizedBox(
        height: 300,
        child: MobileScanner(
          onDetect: (capture) {
            final barcode = capture.barcodes.firstOrNull?.rawValue;
            if (barcode != null) {
              Navigator.pop(context);
              context.read<MenuProvider>().setSearch(barcode);
            }
          },
        ),
      ),
    );
  }
}

class _MenuItemTile extends StatelessWidget {
  final MenuItemModel item;
  final MenuProvider  menu;
  const _MenuItemTile(this.item, this.menu);

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: CircleAvatar(
        backgroundColor: item.isVeg ? Colors.green[50] : Colors.red[50],
        child: Text(item.isVeg ? '🟢' : '🔴', style: const TextStyle(fontSize: 18)),
      ),
      title: Text(item.name, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: Text(
        '${item.categoryName ?? 'Uncategorized'} · Tax: ${item.taxRate.toStringAsFixed(0)}%',
        style: const TextStyle(fontSize: 12),
      ),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        Text('₹${item.price.toStringAsFixed(2)}',
            style: TextStyle(color: Theme.of(context).colorScheme.primary, fontWeight: FontWeight.bold)),
        const SizedBox(width: 8),
        Switch(
          value: item.isAvailable,
          onChanged: (v) => menu.toggleAvailability(item.id, v),
          materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
        ),
      ]),
    );
  }
}
