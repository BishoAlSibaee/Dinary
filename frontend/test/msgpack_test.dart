import 'dart:typed_data';

import 'package:dinari/net/msgpack.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Object? roundTrip(Object? v) => MsgPackDecoder.decode(MsgPackEncoder.encode(v));

  test('round-trips scalars across every int width', () {
    for (final v in [null, true, false, 0, 1, 127, 128, 255, 256, 65535, 65536, 4294967295,
        -1, -32, -33, -128, -129, -32768, -32769, -2147483648, 1.5, -0.25, '']) {
      expect(roundTrip(v), v, reason: '$v');
    }
  });

  test('round-trips Arabic strings of every length class', () {
    for (final n in [1, 31, 32, 255, 256, 70000]) {
      final s = 'ك' * n;
      expect(roundTrip(s), s);
    }
  });

  test('round-trips nested maps and lists', () {
    final v = {
      'seats': [
        {'seat': 0, 'name': 'باشار', 'isBot': false, 'team': null},
        {'seat': 1, 'name': 'bot', 'isBot': true, 'team': 1},
      ],
      'big': List.generate(20, (i) => i),
    };
    expect(roundTrip(v), v);
  });

  test('round-trips binary', () {
    final b = Uint8List.fromList(List.generate(300, (i) => i % 256));
    expect(roundTrip(b), b);
  });

  test('decodes consecutive values (Colyseus ROOM_DATA layout)', () {
    final bytes = (MsgPackEncoder()
          ..write('table')
          ..write({'phase': 'ready'}))
        .toBytes();
    final dec = MsgPackDecoder(bytes);
    expect(dec.read(), 'table');
    expect(dec.read(), {'phase': 'ready'});
    expect(dec.hasMore, isFalse);
  });

  test('matches the known encoding of a fixstr', () {
    expect(MsgPackEncoder.encode('ab'), [0xa2, 0x61, 0x62]);
  });
}
