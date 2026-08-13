import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/billing_provider.dart';
import '../providers/menu_provider.dart';
import '../models/order.dart';
import '../models/menu_item.dart';

class BillingScreen extends StatefulWidget {
  const BillingScreen({super.key});
  @override
  State<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends State<BillingScreen> {
  final _searchCtrl = TextEditingController();
  bool _showCart    = false;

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
    return Consumer2<MenuProvider, BillingProvider>(
      builder: (context, menu, billing, _) {
        return Scaffold(
          backgroundColor: Theme.of(context).colorScheme.surface,
          body: Stack(
            children: [
              Column(children: [
                // Search bar
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: TextField(
                    controller: _searchCtrl,
                    decoration: InputDecoration(
                      hintText: 'Search menu…',
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: _searchCtrl.text.isNotEmpty
                          ? IconButton(icon: const Icon(Icons.clear),
                              onPressed: () { _searchCtrl.clear(); menu.setSearch(''); })
                          : null,
                    ),
                    onChanged: menu.setSearch,
                  ),
                ),

                // Category chips
                if (menu.categories.isNotEmpty)
                  SizedBox(
                    height: 40,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      children: [
                        _CatChip('All', null, menu),
                        ...menu.categories.map((c) => _CatChip(c['name'] as String, c['id'] as String, menu)),
                      ],
                    ),
                  ),

                // Menu grid
                Expanded(
                  child: menu.loading
                      ? const Center(child: CircularProgressIndicator())
                      : GridView.builder(
                          padding: const EdgeInsets.all(12),
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2, mainAxisSpacing: 8, crossAxisSpacing: 8,
                            childAspectRatio: 1.4,
                          ),
                          itemCount: menu.items.length,
                          itemBuilder: (_, i) => _MenuCard(menu.items[i], billing),
                        ),
                ),
              ]),

              // Cart FAB
              Positioned(
                bottom: 16, right: 16,
                child: FloatingActionButton.extended(
                  onPressed: billing.cartIsEmpty ? null : () => _showCartSheet(context, billing),
                  icon: const Icon(Icons.shopping_cart),
                  label: Text('${billing.cart.length} items · ₹${billing.total.toStringAsFixed(2)}'),
                  backgroundColor: billing.cartIsEmpty ? Colors.grey : null,
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _CatChip(String label, String? id, MenuProvider menu) => Padding(
    padding: const EdgeInsets.only(right: 8),
    child: FilterChip(
      label: Text(label),
      selected: menu.items.isNotEmpty,  // simplified; actual filter tracked in provider
      onSelected: (_) => menu.setFilter(id),
    ),
  );

  void _showCartSheet(BuildContext context, BillingProvider billing) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => ChangeNotifierProvider.value(
        value: billing,
        child: const _CartSheet(),
      ),
    );
  }
}

class _MenuCard extends StatelessWidget {
  final MenuItemModel item;
  final BillingProvider billing;
  const _MenuCard(this.item, this.billing);

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => billing.addItem(CartItem(item: item)),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text(item.isVeg ? '🟢' : '🔴', style: const TextStyle(fontSize: 10)),
              const Spacer(),
              if (item.taxRate > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  decoration: BoxDecoration(color: Colors.blue[50], borderRadius: BorderRadius.circular(4)),
                  child: Text('+${item.taxRate.toStringAsFixed(0)}%', style: const TextStyle(fontSize: 9, color: Colors.blue)),
                ),
            ]),
            const SizedBox(height: 4),
            Text(item.name, style: const TextStyle(fontWeight: FontWeight.w600), maxLines: 2, overflow: TextOverflow.ellipsis),
            const Spacer(),
            Text('₹${item.price.toStringAsFixed(2)}',
                style: TextStyle(color: Theme.of(context).colorScheme.primary, fontWeight: FontWeight.bold)),
          ]),
        ),
      ),
    );
  }
}

class _CartSheet extends StatefulWidget {
  const _CartSheet();
  @override
  State<_CartSheet> createState() => _CartSheetState();
}

class _CartSheetState extends State<_CartSheet> {
  String _selectedPayMethod = 'cash';
  bool   _processing        = false;

  @override
  Widget build(BuildContext context) {
    final billing = context.watch<BillingProvider>();
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.75,
      maxChildSize: 0.95,
      builder: (_, sc) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(children: [
          Container(width: 40, height: 4,
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(2))),
          Text('Current Bill', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
          const Divider(),
          Expanded(
            child: ListView(controller: sc, children: [
              ...billing.cart.map((c) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(c.item.name, style: const TextStyle(fontWeight: FontWeight.w500)),
                subtitle: Text('₹${c.item.price.toStringAsFixed(2)} × ${c.quantity}'),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(icon: const Icon(Icons.remove_circle_outline), iconSize: 20,
                    onPressed: () => billing.updateQty(c.item.id, -1)),
                  Text('${c.quantity}'),
                  IconButton(icon: const Icon(Icons.add_circle_outline), iconSize: 20,
                    onPressed: () => billing.updateQty(c.item.id, 1)),
                ]),
              )),
            ]),
          ),
          const Divider(),
          _TotalsRow('Subtotal', billing.subtotal),
          _TotalsRow('Tax',      billing.taxTotal),
          if (billing.discountPct > 0) _TotalsRow('Discount (${billing.discountPct.toStringAsFixed(0)}%)', -billing.discount),
          const Divider(),
          _TotalsRow('TOTAL', billing.total, bold: true),
          const SizedBox(height: 12),

          // Payment method
          DropdownButtonFormField<String>(
            value: _selectedPayMethod,
            decoration: const InputDecoration(labelText: 'Payment Method', prefixIcon: Icon(Icons.payment)),
            items: ['cash','card','upi','wallet'].map((m) =>
              DropdownMenuItem(value: m, child: Text(m.toUpperCase()))
            ).toList(),
            onChanged: (v) => setState(() => _selectedPayMethod = v!),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity, height: 50,
            child: ElevatedButton.icon(
              onPressed: _processing ? null : () => _checkout(billing),
              icon: _processing
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.check_circle),
              label: Text(_processing ? 'Processing…' : 'Confirm & Pay ₹${billing.total.toStringAsFixed(2)}'),
              style: ElevatedButton.styleFrom(backgroundColor: Colors.green, foregroundColor: Colors.white),
            ),
          ),
          const SizedBox(height: 8),
          TextButton(
            onPressed: () { billing.clearCart(); Navigator.pop(context); },
            child: const Text('Clear Bill', style: TextStyle(color: Colors.red)),
          ),
        ]),
      ),
    );
  }

  Future<void> _checkout(BillingProvider billing) async {
    setState(() => _processing = true);
    final bill = await billing.checkout(_selectedPayMethod);
    if (mounted) {
      setState(() => _processing = false);
      Navigator.pop(context);
      if (bill != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Bill #${bill.billNumber} paid successfully!'), backgroundColor: Colors.green),
        );
      }
    }
  }

  Widget _TotalsRow(String label, double value, {bool bold = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
      Text(label, style: TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal,
          fontSize: bold ? 16 : 14)),
      Text('₹${value.abs().toStringAsFixed(2)}',
          style: TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal,
              fontSize: bold ? 16 : 14,
              color: value < 0 ? Colors.red : null)),
    ]),
  );
}
