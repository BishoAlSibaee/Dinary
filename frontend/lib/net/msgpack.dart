import 'dart:convert';
import 'dart:typed_data';

/// Minimal MessagePack codec - just what the Colyseus wire protocol needs
/// (nil, bool, int, float, str, bin, array, map). Ext types are not supported.
///
/// Written in-house to keep the client pure Dart (works on mobile and web)
/// without depending on an unmaintained package.
class MsgPackEncoder {
  final BytesBuilder _out = BytesBuilder(copy: false);

  static Uint8List encode(Object? value) => (MsgPackEncoder()..write(value)).toBytes();

  Uint8List toBytes() => _out.toBytes();

  void write(Object? v) {
    if (v == null) {
      _out.addByte(0xc0);
    } else if (v is bool) {
      _out.addByte(v ? 0xc3 : 0xc2);
    } else if (v is int) {
      _writeInt(v);
    } else if (v is double) {
      _writeDouble(v);
    } else if (v is String) {
      _writeString(v);
    } else if (v is Uint8List) {
      _writeBin(v);
    } else if (v is List) {
      _writeLength(v.length, 0x90, 0x0f, 0xdc, 0xdd);
      for (final e in v) {
        write(e);
      }
    } else if (v is Map) {
      _writeLength(v.length, 0x80, 0x0f, 0xde, 0xdf);
      v.forEach((k, val) {
        write(k);
        write(val);
      });
    } else {
      throw ArgumentError('Cannot msgpack-encode ${v.runtimeType}');
    }
  }

  void _writeInt(int v) {
    if (v >= 0 && v < 0x80) {
      _out.addByte(v);
    } else if (v < 0 && v >= -32) {
      _out.addByte(v & 0xff);
    } else if (v >= 0 && v <= 0xff) {
      _out.add([0xcc, v]);
    } else if (v >= 0 && v <= 0xffff) {
      _out.add([0xcd, ..._be((b) => b.setUint16(0, v), 2)]);
    } else if (v >= 0 && v <= 0xffffffff) {
      _out.add([0xce, ..._be((b) => b.setUint32(0, v), 4)]);
    } else if (v >= -0x80 && v < 0) {
      _out.add([0xd0, v & 0xff]);
    } else if (v >= -0x8000 && v < 0) {
      _out.add([0xd1, ..._be((b) => b.setInt16(0, v), 2)]);
    } else if (v >= -0x80000000 && v < 0) {
      _out.add([0xd2, ..._be((b) => b.setInt32(0, v), 4)]);
    } else {
      // 64-bit integer ops are unavailable on the web; encode as float64.
      _writeDouble(v.toDouble());
    }
  }

  void _writeDouble(double v) {
    _out.add([0xcb, ..._be((b) => b.setFloat64(0, v), 8)]);
  }

  void _writeString(String s) {
    final bytes = utf8.encode(s);
    final n = bytes.length;
    if (n < 32) {
      _out.addByte(0xa0 | n);
    } else if (n <= 0xff) {
      _out.add([0xd9, n]);
    } else if (n <= 0xffff) {
      _out.add([0xda, ..._be((b) => b.setUint16(0, n), 2)]);
    } else {
      _out.add([0xdb, ..._be((b) => b.setUint32(0, n), 4)]);
    }
    _out.add(bytes);
  }

  void _writeBin(Uint8List data) {
    final n = data.length;
    if (n <= 0xff) {
      _out.add([0xc4, n]);
    } else if (n <= 0xffff) {
      _out.add([0xc5, ..._be((b) => b.setUint16(0, n), 2)]);
    } else {
      _out.add([0xc6, ..._be((b) => b.setUint32(0, n), 4)]);
    }
    _out.add(data);
  }

  void _writeLength(int n, int fixBase, int fixMax, int code16, int code32) {
    if (n <= fixMax) {
      _out.addByte(fixBase | n);
    } else if (n <= 0xffff) {
      _out.add([code16, ..._be((b) => b.setUint16(0, n), 2)]);
    } else {
      _out.add([code32, ..._be((b) => b.setUint32(0, n), 4)]);
    }
  }

  /// Big-endian bytes produced by [write] on a buffer of [size] bytes.
  static Uint8List _be(void Function(ByteData) write, int size) {
    final data = ByteData(size);
    write(data);
    return data.buffer.asUint8List();
  }
}

/// Sequential decoder: call [read] repeatedly to consume consecutive values.
class MsgPackDecoder {
  MsgPackDecoder(this.bytes, [this.offset = 0]) : _view = ByteData.sublistView(bytes);

  final Uint8List bytes;
  final ByteData _view;
  int offset;

  bool get hasMore => offset < bytes.length;

  static Object? decode(Uint8List bytes) => MsgPackDecoder(bytes).read();

  Object? read() {
    final b = bytes[offset++];
    if (b <= 0x7f) return b;
    if (b >= 0xe0) return b - 0x100;
    if (b >= 0xa0 && b <= 0xbf) return _str(b & 0x1f);
    if (b >= 0x90 && b <= 0x9f) return _list(b & 0x0f);
    if (b >= 0x80 && b <= 0x8f) return _map(b & 0x0f);
    switch (b) {
      case 0xc0:
        return null;
      case 0xc2:
        return false;
      case 0xc3:
        return true;
      case 0xc4:
        return _bin(_u8());
      case 0xc5:
        return _bin(_u16());
      case 0xc6:
        return _bin(_u32());
      case 0xca:
        return _advance(4, _view.getFloat32(offset));
      case 0xcb:
        return _advance(8, _view.getFloat64(offset));
      case 0xcc:
        return _u8();
      case 0xcd:
        return _u16();
      case 0xce:
        return _u32();
      case 0xcf:
        // Avoid getUint64 (unsupported on the web).
        final hi = _u32();
        final lo = _u32();
        return hi * 4294967296 + lo;
      case 0xd0:
        return _advance(1, _view.getInt8(offset));
      case 0xd1:
        return _advance(2, _view.getInt16(offset));
      case 0xd2:
        return _advance(4, _view.getInt32(offset));
      case 0xd3:
        final hi = _view.getInt32(offset);
        final lo = _view.getUint32(offset + 4);
        offset += 8;
        return hi * 4294967296 + lo;
      case 0xd9:
        return _str(_u8());
      case 0xda:
        return _str(_u16());
      case 0xdb:
        return _str(_u32());
      case 0xdc:
        return _list(_u16());
      case 0xdd:
        return _list(_u32());
      case 0xde:
        return _map(_u16());
      case 0xdf:
        return _map(_u32());
    }
    throw FormatException('Unsupported msgpack type 0x${b.toRadixString(16)}');
  }

  T _advance<T>(int size, T value) {
    offset += size;
    return value;
  }

  int _u8() => bytes[offset++];

  int _u16() => _advance(2, _view.getUint16(offset));

  int _u32() => _advance(4, _view.getUint32(offset));

  String _str(int n) => _advance(n, utf8.decode(bytes.sublist(offset, offset + n)));

  Uint8List _bin(int n) => _advance(n, Uint8List.fromList(bytes.sublist(offset, offset + n)));

  List<Object?> _list(int n) => List<Object?>.generate(n, (_) => read());

  Map<String, Object?> _map(int n) {
    final m = <String, Object?>{};
    for (var i = 0; i < n; i++) {
      final k = read();
      m[k.toString()] = read();
    }
    return m;
  }
}
