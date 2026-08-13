import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  final _api = ApiService();
  int    _tabIndex = 0;
  DateTime _from = DateTime.now().copyWith(day: 1);
  DateTime _to   = DateTime.now();
  List<dynamic>? _data;
  Map<String, dynamic>? _dashboard;
  bool _loading = false;

  final _tabs = ['Sales', 'Items', 'Payments', 'Hourly'];

  @override
  void initState() { super.initState(); _fetchDashboard(); _fetchReport(); }

  Future<void> _fetchDashboard() async {
    final resp = await _api.get('/reports/dashboard');
    if (mounted) setState(() => _dashboard = resp.data as Map<String, dynamic>);
  }

  Future<void> _fetchReport() async {
    setState(() { _loading = true; _data = null; });
    final fmt = DateFormat('yyyy-MM-dd');
    final endpoints = ['sales', 'items', 'payments', 'hourly'];
    try {
      final resp = await _api.get(
        '/reports/${endpoints[_tabIndex]}',
        params: {'from': fmt.format(_from), 'to': fmt.format(_to)},
      );
      if (mounted) setState(() => _data = resp.data as List<dynamic>);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Reports'),
        actions: [
          IconButton(icon: const Icon(Icons.calendar_today), onPressed: _pickDateRange),
          IconButton(icon: const Icon(Icons.refresh), onPressed: _fetchReport),
        ],
        bottom: TabBar(
          tabs: _tabs.map((t) => Tab(text: t)).toList(),
          onTap: (i) { setState(() => _tabIndex = i); _fetchReport(); },
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _buildBody(),
    );
  }

  Widget _buildBody() {
    final summary = _dashboard?['summary'] as Map<String, dynamic>?;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Summary banner
        if (summary != null)
          Card(
            color: Theme.of(context).colorScheme.primaryContainer,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
                _SummaryTile('Bills', '${summary['total_bills'] ?? 0}'),
                _SummaryTile('Revenue', '₹${_fmt(summary['total_revenue'])}'),
                _SummaryTile('Today', '₹${_fmt(summary['today_revenue'])}'),
              ]),
            ),
          ),
        const SizedBox(height: 16),

        if (_data == null || _data!.isEmpty)
          const Center(child: Padding(
            padding: EdgeInsets.all(32),
            child: Text('No data for selected period', style: TextStyle(color: Colors.grey)),
          ))
        else ...[
          // Sales tab → area chart
          if (_tabIndex == 0) _buildSalesChart(),
          if (_tabIndex == 1) _buildItemsTable(),
          if (_tabIndex == 2) _buildPaymentsChart(),
          if (_tabIndex == 3) _buildHourlyChart(),
        ],
      ],
    );
  }

  Widget _buildSalesChart() {
    final spots = (_data ?? []).asMap().entries.map((e) {
      final rev = double.tryParse(e.value['total_revenue']?.toString() ?? '0') ?? 0;
      return FlSpot(e.key.toDouble(), rev);
    }).toList();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Daily Revenue', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          SizedBox(
            height: 200,
            child: LineChart(LineChartData(
              lineBarsData: [LineChartBarData(
                spots: spots.isEmpty ? [const FlSpot(0, 0)] : spots,
                isCurved: true, color: const Color(0xFF1976D2),
                belowBarData: BarAreaData(show: true, color: const Color(0x331976D2)),
                dotData: FlDotData(show: false),
              )],
              titlesData: FlTitlesData(
                leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 40)),
                bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                topTitles:   AxisTitles(sideTitles: SideTitles(showTitles: false)),
              ),
              borderData: FlBorderData(show: false),
              gridData: FlGridData(show: true, drawVerticalLine: false),
            )),
          ),
        ]),
      ),
    );
  }

  Widget _buildItemsTable() => Card(
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Item-wise Sales', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
        const Divider(),
        ...(_data ?? []).map((r) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            Expanded(child: Text(r['name'] as String, style: const TextStyle(fontWeight: FontWeight.w500))),
            Text('${r['qty_sold']} · ₹${_fmt(r['revenue'])}',
                style: const TextStyle(color: Colors.grey)),
          ]),
        )),
      ]),
    ),
  );

  Widget _buildPaymentsChart() {
    final data = (_data ?? []).where((r) => (double.tryParse(r['total_amount']?.toString() ?? '0') ?? 0) > 0).toList();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Payment Methods', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          SizedBox(
            height: 200,
            child: PieChart(PieChartData(
              sections: data.asMap().entries.map((e) {
                final colors = [Colors.blue, Colors.red, Colors.orange, Colors.green];
                return PieChartSectionData(
                  value: double.tryParse(e.value['total_amount']?.toString() ?? '0') ?? 0,
                  title: (e.value['method'] as String).toUpperCase(),
                  color: colors[e.key % colors.length],
                  radius: 80, titleStyle: const TextStyle(fontSize: 11, color: Colors.white, fontWeight: FontWeight.bold),
                );
              }).toList(),
              sectionsSpace: 2,
            )),
          ),
          const SizedBox(height: 12),
          ...data.map((r) => Row(children: [
            Expanded(child: Text((r['method'] as String).toUpperCase())),
            Text('${r['txn_count']} txns · ₹${_fmt(r['total_amount'])}'),
          ])),
        ]),
      ),
    );
  }

  Widget _buildHourlyChart() {
    final groups = (_data ?? []).asMap().entries.map((e) {
      final rev = double.tryParse(e.value['revenue']?.toString() ?? '0') ?? 0;
      return BarChartGroupData(x: e.key, barRods: [
        BarChartRodData(toY: rev, color: Colors.orange, width: 14, borderRadius: BorderRadius.circular(3)),
      ]);
    }).toList();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Hourly Sales', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          SizedBox(
            height: 200,
            child: BarChart(BarChartData(
              barGroups: groups,
              titlesData: FlTitlesData(
                bottomTitles: AxisTitles(sideTitles: SideTitles(
                  showTitles: true,
                  getTitlesWidget: (v, _) {
                    final idx = v.toInt();
                    if (idx >= 0 && idx < (_data?.length ?? 0)) {
                      return Text('${_data![idx]['hour']}h', style: const TextStyle(fontSize: 9));
                    }
                    return const SizedBox();
                  },
                )),
                leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 40)),
                rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                topTitles:   AxisTitles(sideTitles: SideTitles(showTitles: false)),
              ),
              borderData: FlBorderData(show: false),
              gridData: FlGridData(show: false),
            )),
          ),
        ]),
      ),
    );
  }

  Future<void> _pickDateRange() async {
    final range = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
      initialDateRange: DateTimeRange(start: _from, end: _to),
    );
    if (range != null) {
      setState(() { _from = range.start; _to = range.end; });
      _fetchReport();
    }
  }

  Widget _SummaryTile(String label, String value) => Column(children: [
    Text(value, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
    Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey)),
  ]);

  String _fmt(dynamic n) => double.tryParse(n?.toString() ?? '0')?.toStringAsFixed(2) ?? '0.00';
}
