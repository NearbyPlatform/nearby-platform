// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:nearby_mobile/nearby_mobile.dart';

void main() => runApp(const NearbyCustomerApp());

// The native shell does not grant access, compute commercial prices, create
// shipments or manufacture status. These journeys belong to the approved
// hosted service, whose session and role authorization remain authoritative.
typedef CustomerPortalBuilder = Widget Function(String path, String title);

Widget _defaultPortal(String path, String title) => NearbyPortal(
  key: ValueKey(path),
  path: path,
  title: title,
  surface: NearbySurface.customer,
);

class NearbyCustomerApp extends StatelessWidget {
  const NearbyCustomerApp({super.key, this.portalBuilder = _defaultPortal});

  final CustomerPortalBuilder portalBuilder;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Nearby',
    debugShowCheckedModeBanner: false,
    theme: NearbyTheme.light,
    home: CustomerShell(portalBuilder: portalBuilder),
  );
}

const _teal = Color(0xff144d47);
const _deep = Color(0xff123631);
const _orange = Color(0xfffa781a);
const _paper = Color(0xfff8f7f3);
const _ink = Color(0xff19332f);
const _muted = Color(0xff526762);
const _border = Color(0xffdbe5df);

class _CustomerTab {
  const _CustomerTab(this.label, this.icon, this.selected, this.path);
  final String label;
  final IconData icon;
  final IconData selected;
  final String? path;
}

const _tabs = [
  _CustomerTab('Home', Icons.home_outlined, Icons.home_rounded, null),
  _CustomerTab(
    'Send',
    Icons.local_shipping_outlined,
    Icons.local_shipping_rounded,
    '/estimate',
  ),
  _CustomerTab(
    'Track',
    Icons.location_searching,
    Icons.my_location_rounded,
    '/track',
  ),
  _CustomerTab(
    'Orders',
    Icons.receipt_long_outlined,
    Icons.receipt_long_rounded,
    '/portal/customer/dashboard',
  ),
  _CustomerTab(
    'Account',
    Icons.person_outline_rounded,
    Icons.person_rounded,
    '/portal/customer/sign-in',
  ),
];

class CustomerShell extends StatefulWidget {
  const CustomerShell({super.key, required this.portalBuilder});
  final CustomerPortalBuilder portalBuilder;

  @override
  State<CustomerShell> createState() => _CustomerShellState();
}

class _CustomerShellState extends State<CustomerShell> {
  int _selection = 0;
  bool _confirmingDeparture = false;

  Future<void> _openTab(int index) async {
    if (index == _selection || _confirmingDeparture) return;

    // The hosted guest form deliberately keeps recipient details and the
    // draft only in this page. Never persist those details in the shell or
    // leave multiple potentially authenticated WebViews running off-screen.
    // A visible confirmation prevents accidentally discarding it on tab/back.
    if (_selection == 1) {
      _confirmingDeparture = true;
      final leave = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Leave parcel form?'),
          content: const Text(
            'Your unsaved delivery details may be cleared when you leave. '
            'You can stay here and finish preparing your parcel.',
          ),
          actions: [
            TextButton(
              key: const ValueKey('customer-stay-on-form'),
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Stay here'),
            ),
            FilledButton(
              key: const ValueKey('customer-leave-form'),
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Leave form'),
            ),
          ],
        ),
      );
      _confirmingDeparture = false;
      if (leave != true || !mounted) return;
    }
    if (mounted) setState(() => _selection = index);
  }

  void _openPoints() {
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          backgroundColor: _paper,
          appBar: AppBar(title: const Text('Nearby Points')),
          body: SafeArea(
            top: false,
            child: widget.portalBuilder('/points', 'Nearby Points'),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tab = _tabs[_selection];
    // At large system font scales the icons retain tooltips and accessible
    // labels; the current full title remains readable above the portal.
    final largeText = MediaQuery.textScalerOf(context).scale(12) > 18;
    return PopScope<Object?>(
      canPop: _selection == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _selection != 0) _openTab(0);
      },
      child: Scaffold(
        backgroundColor: _paper,
        appBar: AppBar(
          backgroundColor: _paper,
          foregroundColor: _ink,
          scrolledUnderElevation: 0,
          title: _selection == 0
              ? const NearbyBrand(compact: true)
              : Text(tab.label),
          leading: _selection == 0
              ? null
              : IconButton(
                  onPressed: () => _openTab(0),
                  tooltip: 'Back to home',
                  icon: const Icon(Icons.arrow_back_rounded),
                ),
          actions: _selection == 0
              ? [
                  IconButton(
                    key: const ValueKey('customer-top-account'),
                    tooltip: 'Sign in or manage your account',
                    onPressed: () => _openTab(4),
                    icon: const Icon(Icons.account_circle_outlined, size: 28),
                  ),
                  const SizedBox(width: 6),
                ]
              : null,
        ),
        body: _selection == 0
            ? _CustomerHome(
                onSend: () => _openTab(1),
                onTrack: () => _openTab(2),
                onOrders: () => _openTab(3),
                onAccount: () => _openTab(4),
                onPoints: _openPoints,
              )
            : SafeArea(
                top: false,
                bottom: false,
                child: KeyedSubtree(
                  key: ValueKey(tab.path),
                  child: widget.portalBuilder(tab.path!, tab.label),
                ),
              ),
        bottomNavigationBar: NavigationBar(
          backgroundColor: Colors.white,
          indicatorColor: const Color(0xffdceee7),
          selectedIndex: _selection,
          labelBehavior: largeText
              ? NavigationDestinationLabelBehavior.alwaysHide
              : NavigationDestinationLabelBehavior.alwaysShow,
          destinations: [
            for (var i = 0; i < _tabs.length; i++)
              NavigationDestination(
                key: ValueKey('customer-tab-${_tabs[i].label.toLowerCase()}'),
                icon: Icon(_tabs[i].icon),
                selectedIcon: Icon(_tabs[i].selected, color: _teal),
                label: _tabs[i].label,
                tooltip: _tabs[i].label,
              ),
          ],
          onDestinationSelected: _openTab,
        ),
      ),
    );
  }
}

class _CustomerHome extends StatelessWidget {
  const _CustomerHome({
    required this.onSend,
    required this.onTrack,
    required this.onOrders,
    required this.onAccount,
    required this.onPoints,
  });

  final VoidCallback onSend;
  final VoidCallback onTrack;
  final VoidCallback onOrders;
  final VoidCallback onAccount;
  final VoidCallback onPoints;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme;
    final actions = [
      _ServiceAction(
        'Track a parcel',
        'Use a shared tracking link',
        Icons.location_searching,
        const Color(0xffe4edf6),
        onTrack,
        'track',
      ),
      _ServiceAction(
        'Nearby Points',
        'Find drop-off and collection points',
        Icons.storefront_outlined,
        const Color(0xffe3eeea),
        onPoints,
        'points',
      ),
      _ServiceAction(
        'My orders',
        'View your bookings and shipments',
        Icons.receipt_long_outlined,
        const Color(0xfffbe7d8),
        onOrders,
        'orders',
      ),
      _ServiceAction(
        'My account',
        'Sign in or request access',
        Icons.person_outline_rounded,
        const Color(0xfff4edce),
        onAccount,
        'account',
      ),
    ];
    return SafeArea(
      top: false,
      bottom: false,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final side = constraints.maxWidth >= 700 ? 24.0 : 16.0;
          return SingleChildScrollView(
            key: const PageStorageKey('customer-home-scroll'),
            padding: EdgeInsets.fromLTRB(side, 10, side, 28),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 900),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Your world, within reach.',
                      style: style.headlineMedium?.copyWith(
                        color: _ink,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -1.2,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Send something. Stay in control.',
                      style: style.bodyLarge?.copyWith(color: _muted),
                    ),
                    const SizedBox(height: 18),
                    _Hero(onSend: onSend),
                    const SizedBox(height: 24),
                    Semantics(
                      header: true,
                      child: Text(
                        'What would you like to do?',
                        style: style.titleLarge?.copyWith(
                          color: _ink,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    LayoutBuilder(
                      builder: (context, inner) {
                        final scale = MediaQuery.textScalerOf(
                          context,
                        ).scale(14);
                        final columns = inner.maxWidth >= 340 && scale <= 20
                            ? 2
                            : 1;
                        final width =
                            (inner.maxWidth - (columns - 1) * 12) / columns;
                        return Wrap(
                          spacing: 12,
                          runSpacing: 12,
                          children: actions
                              .map(
                                (service) => SizedBox(
                                  width: width,
                                  child: _ServiceCard(service: service),
                                ),
                              )
                              .toList(),
                        );
                      },
                    ),
                    const SizedBox(height: 20),
                    const _HowItWorks(),
                    const SizedBox(height: 16),
                    const _ServiceNote(),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.onSend});
  final VoidCallback onSend;

  Widget _photo(double height) => SizedBox(
    height: height,
    width: double.infinity,
    child: Stack(
      fit: StackFit.expand,
      children: [
        Image.asset(
          'assets/courier.jpg',
          fit: BoxFit.cover,
          alignment: const Alignment(.55, -.35),
          excludeFromSemantics: true,
        ),
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0x00123631), Color(0x44123631)],
            ),
          ),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme;
    return ClipRRect(
      borderRadius: BorderRadius.circular(24),
      child: DecoratedBox(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [_deep, _teal],
          ),
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide =
                constraints.maxWidth >= 620 &&
                MediaQuery.textScalerOf(context).scale(14) <= 21;
            final copy = Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'START A DELIVERY',
                    style: TextStyle(
                      color: Color(0xffffc392),
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.4,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    'Every parcel has a journey.',
                    style: style.headlineMedium?.copyWith(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      height: 1.08,
                      letterSpacing: -.8,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Choose pickup and destination, describe your parcel and check available delivery options.',
                    style: TextStyle(
                      color: Color(0xffe2f1ed),
                      height: 1.45,
                      fontSize: 15,
                    ),
                  ),
                  const SizedBox(height: 18),
                  FilledButton(
                    key: const ValueKey('customer-send-primary'),
                    onPressed: onSend,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 52),
                      backgroundColor: _orange,
                      foregroundColor: _deep,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 18,
                        vertical: 14,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: Text(
                            'Send a parcel',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        SizedBox(width: 9),
                        Icon(Icons.arrow_forward_rounded, size: 20),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Explore estimates before signing in.',
                    style: TextStyle(color: Color(0xffdcece5), fontSize: 12),
                  ),
                ],
              ),
            );
            if (!wide) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [_photo(170), copy],
              );
            }
            return Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(flex: 6, child: copy),
                Expanded(flex: 5, child: _photo(320)),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ServiceAction {
  const _ServiceAction(
    this.title,
    this.description,
    this.icon,
    this.tone,
    this.onPressed,
    this.id,
  );
  final String title;
  final String description;
  final IconData icon;
  final Color tone;
  final VoidCallback onPressed;
  final String id;
}

class _ServiceCard extends StatelessWidget {
  const _ServiceCard({required this.service});
  final _ServiceAction service;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme;
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: _border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: ValueKey('customer-service-${service.id}'),
        onTap: service.onPressed,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(15, 16, 15, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: service.tone,
                      borderRadius: BorderRadius.circular(13),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(11),
                      child: Icon(service.icon, color: _teal),
                    ),
                  ),
                  const Spacer(),
                  const Icon(
                    Icons.arrow_forward_rounded,
                    color: _teal,
                    size: 19,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                service.title,
                style: style.titleMedium?.copyWith(
                  color: _ink,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                service.description,
                style: style.bodySmall?.copyWith(color: _muted, height: 1.45),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HowItWorks extends StatelessWidget {
  const _HowItWorks();

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme;
    const steps = [
      ('Choose a route', 'Enter pickup and destination.'),
      ('Prepare the parcel', 'Give weight, details and recipient information.'),
      (
        'Confirm and track',
        'Sign in to complete eligible bookings and follow the shipment.',
      ),
    ];
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: const Color(0xfff0f5f1),
        border: Border.all(color: _border),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            header: true,
            child: Text(
              'How it works',
              style: style.titleLarge?.copyWith(
                fontWeight: FontWeight.w800,
                color: _ink,
              ),
            ),
          ),
          const SizedBox(height: 15),
          for (var i = 0; i < steps.length; i++) ...[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 32,
                  height: 32,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(
                    color: _teal,
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    '${i + 1}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        steps[i].$1,
                        style: style.titleSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: _ink,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        steps[i].$2,
                        style: style.bodyMedium?.copyWith(color: _muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (i < steps.length - 1) const SizedBox(height: 15),
          ],
        ],
      ),
    );
  }
}

class _ServiceNote extends StatelessWidget {
  const _ServiceNote();

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: Colors.white,
      border: Border.all(color: _border),
      borderRadius: BorderRadius.circular(14),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.verified_user_outlined, color: _teal, size: 22),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            'Invitation-based pilot. Nearby checks actual service and booking availability; no real deliveries or live payments are enabled here.',
            style: Theme.of(
              context,
            ).textTheme.bodySmall?.copyWith(color: _muted, height: 1.5),
          ),
        ),
      ],
    ),
  );
}
