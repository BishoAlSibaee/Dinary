import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter_contacts/flutter_contacts.dart';
import 'package:phone_numbers_parser/phone_numbers_parser.dart';

/// One device contact, normalized to a single phone number worth matching.
/// Kept even when we couldn't parse the number (falls back to raw text) so
/// the "invite via WhatsApp" fallback still has something to dial.
class NormalizedContact {
  NormalizedContact({required this.displayName, required this.rawPhone, this.e164, this.hash});

  final String displayName;
  final String rawPhone;
  /// Null if the number couldn't be parsed into a real E.164 number.
  final String? e164;
  /// SHA-256 hex of [e164], or null if [e164] is null.
  final String? hash;
}

/// Reads the device's contacts, normalizes each phone number to E.164, and
/// hashes it - so the raw address book never has to leave the device (see
/// /contacts/match in backend/src/app.config.ts, which only ever sees hashes).
class ContactsService {
  ContactsService._();

  /// Shows the OS permission prompt if needed. Returns false if denied.
  static Future<bool> requestPermission() async {
    final status = await FlutterContacts.permissions.request(PermissionType.read);
    return status == PermissionStatus.granted || status == PermissionStatus.limited;
  }

  /// [defaultRegionIsoCode] is the user's own profile country (e.g. "SY"),
  /// used only to interpret contact numbers saved without a country code -
  /// numbers already saved with a leading "+" parse from that prefix instead.
  static Future<List<NormalizedContact>> loadContacts({required String defaultRegionIsoCode}) async {
    final isoCode = _isoCodeFor(defaultRegionIsoCode);
    final contacts = await FlutterContacts.getAll(properties: {ContactProperty.name, ContactProperty.phone});
    final result = <NormalizedContact>[];
    for (final contact in contacts) {
      final name = (contact.displayName ?? '').trim();
      if (name.isEmpty) continue;
      for (final phone in contact.phones) {
        final raw = phone.number.trim();
        if (raw.isEmpty) continue;
        final e164 = _toE164(raw, isoCode);
        result.add(NormalizedContact(
          displayName: name,
          rawPhone: raw,
          e164: e164,
          hash: e164 == null ? null : _sha256Hex(e164),
        ));
      }
    }
    return result;
  }

  static String? _toE164(String raw, IsoCode defaultRegion) {
    try {
      final parsed = PhoneNumber.parse(raw, callerCountry: defaultRegion);
      if (!parsed.isValid()) return null;
      return parsed.international;
    } catch (_) {
      return null;
    }
  }

  static IsoCode _isoCodeFor(String countryCode) {
    try {
      return IsoCode.fromJson(countryCode);
    } catch (_) {
      return IsoCode.SY; // Dinari's default audience/dialect.
    }
  }

  static String _sha256Hex(String input) => sha256.convert(utf8.encode(input)).toString();
}
