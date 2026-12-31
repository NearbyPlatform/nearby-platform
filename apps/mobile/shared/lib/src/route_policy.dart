/// Client navigation only. Authorization must always be checked by the Nearby
/// service and database. A selected portal does not give access to that role.
enum NearbySurface { customer, partner }

const nearbyOrigin = 'https://nearby-platform-nearby10.vercel.app';
const partnerSlugs = <String>{
  'dispatch-rider',
  'merchant',
  'vehicle-owner',
  'hub',
  'carrier',
  'transport-partner',
};
const _portalStages = <String>{'sign-in', 'sign-up', 'dashboard'};
const _customerPages = <String>{
  '/',
  '/estimate',
  '/track',
  '/points',
  '/network',
};
const _partnerPages = <String>{'/network', '/join-network', '/points'};

bool isNearbyPortalAllowed(Uri uri, NearbySurface surface) {
  if (uri.scheme != 'https' ||
      uri.host != Uri.parse(nearbyOrigin).host ||
      uri.userInfo.isNotEmpty ||
      uri.port != 443) {
    return false;
  }
  final path = uri.path;
  if (path.contains('%') || path.contains('//') || path.contains('\\')) {
    return false;
  }
  final segments = uri.pathSegments;
  final nav = surface == NearbySurface.customer
      ? _customerPages
      : _partnerPages;
  if (nav.contains(path)) {
    // Tracking is an opaque fragment only, never an arbitrary URL or token query.
    if (uri.hasFragment &&
        (path != '/track' ||
            !RegExp(r'^[a-f0-9]{64}$').hasMatch(uri.fragment))) {
      return false;
    }
    return uri.queryParametersAll.keys.every((key) => key == 'surface') &&
        (!uri.queryParametersAll.containsKey('surface') ||
            (uri.queryParametersAll['surface']!.length == 1 &&
                uri.queryParameters['surface'] == surface.name));
  }
  if (segments.length != 3 ||
      segments.first != 'portal' ||
      !_portalStages.contains(segments[2]) ||
      uri.hasFragment) {
    return false;
  }
  final allowedRole = surface == NearbySurface.customer
      ? segments[1] == 'customer'
      : partnerSlugs.contains(segments[1]);
  if (!allowedRole) return false;
  final params = uri.queryParametersAll;
  if (params.keys.any((key) => key != 'surface' && key != 'programme')) {
    return false;
  }
  if (params['surface'] != null &&
      (params['surface']!.length != 1 ||
          params['surface']!.single != surface.name)) {
    return false;
  }
  final programme = params['programme'];
  return programme == null ||
      (surface == NearbySurface.partner &&
          segments[2] == 'sign-up' &&
          programme.length == 1 &&
          RegExp(r'^[a-z_][a-z0-9_-]{0,63}$').hasMatch(programme.single));
}

Uri nearbyPortalUri(String path, NearbySurface surface) {
  if (!path.startsWith('/') || path.startsWith('//') || path.contains('\\')) {
    throw ArgumentError('Expected a Nearby relative portal path');
  }
  final input = Uri.parse(path);
  if (input.hasScheme ||
      input.hasAuthority ||
      input.queryParameters.containsKey('surface')) {
    throw ArgumentError('Unexpected Nearby portal origin or surface');
  }
  final uri = Uri.parse(nearbyOrigin).resolveUri(input);
  if (!isNearbyPortalAllowed(uri, surface)) {
    throw ArgumentError('Portal unavailable for this app');
  }
  return uri.replace(
    queryParameters: {...uri.queryParameters, 'surface': surface.name},
  );
}
