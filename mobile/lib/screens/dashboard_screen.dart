import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:fl_chart/fl_chart.dart';
import '../services/api_service.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});
  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _data;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final resp = await _api.get('/reports/dashboard');
      setState(() { _data = resp.data as Map<String, dynamic>; });
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_data == null) return const Center(child: Text('Failed to load dashboard'));

    final summary    = _data!['summary']    as Map<String, dynamic>? ?? {};
    final topItems   = _data!['topItems']   as List<dynamic>? ?? [];
    final recentBills = _data!['recentBills'] as List<dynamic>? ?? [];

    return RefreshIndicator(
      onRefresh: _fetch,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Summary cards
          Row(children: [
            _StatTile('Today\'s Revenue', '₹${_fmt(summary['today_revenue'])}', Icons.trending_up, Colors.blue),
            const SizedBox(width: 8),
            _StatTile('Total Bills', '${summary['total_bills'] ?? 0}', Icons.receipt, Colors.green),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            _StatTile('Total Revenue', '₹${_fmt(summary['total_revenue'])}', Icons.monetization_on, Colors.purple),
            const SizedBox(width: 8),
            _StatTile('Active', '—', Icons.table_restaurant, Colors.orange),
          ]),

          const SizedBox(height: 16),

          // Top items
          if (topItems.isNotEmpty) ...[
            Text('Top Items Today', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: SizedBox(
                  height: 180,
                  child: BarChart(BarChartData(
                    barGroups: topItems.asMap().entries.map((e) {
                      final qty = double.tryParse(e.value['sold_qty']?.toString() ?? '0') ?? 0;
                      return BarChartGroupData(x: e.key, barRods: [
                        BarChartRodData(toY: qty, color: const Color(0xFF1976D2), width: 20, borderRadius: BorderRadius.circular(4)),
                      ]);
                    }).toList(),
                    titlesData: FlTitlesData(
                      bottomTitles: AxisTitles(sideTitles: SideTitles(
                        showTitles: true,
                        getTitlesWidget: (v, _) {
                          final name = topItems[v.toInt()]['name'] as String? ?? '';
                          return Text(name.length > 8 ? '${name.substring(0,8)}…' : name,
                              style: const TextStyle(fontSize: 9));
                        },
                      )),
                      leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 28)),
                      rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                      topTitles:   AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    ),
                    borderData: FlBorderData(show: false),
                    gridData: FlGridData(show: false),
                  )),
                ),
              ),
            ),
          ],

          const SizedBox(height: 16),

          // Recent bills
          Text('Recent Bills', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          ...recentBills.take(8).map((b) => Card(
            child: ListTile(
              leading: const Icon(Icons.receipt_long),
              title: Text('Bill #${b['bill_number']}'),
              subtitle: Text(_fmtDt(b['created_at'] as String)),
              trailing: Chip(
                label: Text('₹${_fmt(b['total_amount'])}'),
                backgroundColor: b['status'] == 'paid' ? Colors.green[100] : Colors.orange[100],
              ),
            ),
          )),
        ],
      ),
    );
  }

  Widget _StatTile(String label, String value, IconData icon, Color color) => Expanded(
    child: Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(children: [
          CircleAvatar(radius: 20, backgroundColor: color.withOpacity(0.15),
            child: Icon(icon, color: color, size: 20)),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(fontSize: 11, color: Colors.grey)),
            Text(value, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          ])),
        ]),
      ),
    ),
  );

  String _fmt(dynamic n) => double.tryParse(n?.toString() ?? '0')?.toStringAsFixed(2) ?? '0.00';
  String _fmtDt(String s) {
    final dt = DateTime.tryParse(s);
    if (dt == null) return s;
    return '${dt.day}/${dt.month}/${dt.year} ${dt.hour}:${dt.minute.toString().padLeft(2,'0')}';
  }
}
