import 'dart:ui';

import 'package:flutter/widgets.dart';

import '../models/user_profile.dart';
import 'dialect.dart';

/// SharedPreferences key for an explicit dialect choice (see
/// account_screen.dart's dialect setting) - the only thing ever written
/// here; a passive device-locale guess is recomputed fresh every launch,
/// never cached. Also read by SplashScreen/main() to avoid flashing the
/// wrong dialect before a signed-in player's profile finishes loading.
const dialectPrefsKey = 'dialect_override';

/// Dialect packs actually shipped (have a JSON file in assets/dialects/) -
/// a subset of the full aspirational `DIALECTS` list in shared/src/dialects.ts
/// (which also reserves ids like "emirati" for later). Shown in the Account
/// tab's dialect picker, and the only ids `dialectIdForCountry` ever returns.
const kAvailableDialects = <(String id, String displayName)>[
  ('syrian', 'سوري'),
  ('jordanian', 'أردني'),
  ('lebanese', 'لبناني'),
  ('saudi', 'خليجي/سعودي'),
  ('egyptian', 'مصري'),
];

/// Maps a profile/device country code (see models/countries.dart's
/// `kCountries`, or a platform locale's `countryCode` - both ISO 3166-1
/// alpha-2) to the closest shipped dialect pack. Several entries are a
/// deliberate best-effort compromise, not a claim of linguistic accuracy -
/// there's no dedicated pack yet for Iraq, Yemen, or the Maghreb, so those
/// fall back to the nearest built option rather than always defaulting to
/// Syrian:
/// - Gulf countries (AE/KW/QA/BH/OM/YE) -> "saudi" (one unified Gulf pack -
///   see the product decision to ship Gulf+Saudi as a single pack for now).
/// - Palestine -> "jordanian" (closest shipped Levantine match).
/// - Libya/Tunisia/Algeria/Morocco/Sudan -> "egyptian" (closest shipped
///   match for North Africa in the absence of a Maghrebi pack - a weaker fit
///   for Morocco/Algeria/Tunisia specifically, flagged here rather than
///   silently assumed to be right).
/// - Iraq and anything unrecognized -> null (caller falls back to the app
///   default, "syrian").
String? dialectIdForCountry(String? countryCode) {
  switch (countryCode) {
    case 'SY':
      return 'syrian';
    case 'JO':
    case 'PS':
      return 'jordanian';
    case 'LB':
      return 'lebanese';
    case 'SA':
    case 'AE':
    case 'KW':
    case 'QA':
    case 'BH':
    case 'OM':
    case 'YE':
      return 'saudi';
    case 'EG':
    case 'LY':
    case 'TN':
    case 'DZ':
    case 'MA':
    case 'SD':
      return 'egyptian';
    default:
      return null;
  }
}

/// Best-effort guess for a guest with no profile yet: the device's own
/// region setting (works even if the device's language isn't Arabic - a
/// Saudi user browsing their phone in English still has region=SA). No
/// permission needed, unlike real geolocation.
String? detectDeviceDialectId() {
  return dialectIdForCountry(PlatformDispatcher.instance.locale.countryCode);
}

/// Keeps the active dialect following `profile.country` whenever there's no
/// explicit override (`profile.dialect`) - called after every profile fetch
/// (sign-in, returning from a table, editing the profile) from HomeScreen,
/// AccountScreen and SplashScreen alike, so a country change (or a guest's
/// device-locale guess finally being replaced by a real profile) takes
/// effect immediately everywhere rather than only on the next cold start.
Future<void> reconcileAutoDialect(BuildContext context, UserProfile? profile) async {
  if (profile?.dialect != null) return; // explicit override already wins, nothing to reconcile
  final autoId = dialectIdForCountry(profile?.country) ?? Dialect.defaultId;
  try {
    await DialectScope.controllerOf(context).switchTo(autoId);
  } catch (_) {
    // Keep whatever dialect is already active rather than crash on a bad id.
  }
}
