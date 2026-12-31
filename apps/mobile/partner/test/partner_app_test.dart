// Use the framework Material API shared by nearby_mobile and Flutter 3.32+.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nearby_mobile/nearby_mobile.dart';
import 'package:nearby_partner/main.dart';

void main() {
  Widget fakePortal(String path, String title, NearbySurface surface) {
    expect(surface, NearbySurface.partner);
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Text(path),
    );
  }

  Future<void> openRole(WidgetTester tester, PartnerRole role) async {
    await tester.tap(find.byIcon(Icons.grid_view_outlined));
    await tester.pumpAndSettle();
    final card = find.byKey(ValueKey('role-${role.slug}'));
    await tester.ensureVisible(card);
    await tester.tap(card);
    await tester.pumpAndSettle();
  }

  test('six existing partner roles have an exact portal route map', () {
    expect(PartnerRole.values.map((role) => role.slug).toSet(), {
      'dispatch-rider',
      'vehicle-owner',
      'hub',
      'carrier',
      'transport-partner',
      'merchant',
    });
    for (final role in PartnerRole.values) {
      expect(role.signInPath, '/portal/${role.slug}/sign-in');
      expect(role.signUpPath, '/portal/${role.slug}/sign-up');
      expect(role.dashboardPath, '/portal/${role.slug}/dashboard');
    }
  });

  testWidgets('home gives honest access gating and all six role choices', (
    tester,
  ) async {
    await tester.pumpWidget(NearbyPartnerApp(portalBuilder: fakePortal));
    expect(find.text('Move together.\nDeliver better.'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.grid_view_outlined));
    await tester.pumpAndSettle();
    for (final role in PartnerRole.values) {
      final card = find.byKey(ValueKey('role-${role.slug}'));
      expect(card, findsOneWidget);
      await tester.ensureVisible(card);
    }
    expect(find.text('Administrator'), findsNothing);
    expect(find.text('Approved partner access'), findsOneWidget);
  });

  testWidgets('rider sign-in and request access use exact trusted routes', (
    tester,
  ) async {
    await tester.pumpWidget(NearbyPartnerApp(portalBuilder: fakePortal));
    await openRole(tester, PartnerRole.rider);
    expect(find.text('Walking'), findsOneWidget);
    expect(find.text('Motorcycle'), findsOneWidget);
    var action = find.byKey(const ValueKey('workspace-sign-in'));
    await tester.ensureVisible(action);
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.text('/portal/dispatch-rider/sign-in'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    action = find.byKey(const ValueKey('workspace-request-access'));
    await tester.ensureVisible(action);
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.text('/portal/dispatch-rider/sign-up'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Choose your workspace'), findsOneWidget);
  });

  testWidgets('every partner role opens only its own sign-in destination', (
    tester,
  ) async {
    for (final role in PartnerRole.values) {
      await tester.pumpWidget(
        NearbyPartnerApp(key: ValueKey(role), portalBuilder: fakePortal),
      );
      await tester.pumpAndSettle();
      await openRole(tester, role);
      final action = find.byKey(const ValueKey('workspace-sign-in'));
      await tester.ensureVisible(action);
      await tester.tap(action);
      await tester.pumpAndSettle();
      expect(find.text(role.signInPath), findsOneWidget);
    }
  });

  testWidgets('work tab has no synthetic jobs and opens selected dashboard', (
    tester,
  ) async {
    await tester.pumpWidget(NearbyPartnerApp(portalBuilder: fakePortal));
    await tester.tap(find.byIcon(Icons.assignment_outlined));
    await tester.pumpAndSettle();
    expect(find.textContaining('No assignments or earnings'), findsOneWidget);
    await tester.tap(find.text('Choose workspace'));
    await tester.pumpAndSettle();
    final card = find.byKey(const ValueKey('role-hub'));
    await tester.ensureVisible(card);
    await tester.tap(card);
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.assignment_outlined));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open workspace'));
    await tester.pumpAndSettle();
    expect(find.text('/portal/hub/dashboard'), findsOneWidget);
  });

  testWidgets('narrow phone with large text can reach workspace actions', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.6;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(NearbyPartnerApp(portalBuilder: fakePortal));
    await openRole(tester, PartnerRole.transportPartner);
    final action = find.byKey(const ValueKey('workspace-request-access'));
    await tester.ensureVisible(action);
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.text('/portal/transport-partner/sign-up'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
