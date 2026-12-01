import 'package:flutter/material.dart';

import '../models/playing_card.dart';
import '../theme/app_theme.dart';

const _cardSize = Size(46, 64);
const _cardRadius = 8.0;

/// A single playing card face: corner index (rank+suit) top and bottom,
/// with a large suit watermark in the middle - the familiar real-card layout.
class CardWidget extends StatelessWidget {
  const CardWidget({super.key, required this.card, this.enabled = true, this.selected = false, this.onTap});

  final PlayingCard card;
  final bool enabled;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final ink = card.isRed ? AppColors.cardInkRed : AppColors.cardInkBlack;
    // Disabled cards stay fully opaque (fading the whole card made the ivory
    // face and its shadow look muddy against the felt) - instead they lose
    // their elevation and get a solid dark scrim over the face, like a card
    // pushed face-down/receded rather than one rendered badly.
    return AnimatedContainer(
      duration: const Duration(milliseconds: 150),
      transform: enabled ? Matrix4.identity() : (Matrix4.identity()..translateByDouble(0.0, 8.0, 0.0, 1.0)),
      child: Material(
        color: AppColors.cardFace,
        elevation: enabled ? (selected ? 8 : 3) : 0,
        shadowColor: Colors.black87,
        borderRadius: BorderRadius.circular(_cardRadius),
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(_cardRadius),
          child: Container(
            width: _cardSize.width,
            height: _cardSize.height,
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(_cardRadius),
              border: selected ? Border.all(color: AppColors.gold, width: 2) : null,
            ),
            child: Stack(
              children: [
                _corner(ink),
                Center(
                  child: Opacity(
                    opacity: 0.9,
                    child: Text(card.symbol, style: TextStyle(color: ink, fontSize: 22)),
                  ),
                ),
                Positioned(bottom: 0, right: 0, child: Transform.rotate(angle: 3.14159, child: _corner(ink))),
                if (!enabled)
                  Positioned.fill(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.55),
                        borderRadius: BorderRadius.circular(_cardRadius),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _corner(Color ink) => Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(card.rankLabel, style: TextStyle(color: ink, fontWeight: FontWeight.bold, fontSize: 12, height: 1)),
          Text(card.symbol, style: TextStyle(color: ink, fontSize: 10, height: 1)),
        ],
      );
}

/// A face-down card, used to represent another player's remaining hand -
/// echoes the Dinari crest: a navy field with a fine gold diagonal lattice
/// and a small gold diamond medallion at the center, framed in gold.
class CardBackWidget extends StatelessWidget {
  const CardBackWidget({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: _cardSize.width,
      height: _cardSize.height,
      decoration: BoxDecoration(
        color: AppColors.cardBack,
        borderRadius: BorderRadius.circular(_cardRadius),
        border: Border.all(color: AppColors.goldDark, width: 1.5),
        boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 3, offset: Offset(0, 1))],
      ),
      margin: const EdgeInsets.all(1.5),
      clipBehavior: Clip.antiAlias,
      child: CustomPaint(painter: _CrestLatticePainter()),
    );
  }
}

/// Diagonal gold lattice (fine, so it reads as texture rather than noise) plus
/// a small diamond medallion at the center - a miniature nod to the crest
/// logo's shield-and-suit motif rather than a generic card-back pattern.
class _CrestLatticePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final lattice = Paint()
      ..color = AppColors.cardBackPattern.withValues(alpha: 0.35)
      ..strokeWidth = 1.0;
    const step = 8.0;
    for (double x = -size.height; x < size.width; x += step) {
      canvas.drawLine(Offset(x, 0), Offset(x + size.height, size.height), lattice);
      canvas.drawLine(Offset(x + size.height, 0), Offset(x, size.height), lattice);
    }

    final center = Offset(size.width / 2, size.height / 2);
    final medallion = Paint()
      ..color = AppColors.cardBackPattern
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4;
    final diamondHalfW = size.width * 0.16;
    final diamondHalfH = size.height * 0.14;
    final diamond = Path()
      ..moveTo(center.dx, center.dy - diamondHalfH)
      ..lineTo(center.dx + diamondHalfW, center.dy)
      ..lineTo(center.dx, center.dy + diamondHalfH)
      ..lineTo(center.dx - diamondHalfW, center.dy)
      ..close();
    canvas.drawPath(diamond, medallion);
    canvas.drawCircle(center, diamondHalfH * 1.8, medallion);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
