import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/order_provider.dart';
import '../providers/menu_provider.dart';
import '../models/order.dart';

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> with SingleTickerProviderStateMixin {
  late final TabController _tab;
  final _statuses = ['pending', 'in_progress', 'ready', 'served'];

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: _statuses.length, vsync: this);
    _tab.addListener(() => setState(() {}));
    WidgetsBinding.instance.addPostFrameCallback((_) => _fetchCurrent());
  }

  @override
  void dispose() { _tab.dispose(); super.dispose(); }

  void _fetchCurrent() {
    context.read<OrderProvider>().fetchOrders(status: _statuses[_tab.index]);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Orders'),
        bottom: TabBar(
          controller: _tab,
          onTap: (_) => _fetchCurrent(),
          isScrollable: true,
          tabs: _statuses.map((s) => Tab(text: s.replaceAll('_', ' ').toUpperCase())).toList(),
        ),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _fetchCurrent),
          IconButton(
            icon: const Icon(Icons.add),
            onPressed: () => _showNewOrderSheet(context),
          ),
        ],
      ),
      body: Consumer<OrderProvider>(
        builder: (context, orders, _) {
          if (orders.loading) return const Center(child: CircularProgressIndicator());
          final list = orders.orders;
          if (list.isEmpty) {
            return Center(child: Text('No ${_statuses[_tab.index].replaceAll('_',' ')} orders',
                style: const TextStyle(color: Colors.grey)));
          }
          return RefreshIndicator(
            onRefresh: _fetchCurrent,
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: list.length,
              itemBuilder: (_, i) => _OrderCard(list[i], orders),
            ),
          );
        },
      ),
    );
  }

  void _showNewOrderSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => const _NewOrderSheet(),
    );
  }
}

class _OrderCard extends StatelessWidget {
  final OrderModel order;
  final OrderProvider provider;
  const _OrderCard(this.order, this.provider);

  static const _colors = {
    'pending':     Colors.orange,
    'in_progress': Colors.blue,
    'ready':       Colors.green,
    'served':      Colors.grey,
    'cancelled':   Colors.red,
  };

  @override
  Widget build(BuildContext context) {
    final color = _colors[order.status] ?? Colors.grey;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Text('Order #${order.orderNumber}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            const Spacer(),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
              decoration: BoxDecoration(color: color.withOpacity(0.15), borderRadius: BorderRadius.circular(20)),
              child: Text(order.status.replaceAll('_',' ').toUpperCase(),
                  style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 11)),
            ),
          ]),
          if (order.tableNumber != null) Text('Table: ${order.tableNumber}',
              style: const TextStyle(color: Colors.grey, fontSize: 13)),
          const Divider(height: 16),
          ...order.items.map((item) => Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(children: [
              Text('${item.quantity}×', style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.blue)),
              const SizedBox(width: 6),
              Expanded(child: Text(item.name)),
              if (item.isServed) const Icon(Icons.check_circle, color: Colors.green, size: 16),
            ]),
          )),
          const SizedBox(height: 8),
          Row(children: [
            if (order.status == 'pending')
              _ActionBtn('Send KOT', Colors.orange, Icons.send,
                  () => provider.sendKot(order.id)),
            if (order.status == 'in_progress')
              _ActionBtn('Mark Ready', Colors.green, Icons.done,
                  () => provider.updateStatus(order.id, 'ready')),
            if (order.status == 'ready')
              _ActionBtn('Mark Served', Colors.blue, Icons.restaurant,
                  () => provider.updateStatus(order.id, 'served')),
            const Spacer(),
            Text(
              '${order.createdAt.hour.toString().padLeft(2,'0')}:${order.createdAt.minute.toString().padLeft(2,'0')}',
              style: const TextStyle(color: Colors.grey, fontSize: 12),
            ),
          ]),
        ]),
      ),
    );
  }

  Widget _ActionBtn(String label, Color color, IconData icon, VoidCallback onTap) =>
    ElevatedButton.icon(
      onPressed: onTap,
      icon: Icon(icon, size: 16),
      label: Text(label),
      style: ElevatedButton.styleFrom(
        backgroundColor: color, foregroundColor: Colors.white,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        textStyle: const TextStyle(fontSize: 12),
      ),
    );
}

// ── New Order Sheet ────────────────────────────────────────────────────────────
class _NewOrderSheet extends StatefulWidget {
  const _NewOrderSheet();
  @override
  State<_NewOrderSheet> createState() => _NewOrderSheetState();
}

class _NewOrderSheetState extends State<_NewOrderSheet> {
  final Map<String, int> _selected = {}; // menu_item_id → qty
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<MenuProvider>().fetchMenu();
    });
  }

  @override
  Widget build(BuildContext context) {
    final menu = context.watch<MenuProvider>();
    return DraggableScrollableSheet(
      expand: false, maxChildSize: 0.92, initialChildSize: 0.75,
      builder: (_, sc) => Padding(
        padding: const EdgeInsets.all(12),
        child: Column(children: [
          Text('New Order', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
          const Divider(),
          Expanded(
            child: ListView.builder(
              controller: sc,
              itemCount: menu.items.length,
              itemBuilder: (_, i) {
                final item = menu.items[i];
                final qty  = _selected[item.id] ?? 0;
                return ListTile(
                  title: Text(item.name),
                  subtitle: Text('₹${item.price.toStringAsFixed(2)}'),
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    IconButton(icon: const Icon(Icons.remove_circle_outline),
                      onPressed: qty > 0 ? () => setState(() {
                        _selected[item.id] = (qty - 1);
                        if (_selected[item.id] == 0) _selected.remove(item.id);
                      }) : null),
                    Text('$qty', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                    IconButton(icon: const Icon(Icons.add_circle),
                      onPressed: () => setState(() => _selected[item.id] = qty + 1)),
                  ]),
                );
              },
            ),
          ),
          SafeArea(
            child: SizedBox(
              width: double.infinity, height: 50,
              child: ElevatedButton(
                onPressed: (_selected.isEmpty || _submitting) ? null : _submit,
                child: Text(_submitting ? 'Placing…' : 'Place Order (${_selected.values.fold(0, (a, b) => a + b)} items)'),
              ),
            ),
          ),
        ]),
      ),
    );
  }

  Future<void> _submit() async {
    setState(() => _submitting = true);
    final menu = context.read<MenuProvider>();
    final orders = context.read<OrderProvider>();
    final cartItems = _selected.entries.map((e) {
      final item = menu.items.firstWhere((i) => i.id == e.key);
      return CartItem(item: item, quantity: e.value);
    }).toList();

    final order = await orders.createOrder(cartItems: cartItems);
    if (mounted) {
      setState(() => _submitting = false);
      Navigator.pop(context);
      if (order != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Order #${order.orderNumber} placed!'), backgroundColor: Colors.green),
        );
      }
    }
  }
}
