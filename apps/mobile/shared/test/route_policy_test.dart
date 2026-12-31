import 'package:flutter_test/flutter_test.dart';
import 'package:nearby_mobile/nearby_mobile.dart';

void main() {
  test('customer only sees the customer portal and public routes', () {
    for (final path in [
      '/',
      '/estimate',
      '/track',
      '/points',
      '/portal/customer/sign-in',
      '/portal/customer/dashboard',
      '/portal/customer/sign-up',
    ]) {
      final uri = nearbyPortalUri(path, NearbySurface.customer);
      expect(isNearbyPortalAllowed(uri, NearbySurface.customer), isTrue);
    }
    for (final path in [
      '/portal/merchant/dashboard',
      '/portal/administrator/sign-in',
      '/portal/dispatch-rider/sign-up',
      '/api/v1/database/dispatch',
      '/workspaces',
    ]) {
      expect(
        () => nearbyPortalUri(path, NearbySurface.customer),
        throwsArgumentError,
      );
    }
  });
  test(
    'partner allowlist covers every established operational role, never admin',
    () {
      for (final role in partnerSlugs) {
        for (final stage in ['sign-in', 'sign-up', 'dashboard']) {
          expect(
            isNearbyPortalAllowed(
              nearbyPortalUri('/portal/$role/$stage', NearbySurface.partner),
              NearbySurface.partner,
            ),
            isTrue,
          );
        }
      }
      for (final path in [
        '/portal/administrator/dashboard',
        '/portal/customer/dashboard',
        '/estimate',
        '/workspaces',
      ]) {
        expect(
          () => nearbyPortalUri(path, NearbySurface.partner),
          throwsArgumentError,
        );
      }
    },
  );
  test(
    'rejects foreign origins, credential URLs, cross surface, opaque external links and arbitrary query',
    () {
      for (final url in [
        'http://nearby-platform-nearby10.vercel.app/estimate',
        'https://evil.example/estimate',
        'https://evil@nearby-platform-nearby10.vercel.app/estimate',
        'https://nearby-platform-nearby10.vercel.app:444/estimate',
        'https://nearby-platform-nearby10.vercel.app/estimate?redirect=https://evil.example',
        'https://nearby-platform-nearby10.vercel.app/estimate?surface=partner',
        'https://nearby-platform-nearby10.vercel.app/estimate?surface=customer&surface=partner',
        'https://nearby-platform-nearby10.vercel.app/track#https://evil.example',
      ]) {
        expect(
          isNearbyPortalAllowed(Uri.parse(url), NearbySurface.customer),
          isFalse,
          reason: url,
        );
      }
      expect(
        () =>
            nearbyPortalUri('//evil.example/estimate', NearbySurface.customer),
        throwsArgumentError,
      );
    },
  );
  test(
    'receiver link is status-only and policy retains the opaque fragment',
    () {
      final token = List.filled(64, 'a').join();
      final uri = nearbyPortalUri('/track#$token', NearbySurface.customer);
      expect(uri.fragment, token);
      expect(isNearbyPortalAllowed(uri, NearbySurface.customer), isTrue);
      expect(isNearbyPortalAllowed(uri, NearbySurface.partner), isFalse);
    },
  );
}
