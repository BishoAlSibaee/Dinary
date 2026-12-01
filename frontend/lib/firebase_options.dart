import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

/// Hand-written (not `flutterfire configure`-generated) since only two
/// platforms are wired up: Android reads its config natively from
/// android/app/google-services.json (registered in the Firebase console with
/// package `com.dinari.app`) via the Google Services Gradle plugin, so
/// `Firebase.initializeApp()` needs no explicit options there. Web has no
/// such native file, so it needs this project's Web app config directly.
class DefaultFirebaseOptions {
  static FirebaseOptions? get currentPlatform => kIsWeb ? web : null;

  static const web = FirebaseOptions(
    apiKey: 'AIzaSyAVki46fATLKtXn8w0hGtwOI3d_ONUAZqk',
    authDomain: 'fir-almobawabah.firebaseapp.com',
    projectId: 'firebase-almobawabah',
    storageBucket: 'firebase-almobawabah.firebasestorage.app',
    messagingSenderId: '360664498089',
    appId: '1:360664498089:web:50f6dcbd17c9ffca310eb8',
  );
}
