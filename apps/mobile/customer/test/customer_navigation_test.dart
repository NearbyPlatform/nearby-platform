// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nearby_customer/main.dart';

Widget _fakePortal(String path, String title) =>
    Center(child: Text(path, key: const ValueKey('entered-customer-portal')));

void main() {
  testWidgets(
    'home has real guest and account routes; no operator destinations',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(NearbyCustomerApp(portalBuilder: _fakePortal));
      expect(find.text('Your world, within reach.'), findsOneWidget);
      expect(find.byType(NavigationDestination), findsNWidgets(5));
      expect(find.text('Administrator'), findsNothing);
      expect(find.text('Rider'), findsNothing);
      await tester.ensureVisible(
        find.byKey(const ValueKey('customer-send-primary')),
      );
      await tester.tap(find.byKey(const ValueKey('customer-send-primary')));
      await tester.pumpAndSettle();
      expect(find.text('/estimate'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('customer-tab-track')));
      await tester.pumpAndSettle();
      expect(find.text('Leave parcel form?'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('customer-stay-on-form')));
      await tester.pumpAndSettle();
      expect(find.text('/estimate'), findsOneWidget);
      const routes = {
        'track': '/track',
        'orders': '/portal/customer/dashboard',
        'account': '/portal/customer/sign-in',
      };
      for (final entry in routes.entries) {
        await tester.tap(find.byKey(ValueKey('customer-tab-${entry.key}')));
        await tester.pumpAndSettle();
        if (entry.key == 'track') {
          await tester.tap(find.byKey(const ValueKey('customer-leave-form')));
          await tester.pumpAndSettle();
        }
        expect(find.text(entry.value), findsOneWidget);
      }
      await tester.tap(find.byTooltip('Back to home'));
      await tester.pumpAndSettle();
      expect(find.text('Your world, within reach.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Nearby Points opens independently and returns home', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(NearbyCustomerApp(portalBuilder: _fakePortal));
    await tester.ensureVisible(
      find.byKey(const ValueKey('customer-service-points')),
    );
    await tester.tap(find.byKey(const ValueKey('customer-service-points')));
    await tester.pumpAndSettle();
    expect(find.text('/points'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Your world, within reach.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('320-pixel phone and larger fonts have no layout exception', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: const TextScaler.linear(1.8)),
          child: child!,
        ),
        home: CustomerShell(portalBuilder: _fakePortal),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(
      find.byKey(const ValueKey('customer-send-primary')),
    );
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(
      find.byKey(const ValueKey('customer-service-account')),
    );
    expect(tester.takeException(), isNull);
  });
}
