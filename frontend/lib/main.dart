import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'config.dart';
import 'firebase_options.dart';
import 'l10n/dialect.dart';
import 'l10n/dialect_detection.dart';
import 'screens/splash_screen.dart';
import 'services/push_service.dart';
import 'theme/app_theme.dart';

/// Pushes the invited table straight in when a room-invite notification is
/// tapped - works from any app state (foreground/background/terminated).
final rootNavigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
  await PushService.instance.init(navigatorKey: rootNavigatorKey, serverUrl: defaultServerUrl);

  // Best guess before any network call: a previously saved explicit choice,
  // else the device's own region setting, else the app default. SplashScreen
  // corrects this once a signed-in player's actual profile (dialect override
  // or country) loads, if it turns out to differ.
  final prefs = await SharedPreferences.getInstance();
  final initialDialectId = prefs.getString(dialectPrefsKey) ?? detectDeviceDialectId() ?? Dialect.defaultId;
  final dialect = await Dialect.load(initialDialectId);
  final dialectController = DialectController(dialect);

  runApp(DinariApp(dialectController: dialectController));
}

class DinariApp extends StatelessWidget {
  const DinariApp({super.key, required this.dialectController});

  final DialectController dialectController;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Dialect>(
      valueListenable: dialectController,
      builder: (context, dialect, child) => DialectScope(
        dialect: dialect,
        controller: dialectController,
        child: MaterialApp(
          navigatorKey: rootNavigatorKey,
          title: dialect.ui('app.title'),
          debugShowCheckedModeBanner: false,
          // Arabic locale gives right-to-left layout for the whole app.
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar')],
          localizationsDelegates: GlobalMaterialLocalizations.delegates,
          theme: AppTheme.theme,
          home: const SplashScreen(),
        ),
      ),
    );
  }
}
