import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../l10n/dialect.dart';
import '../net/profile_api.dart';
import '../theme/app_theme.dart';
import 'complete_profile_screen.dart';

/// Phone-number sign-in (Firebase Phone Auth). Pushed modally right before a
/// guest tries to use friends/random - see home_screen.dart's `_ensureSignedIn`.
/// Pops with `true` once sign-in (and, the first time, profile completion)
/// succeeds, so the caller can continue whatever action triggered it; pops
/// with nothing/false if the player backs out.
class PhoneAuthScreen extends StatefulWidget {
  const PhoneAuthScreen({super.key, required this.serverUrl});

  final String serverUrl;

  @override
  State<PhoneAuthScreen> createState() => _PhoneAuthScreenState();
}

class _PhoneAuthScreenState extends State<PhoneAuthScreen> {
  final _phoneController = TextEditingController();
  final _codeController = TextEditingController();
  String? _verificationId;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phoneController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final phone = _phoneController.text.trim();
    if (phone.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    await AuthService.instance.sendCode(
      phoneNumber: phone,
      onCodeSent: (id) {
        if (mounted) {
          setState(() {
            _verificationId = id;
            _busy = false;
          });
        }
      },
      onError: (message) {
        if (mounted) {
          setState(() {
            _error = message;
            _busy = false;
          });
        }
      },
      onAutoVerified: _afterSignedIn,
    );
  }

  Future<void> _confirmCode() async {
    final id = _verificationId;
    final code = _codeController.text.trim();
    if (id == null || code.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AuthService.instance.confirmCode(verificationId: id, smsCode: code);
      await _afterSignedIn();
    } catch (e) {
      debugPrint('PhoneAuthScreen._confirmCode failed: $e');
      final message = e is FirebaseAuthException ? '${e.code}: ${e.message}' : '$e';
      if (mounted) {
        setState(() {
          _error = message;
          _busy = false;
        });
      }
    }
  }

  /// Sign-in just succeeded. First-time users get routed through profile
  /// completion before this screen pops `true`; returning users skip straight through.
  Future<void> _afterSignedIn() async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null || !mounted) return;
    try {
      final existing = await ProfileApi(widget.serverUrl).fetch(idToken);
      if (existing == null && mounted) {
        await Navigator.of(context).push<bool>(
          MaterialPageRoute<bool>(builder: (_) => CompleteProfileScreen(serverUrl: widget.serverUrl, idToken: idToken)),
        );
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      debugPrint('PhoneAuthScreen._afterSignedIn failed: $e');
      if (mounted) {
        setState(() {
          _error = '$e';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final awaitingCode = _verificationId != null;

    return Scaffold(
      appBar: AppBar(title: Text(d.ui('auth.title'))),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!awaitingCode) ...[
              Text(d.ui('auth.phone_hint'), style: const TextStyle(color: AppColors.textMuted)),
              const SizedBox(height: 12),
              TextField(
                controller: _phoneController,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.center,
                decoration: InputDecoration(labelText: d.ui('auth.phone_label'), prefixIcon: const Icon(Icons.phone_outlined)),
                onSubmitted: (_) => _sendCode(),
              ),
              const SizedBox(height: 16),
              FilledButton(onPressed: _busy ? null : _sendCode, child: _ButtonLabel(busy: _busy, text: d.ui('auth.send_code'))),
            ] else ...[
              Text(d.ui('auth.code_hint'), style: const TextStyle(color: AppColors.textMuted)),
              const SizedBox(height: 12),
              TextField(
                controller: _codeController,
                keyboardType: TextInputType.number,
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.center,
                maxLength: 6,
                decoration: InputDecoration(labelText: d.ui('auth.code_label'), counterText: ''),
                onSubmitted: (_) => _confirmCode(),
              ),
              const SizedBox(height: 16),
              FilledButton(onPressed: _busy ? null : _confirmCode, child: _ButtonLabel(busy: _busy, text: d.ui('auth.confirm_code'))),
              TextButton(
                onPressed: _busy ? null : () => setState(() => _verificationId = null),
                child: Text(d.ui('auth.change_number')),
              ),
            ],
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(_error!, style: const TextStyle(color: Colors.redAccent), textAlign: TextAlign.center),
              ),
          ],
        ),
      ),
    );
  }
}

class _ButtonLabel extends StatelessWidget {
  const _ButtonLabel({required this.busy, required this.text});

  final bool busy;
  final String text;

  @override
  Widget build(BuildContext context) {
    if (!busy) return Text(text);
    return const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2));
  }
}
