import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import 'dashboard_screen.dart';
import 'billing_screen.dart';
import 'orders_screen.dart';
import 'menu_screen.dart';
import 'reports_screen.dart';

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _currentIndex = 0;

  @override
  Widget build(BuildContext context) {
    final auth  = context.watch<AuthProvider>();
    final user  = auth.user!;
    final isMgr = user.isManager;

    final screens = [
      const DashboardScreen(),
      const BillingScreen(),
      const OrdersScreen(),
      const MenuScreen(),
      if (isMgr) const ReportsScreen(),
    ];

    final navItems = [
      const BottomNavigationBarItem(icon: Icon(Icons.dashboard), label: 'Dashboard'),
      const BottomNavigationBarItem(icon: Icon(Icons.receipt),   label: 'Billing'),
      const BottomNavigationBarItem(icon: Icon(Icons.shopping_cart), label: 'Orders'),
      const BottomNavigationBarItem(icon: Icon(Icons.restaurant_menu), label: 'Menu'),
      if (isMgr) const BottomNavigationBarItem(icon: Icon(Icons.bar_chart), label: 'Reports'),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(user.restaurantName ?? 'RestaurantOS'),
        actions: [
          PopupMenuButton<String>(
            onSelected: (v) {
              if (v == 'logout') auth.logout();
            },
            itemBuilder: (_) => [
              PopupMenuItem(
                enabled: false,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(user.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                  Text(user.role, style: const TextStyle(fontSize: 12, color: Colors.grey)),
                ]),
              ),
              const PopupMenuDivider(),
              const PopupMenuItem(value: 'logout', child: Text('Logout')),
            ],
            child: const Padding(
              padding: EdgeInsets.symmetric(horizontal: 12),
              child: CircleAvatar(radius: 16, child: Icon(Icons.person, size: 18)),
            ),
          ),
        ],
      ),
      body: IndexedStack(index: _currentIndex, children: screens),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (i) => setState(() => _currentIndex = i),
        destinations: navItems.map((item) => NavigationDestination(
          icon: item.icon,
          label: item.label!,
        )).toList(),
      ),
    );
  }
}
