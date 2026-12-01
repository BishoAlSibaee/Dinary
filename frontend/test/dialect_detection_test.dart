import 'package:dinari/l10n/dialect_detection.dart';
import 'package:dinari/models/countries.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('dialectIdForCountry', () {
    test('maps each Levant/Gulf/Egypt country to its own confirmed dialect', () {
      expect(dialectIdForCountry('SY'), 'syrian');
      expect(dialectIdForCountry('JO'), 'jordanian');
      expect(dialectIdForCountry('PS'), 'jordanian'); // closest shipped Levantine match
      expect(dialectIdForCountry('LB'), 'lebanese');
      expect(dialectIdForCountry('EG'), 'egyptian');
    });

    test('maps every Gulf country to the one unified saudi/Gulf pack', () {
      for (final code in ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE']) {
        expect(dialectIdForCountry(code), 'saudi', reason: code);
      }
    });

    test('maps North African countries to the closest shipped match (egyptian)', () {
      for (final code in ['LY', 'TN', 'DZ', 'MA', 'SD']) {
        expect(dialectIdForCountry(code), 'egyptian', reason: code);
      }
    });

    test('returns null for a country with no good shipped match, and for unknown/null input', () {
      expect(dialectIdForCountry('IQ'), isNull); // no dedicated pack, no close shipped match either
      expect(dialectIdForCountry('OTHER'), isNull);
      expect(dialectIdForCountry(null), isNull);
      expect(dialectIdForCountry('XX'), isNull);
    });

    test('has an explicit mapping (or an intentional null) for every country in the profile form', () {
      // Every code the player can actually pick in CompleteProfileScreen should
      // have been deliberately considered here, not silently fall through.
      const handled = {
        'SY', 'LB', 'JO', 'IQ', 'PS', 'EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM',
        'YE', 'LY', 'TN', 'DZ', 'MA', 'SD', 'OTHER',
      };
      expect(kCountries.map((c) => c.$1).toSet(), handled);
    });
  });
}
