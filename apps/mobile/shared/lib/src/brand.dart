// ignore: deprecated_member_use
import 'package:flutter/material.dart';

class NearbyTheme {
  static const deep = Color(0xFF153E36);
  static const teal = Color(0xFF246358);
  static const accent = Color(0xFFEC872A);
  static const paper = Color(0xFFF4F7F2);
  static final light = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: teal,
      primary: teal,
      secondary: const Color(0xFF9C4A18),
      surface: Colors.white,
    ),
    scaffoldBackgroundColor: paper,
    appBarTheme: const AppBarTheme(
      backgroundColor: paper,
      foregroundColor: deep,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
    ),
    textTheme: const TextTheme(
      headlineLarge: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -1),
      headlineMedium: TextStyle(
        fontWeight: FontWeight.w800,
        letterSpacing: -0.6,
      ),
      titleLarge: TextStyle(fontWeight: FontWeight.w800),
      titleMedium: TextStyle(fontWeight: FontWeight.w700),
      bodyLarge: TextStyle(height: 1.45),
      bodyMedium: TextStyle(height: 1.4),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(48, 52)),
    ),
    navigationBarTheme: const NavigationBarThemeData(
      indicatorColor: Color(0xFFDDEFE5),
      backgroundColor: Colors.white,
      elevation: 1,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
    ),
  );
}

class NearbyBrand extends StatelessWidget {
  const NearbyBrand({super.key, this.compact = false});
  final bool compact;
  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Nearby',
    excludeSemantics: true,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: compact ? 31 : 40,
          height: compact ? 31 : 40,
          decoration: BoxDecoration(
            color: NearbyTheme.deep,
            borderRadius: BorderRadius.circular(12),
          ),
          alignment: Alignment.center,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Text(
                'N',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: compact ? 24 : 30,
                  fontWeight: FontWeight.w900,
                  letterSpacing: -2,
                ),
              ),
              Positioned(
                right: 0,
                bottom: 4,
                child: Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(
                    color: NearbyTheme.accent,
                    shape: BoxShape.circle,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 9),
        Text(
          'Nearby',
          style: TextStyle(
            color: NearbyTheme.deep,
            fontSize: compact ? 21 : 28,
            fontWeight: FontWeight.w900,
            letterSpacing: -1.2,
          ),
        ),
      ],
    ),
  );
}
