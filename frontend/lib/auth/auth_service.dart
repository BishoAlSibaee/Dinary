import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

/// Thin wrapper around FirebaseAuth's phone sign-in flow. Solo-vs-bots never
/// touches this - only friends/random gate on it (see TableRoom.onAuth on
/// the server, which is where this is actually enforced).
class AuthService {
  AuthService._();
  static final instance = AuthService._();

  final _auth = FirebaseAuth.instance;

  User? get currentUser => _auth.currentUser;

  Future<void> signOut() => _auth.signOut();

  /// A fresh ID token for the signed-in user, or null if signed out. The SDK
  /// auto-refreshes the cached token if it's expired.
  Future<String?> idToken() {
    final user = _auth.currentUser;
    return user == null ? Future.value(null) : user.getIdToken();
  }

  /// Starts phone verification for [phoneNumber] (full E.164 format, e.g.
  /// "+963912345678"). [onCodeSent] fires once the SMS is on its way, with
  /// the id to pass back into [confirmCode]. [onAutoVerified] fires only on
  /// Android, when the SMS is auto-detected and sign-in completes without
  /// the user typing anything.
  Future<void> sendCode({
    required String phoneNumber,
    required void Function(String verificationId) onCodeSent,
    required void Function(String message) onError,
    void Function()? onAutoVerified,
  }) async {
    try {
      await _auth.verifyPhoneNumber(
        phoneNumber: phoneNumber,
        verificationCompleted: (credential) async {
          try {
            await _auth.signInWithCredential(credential);
            onAutoVerified?.call();
          } on FirebaseAuthException catch (e) {
            _reportError('verificationCompleted -> signIn', e, onError);
          }
        },
        verificationFailed: (e) => _reportError('verificationFailed', e, onError),
        codeSent: (verificationId, _) => onCodeSent(verificationId),
        codeAutoRetrievalTimeout: (_) {},
      );
    } catch (e, st) {
      // verifyPhoneNumber() itself can throw (e.g. reCAPTCHA/setup failure on
      // web) instead of routing through verificationFailed - make sure that
      // path surfaces a real message too, not a silently stuck spinner.
      debugPrint('AuthService.sendCode threw before codeSent: $e\n$st');
      onError('$e');
    }
  }

  /// Completes sign-in with the OTP the user typed.
  Future<void> confirmCode({required String verificationId, required String smsCode}) async {
    final credential = PhoneAuthProvider.credential(verificationId: verificationId, smsCode: smsCode);
    await _auth.signInWithCredential(credential);
  }

  void _reportError(String where, Object e, void Function(String message) onError) {
    debugPrint('AuthService.sendCode [$where]: $e');
    final message = e is FirebaseAuthException ? '${e.code}: ${e.message}' : '$e';
    onError(message);
  }
}
