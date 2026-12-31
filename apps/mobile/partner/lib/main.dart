// Use the framework Material API shared by nearby_mobile and Flutter 3.32+.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:nearby_mobile/nearby_mobile.dart';

void main() => runApp(const NearbyPartnerApp());

/// These destinations are not role grants. The portal and backend verify
/// each requested workspace against the authenticated user's current grants.
enum PartnerRole {
  rider(
    'dispatch-rider',
    'Dispatch riders',
    'Walking, cycling and vehicle dispatch',
    Icons.two_wheeler_rounded,
    [
      'View eligible assignments and availability.',
      'Record pickup and delivery milestones.',
      'Access parcel verification and support.',
    ],
  ),
  owner(
    'vehicle-owner',
    'Fleet & vehicle owners',
    'Vehicles, drivers and readiness',
    Icons.local_shipping_outlined,
    [
      'Manage your authorized vehicle roster.',
      'Record vehicle readiness and availability.',
      'Review assigned operational activity.',
    ],
  ),
  outlet(
    'hub',
    'Nearby Points',
    'Hub and collection centre operators',
    Icons.storefront_rounded,
    [
      'Record parcel receipt and release.',
      'Manage declared hub capacity and opening hours.',
      'Verify handovers and review exceptions.',
    ],
  ),
  carrier(
    'carrier',
    'Carriers',
    'Cargo, manifests and linehaul',
    Icons.airport_shuttle_rounded,
    [
      'Review shipments assigned to your carrier.',
      'Record collection and arrival milestones.',
      'Verify parcel custody and handovers.',
    ],
  ),
  transportPartner(
    'transport-partner',
    'Transport partners',
    'Local, interstate and freight networks',
    Icons.route_rounded,
    [
      'Review eligible partner operations and assigned routes.',
      'Coordinate capacity and confirmed handovers.',
      'Access approved freight and partnership workflows.',
    ],
  ),
  merchant(
    'merchant',
    'Merchants',
    'Business orders and fulfilment',
    Icons.inventory_2_outlined,
    [
      'Prepare business shipments and bulk orders.',
      'Track fulfilment and pickup readiness.',
      'Review returns and authorized order history.',
    ],
  );

  const PartnerRole(
    this.slug,
    this.label,
    this.description,
    this.icon,
    this.capabilities,
  );

  final String slug;
  final String label;
  final String description;
  final IconData icon;
  final List<String> capabilities;

  String get signInPath => '/portal/$slug/sign-in';
  String get signUpPath => '/portal/$slug/sign-up';
  String get dashboardPath => '/portal/$slug/dashboard';
}

typedef PartnerPortalBuilder =
    Widget Function(String path, String title, NearbySurface surface);

Widget _defaultPortal(String path, String title, NearbySurface surface) =>
    Scaffold(
      appBar: AppBar(title: Text(title)),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: NearbyPortal(
                key: ValueKey(path),
                path: path,
                title: title,
                surface: surface,
              ),
            ),
          ],
        ),
      ),
    );

class NearbyPartnerApp extends StatelessWidget {
  const NearbyPartnerApp({super.key, this.portalBuilder = _defaultPortal});

  final PartnerPortalBuilder portalBuilder;

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'Nearby Riders & Partners',
    theme: NearbyTheme.light,
    home: _PartnerShell(portalBuilder: portalBuilder),
  );
}

const _teal = Color(0xFF144D47);
const _deep = Color(0xFF123631);
const _ink = Color(0xFF19332F);
const _muted = Color(0xFF526C64);
const _border = Color(0xFFDCE5E0);
const _paper = Color(0xFFF8F7F3);
const _mist = Color(0xFFE3EEEA);
const _peach = Color(0xFFFFD7B8);

class _PartnerShell extends StatefulWidget {
  const _PartnerShell({required this.portalBuilder});
  final PartnerPortalBuilder portalBuilder;

  @override
  State<_PartnerShell> createState() => _PartnerShellState();
}

class _PartnerShellState extends State<_PartnerShell> {
  int _index = 0;
  PartnerRole? _chosenRole;

  void _openPortal(String path, String title) {
    // Every path is constructed from the closed PartnerRole enum. No arbitrary
    // user-entered URLs and no customer or admin routes can be opened here.
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) =>
            widget.portalBuilder(path, title, NearbySurface.partner),
      ),
    );
  }

  Future<void> _select(PartnerRole role) async {
    setState(() {
      _chosenRole = role;
    });
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (context) => _RoleDetail(
          role: role,
          openPortal: (path, title) => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) =>
                  widget.portalBuilder(path, title, NearbySurface.partner),
            ),
          ),
        ),
      ),
    );
  }

  void _goToWorkspaces() => setState(() => _index = 1);

  @override
  Widget build(BuildContext context) {
    final choice = _chosenRole;
    final pages = <Widget>[
      _Home(
        onSelect: _select,
        onBrowse: _goToWorkspaces,
        choice: choice,
        onOpen: _openPortal,
      ),
      _WorkspacePage(onSelect: _select),
      _WorkPage(choice: choice, onBrowse: _goToWorkspaces, onOpen: _openPortal),
      _AccountPage(
        choice: choice,
        onBrowse: _goToWorkspaces,
        onOpen: _openPortal,
      ),
    ];

    return Scaffold(
      backgroundColor: _paper,
      appBar: AppBar(
        backgroundColor: _paper,
        surfaceTintColor: _paper,
        titleSpacing: 20,
        title: Row(
          children: [
            const NearbyBrand(compact: true),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                'PARTNERS',
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                  color: _muted,
                  letterSpacing: 1.1,
                  fontWeight: FontWeight.w800,
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: IndexedStack(index: _index, children: pages),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (value) => setState(() => _index = value),
        backgroundColor: Colors.white,
        indicatorColor: _mist,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view_outlined),
            selectedIcon: Icon(Icons.grid_view_rounded),
            label: 'Workspaces',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment_rounded),
            label: 'My work',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person_rounded),
            label: 'Account',
          ),
        ],
      ),
    );
  }
}

/// Scrollable, bounded content prevents oversized phone or tablet layouts.
class _PageBody extends StatelessWidget {
  const _PageBody({required this.children, this.scrollKey});
  final List<Widget> children;
  final Key? scrollKey;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    key: scrollKey,
    padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 900),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      ),
    ),
  );
}

class _Home extends StatelessWidget {
  const _Home({
    required this.onSelect,
    required this.onBrowse,
    required this.choice,
    required this.onOpen,
  });
  final ValueChanged<PartnerRole> onSelect;
  final VoidCallback onBrowse;
  final PartnerRole? choice;
  final void Function(String, String) onOpen;

  @override
  Widget build(BuildContext context) => _PageBody(
    scrollKey: const PageStorageKey('home'),
    children: [
      _Hero(onBrowse: onBrowse),
      const SizedBox(height: 22),
      if (choice != null) ...[
        _SectionTitle(
          title: 'Your selected workspace',
          subtitle: 'Selection is saved for this session only.',
        ),
        const SizedBox(height: 10),
        _SelectedRoleCard(
          role: choice!,
          onOpen: () => onOpen(choice!.dashboardPath, choice!.label),
          onChange: onBrowse,
        ),
        const SizedBox(height: 24),
      ],
      const _SectionTitle(
        title: 'Find your workspace',
        subtitle: 'Choose your role in the Nearby delivery network.',
      ),
      const SizedBox(height: 12),
      _RoleCards(onSelect: onSelect),
      const SizedBox(height: 22),
      const _AccessNotice(),
    ],
  );
}

class _Hero extends StatelessWidget {
  const _Hero({required this.onBrowse});
  final VoidCallback onBrowse;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    child: ClipRRect(
      borderRadius: BorderRadius.circular(28),
      child: DecoratedBox(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            colors: [_deep, _teal, Color(0xFF24645A)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: Stack(
          children: [
            Positioned(
              top: -58,
              right: -44,
              child: ExcludeSemantics(
                child: Container(
                  width: 185,
                  height: 185,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(color: const Color(0x55FFFFFF)),
                  ),
                  child: Center(
                    child: Container(
                      width: 140,
                      height: 140,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(color: const Color(0x30FFFFFF)),
                      ),
                      child: const Icon(
                        Icons.route_rounded,
                        color: Color(0x25FFFFFF),
                        size: 75,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const _Badge(
                    text: 'THE DELIVERY NETWORK',
                    color: _peach,
                    ink: _deep,
                    icon: Icons.hub_outlined,
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Move together.\nDeliver better.',
                    style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      color: Colors.white,
                      height: 1.12,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -.7,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'One place for riders, transport operators, businesses and local delivery partners.',
                    style: TextStyle(
                      color: Color(0xFFE5F1E9),
                      height: 1.5,
                      fontSize: 15,
                    ),
                  ),
                  const SizedBox(height: 22),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      foregroundColor: _deep,
                      backgroundColor: Colors.white,
                      minimumSize: const Size(0, 48),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 17,
                        vertical: 13,
                      ),
                    ),
                    onPressed: onBrowse,
                    icon: const Icon(Icons.arrow_forward_rounded),
                    label: const Text('Choose your workspace'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _Badge extends StatelessWidget {
  const _Badge({
    required this.text,
    required this.color,
    required this.ink,
    required this.icon,
  });
  final String text;
  final Color color;
  final Color ink;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(32),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: ink, size: 15),
        const SizedBox(width: 7),
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              color: ink,
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: .7,
            ),
          ),
        ),
      ],
    ),
  );
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, required this.subtitle});
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Semantics(
        header: true,
        child: Text(
          title,
          style: Theme.of(context).textTheme.titleLarge?.copyWith(
            color: _ink,
            fontWeight: FontWeight.w800,
            letterSpacing: -.4,
          ),
        ),
      ),
      const SizedBox(height: 5),
      Text(subtitle, style: const TextStyle(color: _muted, height: 1.4)),
    ],
  );
}

class _WorkspacePage extends StatelessWidget {
  const _WorkspacePage({required this.onSelect});
  final ValueChanged<PartnerRole> onSelect;

  @override
  Widget build(BuildContext context) => _PageBody(
    scrollKey: const PageStorageKey('workspaces'),
    children: [
      const _SectionTitle(
        title: 'Choose your workspace',
        subtitle: 'Six roles. One connected delivery network.',
      ),
      const SizedBox(height: 18),
      _RoleCards(onSelect: onSelect),
      const SizedBox(height: 22),
      const _AccessNotice(),
    ],
  );
}

class _RoleCards extends StatelessWidget {
  const _RoleCards({required this.onSelect});
  final ValueChanged<PartnerRole> onSelect;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final double width = constraints.maxWidth >= 680
          ? (constraints.maxWidth - 12) / 2
          : constraints.maxWidth;
      return Wrap(
        spacing: 12,
        runSpacing: 12,
        children: [
          for (final role in PartnerRole.values)
            SizedBox(
              width: width,
              child: _RoleCard(role: role, onTap: () => onSelect(role)),
            ),
        ],
      );
    },
  );
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({required this.role, required this.onTap});
  final PartnerRole role;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    clipBehavior: Clip.antiAlias,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(18),
      side: const BorderSide(color: _border),
    ),
    child: InkWell(
      key: ValueKey('role-${role.slug}'),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            _RoleIcon(role: role),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    role.label,
                    style: const TextStyle(
                      fontSize: 16,
                      color: _ink,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    role.description,
                    style: const TextStyle(
                      color: _muted,
                      height: 1.35,
                      fontSize: 13,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 9),
            const Icon(Icons.chevron_right_rounded, color: _teal),
          ],
        ),
      ),
    ),
  );
}

class _RoleIcon extends StatelessWidget {
  const _RoleIcon({required this.role});
  final PartnerRole role;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(14),
        color: _mist,
      ),
      child: Icon(role.icon, color: _teal, size: 25),
    ),
  );
}

class _AccessNotice extends StatelessWidget {
  const _AccessNotice();

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(17),
    decoration: BoxDecoration(
      color: const Color(0xFFE9F2ED),
      borderRadius: BorderRadius.circular(17),
      border: Border.all(color: _border),
    ),
    child: const Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.verified_user_outlined, color: _teal),
        SizedBox(width: 11),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Approved partner access',
                style: TextStyle(color: _ink, fontWeight: FontWeight.w800),
              ),
              SizedBox(height: 6),
              Text(
                'Selecting a workspace does not grant access. Sign in with an approved account or submit an access request. Services are available only where enabled and authorized.',
                style: TextStyle(color: _muted, height: 1.45),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _RoleDetail extends StatelessWidget {
  const _RoleDetail({required this.role, required this.openPortal});
  final PartnerRole role;
  final void Function(String, String) openPortal;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: _paper,
    appBar: AppBar(
      title: Text(role.label),
      backgroundColor: _paper,
      surfaceTintColor: _paper,
    ),
    body: SafeArea(
      child: _PageBody(
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: _RoleIcon(role: role),
          ),
          const SizedBox(height: 16),
          _SectionTitle(title: role.label, subtitle: role.description),
          const SizedBox(height: 24),
          const _SectionTitle(
            title: 'What your workspace supports',
            subtitle:
                'Available functions depend on your approvals and service activation.',
          ),
          const SizedBox(height: 12),
          _CapabilityList(capabilities: role.capabilities),
          if (role == PartnerRole.rider) ...[
            const SizedBox(height: 18),
            const Text(
              'Transport capabilities',
              style: TextStyle(fontWeight: FontWeight.w800, color: _ink),
            ),
            const SizedBox(height: 8),
            const Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                Chip(label: Text('Walking')),
                Chip(label: Text('Bicycle')),
                Chip(label: Text('Motorcycle')),
                Chip(label: Text('Car')),
                Chip(label: Text('Van / truck')),
              ],
            ),
            const SizedBox(height: 7),
            const Text(
              'Transport modes are requested capabilities, not separate user accounts or approvals.',
              style: TextStyle(color: _muted, height: 1.4),
            ),
          ],
          const SizedBox(height: 24),
          FilledButton.icon(
            key: const ValueKey('workspace-sign-in'),
            onPressed: () =>
                openPortal(role.signInPath, '${role.label}: sign in'),
            icon: const Icon(Icons.login_rounded),
            label: const Text('Sign in to workspace'),
            style: FilledButton.styleFrom(minimumSize: const Size(0, 54)),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            key: const ValueKey('workspace-request-access'),
            onPressed: () =>
                openPortal(role.signUpPath, '${role.label}: request access'),
            icon: const Icon(Icons.person_add_alt_1_outlined),
            label: const Text('Request access'),
            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 54)),
          ),
          const SizedBox(height: 20),
          const _AccessNotice(),
        ],
      ),
    ),
  );
}

class _CapabilityList extends StatelessWidget {
  const _CapabilityList({required this.capabilities});
  final List<String> capabilities;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(17),
      border: Border.all(color: _border),
    ),
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < capabilities.length; i++) ...[
          if (i > 0) const Divider(height: 22, color: _border),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.check_circle_outline_rounded,
                color: _teal,
                size: 22,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  capabilities[i],
                  style: const TextStyle(color: _ink, height: 1.4),
                ),
              ),
            ],
          ),
        ],
      ],
    ),
  );
}

class _SelectedRoleCard extends StatelessWidget {
  const _SelectedRoleCard({
    required this.role,
    required this.onOpen,
    required this.onChange,
  });
  final PartnerRole role;
  final VoidCallback onOpen;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: Colors.white,
      border: Border.all(color: _border),
      borderRadius: BorderRadius.circular(18),
    ),
    padding: const EdgeInsets.all(18),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            _RoleIcon(role: role),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                role.label,
                style: const TextStyle(
                  color: _ink,
                  fontSize: 19,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 13),
        const Text(
          'Sign-in and permissions are verified when you open the workspace.',
          style: TextStyle(color: _muted, height: 1.4),
        ),
        const SizedBox(height: 15),
        FilledButton.icon(
          onPressed: onOpen,
          style: FilledButton.styleFrom(minimumSize: const Size(0, 48)),
          icon: const Icon(Icons.arrow_forward_rounded),
          label: const Text('Open workspace'),
        ),
        TextButton(
          onPressed: onChange,
          child: const Text('Choose another workspace'),
        ),
      ],
    ),
  );
}

class _WorkPage extends StatelessWidget {
  const _WorkPage({
    required this.choice,
    required this.onBrowse,
    required this.onOpen,
  });
  final PartnerRole? choice;
  final VoidCallback onBrowse;
  final void Function(String, String) onOpen;

  @override
  Widget build(BuildContext context) => _PageBody(
    scrollKey: const PageStorageKey('work'),
    children: [
      const _SectionTitle(
        title: 'My work',
        subtitle:
            'Assignments, custody and operations come from your verified workspace.',
      ),
      const SizedBox(height: 18),
      if (choice == null)
        _EmptyChoice(
          icon: Icons.assignment_outlined,
          text:
              'Choose a workspace to access authorized operations. No assignments or earnings are shown here before verification.',
          onBrowse: onBrowse,
        )
      else ...[
        _SelectedRoleCard(
          role: choice!,
          onOpen: () => onOpen(choice!.dashboardPath, choice!.label),
          onChange: onBrowse,
        ),
        const SizedBox(height: 20),
        const _SectionTitle(
          title: 'Workspace functions',
          subtitle:
              'Check live availability and your permissions in the workspace.',
        ),
        const SizedBox(height: 12),
        _CapabilityList(capabilities: choice!.capabilities),
      ],
      const SizedBox(height: 24),
      const _AccessNotice(),
    ],
  );
}

class _AccountPage extends StatelessWidget {
  const _AccountPage({
    required this.choice,
    required this.onBrowse,
    required this.onOpen,
  });
  final PartnerRole? choice;
  final VoidCallback onBrowse;
  final void Function(String, String) onOpen;

  @override
  Widget build(BuildContext context) => _PageBody(
    scrollKey: const PageStorageKey('account'),
    children: [
      const _SectionTitle(
        title: 'Account & access',
        subtitle: 'Manage sign-in and request a verified partner workspace.',
      ),
      const SizedBox(height: 18),
      if (choice == null)
        _EmptyChoice(
          icon: Icons.person_outline,
          text:
              'Select your work category first. Your account status is checked inside the secure workspace.',
          onBrowse: onBrowse,
        )
      else ...[
        _SelectedRoleCard(
          role: choice!,
          onOpen: () => onOpen(choice!.dashboardPath, choice!.label),
          onChange: onBrowse,
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () =>
              onOpen(choice!.signInPath, '${choice!.label}: sign in'),
          icon: const Icon(Icons.login_rounded),
          label: const Text('Sign in'),
          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 50)),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: () =>
              onOpen(choice!.signUpPath, '${choice!.label}: request access'),
          icon: const Icon(Icons.person_add_alt_1_outlined),
          label: const Text('Request access'),
          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 50)),
        ),
      ],
      const SizedBox(height: 24),
      const _AccessNotice(),
    ],
  );
}

class _EmptyChoice extends StatelessWidget {
  const _EmptyChoice({
    required this.icon,
    required this.text,
    required this.onBrowse,
  });
  final IconData icon;
  final String text;
  final VoidCallback onBrowse;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      border: Border.all(color: _border),
      color: Colors.white,
      borderRadius: BorderRadius.circular(22),
    ),
    padding: const EdgeInsets.all(22),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 42, color: _teal),
        const SizedBox(height: 14),
        Text(text, style: const TextStyle(color: _muted, height: 1.5)),
        const SizedBox(height: 19),
        FilledButton.icon(
          onPressed: onBrowse,
          icon: const Icon(Icons.arrow_forward_rounded),
          label: const Text('Choose workspace'),
          style: FilledButton.styleFrom(minimumSize: const Size(0, 48)),
        ),
      ],
    ),
  );
}
