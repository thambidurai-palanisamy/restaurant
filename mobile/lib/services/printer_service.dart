import 'dart:convert';
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import 'package:esc_pos_utils_plus/esc_pos_utils_plus.dart';
import '../models/bill.dart';

/// Handles Bluetooth thermal printer (ESC/POS) on Android  
/// and AirPrint on iOS (handled via system print dialog).
class PrinterService {
  static final PrinterService _instance = PrinterService._();
  factory PrinterService() => _instance;
  PrinterService._();

  Future<List<BluetoothInfo>> getDevices() async {
    final paired = await PrintBluetoothThermal.pairedBluetooths;
    return paired;
  }

  Future<bool> connect(String macAddress) async {
    return PrintBluetoothThermal.connect(macPrinterAddress: macAddress);
  }

  Future<bool> isConnected() => PrintBluetoothThermal.connectionStatus;

  Future<void> printReceipt({
    required BillModel bill,
    required String restaurantName,
    String? address,
    String? phone,
    String? footer,
  }) async {
    final profile  = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm80, profile);
    final List<int> bytes = [];

    // Header
    bytes.addAll(generator.setGlobalCodeTable('CP1252'));
    bytes.addAll(generator.text(restaurantName,
        styles: const PosStyles(align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2)));
    if (address != null) bytes.addAll(generator.text(address, styles: const PosStyles(align: PosAlign.center)));
    if (phone   != null) bytes.addAll(generator.text('Ph: $phone', styles: const PosStyles(align: PosAlign.center)));
    bytes.addAll(generator.hr());

    bytes.addAll(generator.text('Bill #${bill.billNumber}', styles: const PosStyles(bold: true)));
    bytes.addAll(generator.text('Date: ${_fmtDate(bill.createdAt)}'));
    bytes.addAll(generator.hr());

    // Items
    bytes.addAll(generator.row([
      PosColumn(text: 'Item',  width: 6, styles: const PosStyles(bold: true)),
      PosColumn(text: 'Qty',   width: 2, styles: const PosStyles(bold: true, align: PosAlign.right)),
      PosColumn(text: 'Total', width: 4, styles: const PosStyles(bold: true, align: PosAlign.right)),
    ]));

    for (final item in bill.items) {
      bytes.addAll(generator.row([
        PosColumn(text: item.name,                        width: 6),
        PosColumn(text: '${item.quantity}',               width: 2, styles: const PosStyles(align: PosAlign.right)),
        PosColumn(text: _fmt(item.lineTotal),             width: 4, styles: const PosStyles(align: PosAlign.right)),
      ]));
    }

    bytes.addAll(generator.hr());

    // Totals
    bytes.addAll(_totalsRow(generator, 'Subtotal',   _fmt(bill.subtotal)));
    bytes.addAll(_totalsRow(generator, 'Tax',        _fmt(bill.taxAmount)));
    if (bill.discountAmount > 0) {
      bytes.addAll(_totalsRow(generator, 'Discount', '-${_fmt(bill.discountAmount)}'));
    }
    bytes.addAll(generator.hr());
    bytes.addAll(generator.row([
      PosColumn(text: 'TOTAL', width: 8, styles: const PosStyles(bold: true, height: PosTextSize.size2)),
      PosColumn(text: _fmt(bill.totalAmount), width: 4, styles: const PosStyles(bold: true, height: PosTextSize.size2, align: PosAlign.right)),
    ]));
    bytes.addAll(generator.hr());

    // Payments
    for (final p in bill.payments) {
      bytes.addAll(_totalsRow(generator, p.method.toUpperCase(), _fmt(p.amount)));
    }

    bytes.addAll(generator.feed(1));
    if (footer != null) {
      bytes.addAll(generator.text(footer, styles: const PosStyles(align: PosAlign.center)));
    }
    bytes.addAll(generator.feed(2));
    bytes.addAll(generator.cut());

    await PrintBluetoothThermal.writeBytes(bytes);
  }

  List<int> _totalsRow(Generator g, String label, String value) => g.row([
    PosColumn(text: label, width: 8),
    PosColumn(text: value, width: 4, styles: const PosStyles(align: PosAlign.right)),
  ]);

  String _fmt(double n) => n.toStringAsFixed(2);
  String _fmtDate(DateTime dt) =>
      '${dt.day.toString().padLeft(2,'0')}/${dt.month.toString().padLeft(2,'0')}/${dt.year} '
      '${dt.hour.toString().padLeft(2,'0')}:${dt.minute.toString().padLeft(2,'0')}';
}
