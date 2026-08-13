import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey  = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passCtrl  = TextEditingController();
  bool _loading    = false;
  bool _showPass   = false;
  bool _usePinMode = false;
  final _restCtrl  = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _pinCtrl   = TextEditingController();

  @override
  void dispose() {
    _emailCtrl.dispose(); _passCtrl.dispose();
    _restCtrl.dispose(); _phoneCtrl.dispose(); _pinCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);
    final auth = context.read<AuthProvider>();

    bool ok;
    if (_usePinMode) {
      ok = await auth.pinLogin(
        restaurantId: _restCtrl.text.trim(),
        phone:        _phoneCtrl.text.trim(),
        pin:          _pinCtrl.text.trim(),
      );
    } else {
      ok = await auth.login(
        email:    _emailCtrl.text.trim(),
        password: _passCtrl.text,
      );
    }

    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.error ?? 'Login failed'), backgroundColor: Colors.red),
      );
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: theme.colorScheme.primary,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Form(
                  key: _formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.restaurant_menu, size: 56, color: Color(0xFF1976D2)),
                      const SizedBox(height: 8),
                      Text('RestaurantOS',
                          style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      Text('Sign in to continue',
                          style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey)),
                      const SizedBox(height: 24),

                      // Toggle login mode
                      SegmentedButton<bool>(
                        segments: const [
                          ButtonSegment(value: false, label: Text('Email'), icon: Icon(Icons.email)),
                          ButtonSegment(value: true,  label: Text('PIN'),   icon: Icon(Icons.pin)),
                        ],
                        selected: {_usePinMode},
                        onSelectionChanged: (s) => setState(() => _usePinMode = s.first),
                      ),
                      const SizedBox(height: 20),

                      if (!_usePinMode) ...[
                        TextFormField(
                          controller: _emailCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Email', prefixIcon: Icon(Icons.email_outlined)),
                          keyboardType: TextInputType.emailAddress,
                          validator: (v) => (v?.contains('@') ?? false) ? null : 'Enter valid email',
                        ),
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: _passCtrl,
                          decoration: InputDecoration(
                            labelText: 'Password', prefixIcon: const Icon(Icons.lock_outline),
                            suffixIcon: IconButton(
                              icon: Icon(_showPass ? Icons.visibility_off : Icons.visibility),
                              onPressed: () => setState(() => _showPass = !_showPass),
                            ),
                          ),
                          obscureText: !_showPass,
                          validator: (v) => (v?.isNotEmpty ?? false) ? null : 'Enter password',
                        ),
                      ] else ...[
                        TextFormField(
                          controller: _restCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Restaurant ID (UUID)', prefixIcon: Icon(Icons.store_outlined)),
                          validator: (v) => (v?.isNotEmpty ?? false) ? null : 'Required',
                        ),
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: _phoneCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Phone', prefixIcon: Icon(Icons.phone_outlined)),
                          keyboardType: TextInputType.phone,
                          validator: (v) => (v?.isNotEmpty ?? false) ? null : 'Required',
                        ),
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: _pinCtrl,
                          decoration: const InputDecoration(
                            labelText: 'PIN', prefixIcon: Icon(Icons.dialpad)),
                          keyboardType: TextInputType.number,
                          maxLength: 6,
                          obscureText: true,
                          validator: (v) => (v?.length ?? 0) >= 4 ? null : 'Enter 4-6 digit PIN',
                        ),
                      ],

                      const SizedBox(height: 24),
                      SizedBox(
                        width: double.infinity, height: 50,
                        child: ElevatedButton(
                          onPressed: _loading ? null : _submit,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF1976D2),
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          child: _loading
                              ? const SizedBox(width: 20, height: 20,
                                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                              : const Text('Sign In', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
