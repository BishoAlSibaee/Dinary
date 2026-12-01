import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../models/table_view.dart';

/// A loaded dialect pack (see /shared/dialects). The client turns server event
/// keys into text using the player's own dialect, independent of other players.
class Dialect {
  Dialect._(this.id, this.displayName, this._suits, this._ui, this._events, this._quickChat);

  static const defaultId = 'syrian';

  final String id;
  final String displayName;
  final Map<String, String> _suits;
  final Map<String, String> _ui;
  final Map<String, String> _events;
  final Map<String, String> _quickChat;

  static Future<Dialect> load(String id) async {
    final raw = await rootBundle.loadString('assets/dialects/$id.json');
    final j = jsonDecode(raw) as Map<String, dynamic>;
    Map<String, String> strings(String field) =>
        (j[field] as Map<String, dynamic>? ?? const {}).map((k, v) => MapEntry(k, v as String));
    return Dialect._(
      j['id'] as String,
      j['displayName'] as String,
      strings('suits'),
      strings('ui'),
      strings('events'),
      strings('quickChat'),
    );
  }

  /// UI label; falls back to the key so missing strings are visible, not fatal.
  String ui(String key, [Map<String, Object?> params = const {}]) => _fill(_ui[key] ?? key, params);

  String suit(String suitId) => _suits[suitId] ?? suitId;

  String event(GameEvent e) => _fill(_events[e.key] ?? e.key, e.params);

  Map<String, String> get quickChat => Map.unmodifiable(_quickChat);

  static String _fill(String template, Map<String, Object?> params) =>
      template.replaceAllMapped(RegExp(r'\{(\w+)\}'), (m) => '${params[m[1]] ?? m[0]}');
}

/// Holds the active dialect and lets any screen switch it at runtime (the
/// Account tab's dialect setting, or SplashScreen correcting its initial
/// device-locale guess once the signed-in player's profile loads). A plain
/// `ValueNotifier` rather than full app state management, since this is the
/// only piece of truly global mutable UI state the app has.
class DialectController extends ValueNotifier<Dialect> {
  DialectController(super.initialDialect);

  /// No-ops if already on `dialectId`. Throws if the pack fails to load (a
  /// bad/unshipped id) - callers should only pass ids from `kAvailableDialects`
  /// or ones already known-good (a previously saved profile/device choice).
  Future<void> switchTo(String dialectId) async {
    if (value.id == dialectId) return;
    value = await Dialect.load(dialectId);
  }
}

/// Exposes the current player's dialect (and the controller to change it) to
/// the widget tree.
class DialectScope extends InheritedWidget {
  const DialectScope({super.key, required this.dialect, required this.controller, required super.child});

  final Dialect dialect;
  final DialectController controller;

  static Dialect of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<DialectScope>()!.dialect;

  /// For code that needs to *change* the dialect (not just read it) - doesn't
  /// create a rebuild dependency on the current dialect value.
  static DialectController controllerOf(BuildContext context) =>
      (context.getElementForInheritedWidgetOfExactType<DialectScope>()!.widget as DialectScope).controller;

  @override
  bool updateShouldNotify(DialectScope oldWidget) => oldWidget.dialect != dialect;
}
