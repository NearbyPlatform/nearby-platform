import 'dart:async';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'brand.dart';
import 'route_policy.dart';

/// Embeds existing HTTPS journeys. The browser engine handles same-origin
/// cookies and TLS; no injected JS bridge, native token storage or spoofed
/// origin headers. Never bypass server-side role, pilot or payment controls.
class NearbyPortal extends StatefulWidget {
  const NearbyPortal({
    super.key,
    required this.path,
    required this.title,
    required this.surface,
  });
  final String path;
  final String title;
  final NearbySurface surface;
  @override
  State<NearbyPortal> createState() => _NearbyPortalState();
}

class _NearbyPortalState extends State<NearbyPortal> {
  WebViewController? _controller;
  int _progress = 0;
  bool _failed = false;
  bool _canBack = false;
  String? _notice;
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void didUpdateWidget(covariant NearbyPortal oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.path != widget.path || oldWidget.surface != widget.surface) {
      _start();
    }
  }

  void _start() {
    final generation = ++_generation;
    _controller = null;
    _progress = 0;
    _failed = false;
    _notice = null;
    _canBack = false;
    final surface = widget.surface;
    unawaited(_configure(generation, surface));
  }

  Future<void> _configure(int generation, NearbySurface surface) async {
    bool active() => mounted && _generation == generation;
    try {
      final initial = nearbyPortalUri(widget.path, surface);
      Uri mainUri = initial;
      final controller = WebViewController();
      await controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await controller.setBackgroundColor(NearbyTheme.paper);
      await controller.setNavigationDelegate(
        NavigationDelegate(
          onProgress: (progress) {
            if (active()) setState(() => _progress = progress);
          },
          onNavigationRequest: (request) {
            final uri = Uri.tryParse(request.url);
            if (uri == null || !isNearbyPortalAllowed(uri, surface)) {
              if (active() && request.isMainFrame) {
                setState(
                  () => _notice =
                      'This page is outside your Nearby app. Use the app navigation to choose an available service.',
                );
              }
              return NavigationDecision.prevent;
            }
            if (active() && request.isMainFrame) {
              mainUri = uri;
              setState(() {
                _notice = null;
                _failed = false;
              });
            }
            // Internal redirects on older web deployments may omit surface; the
            // role/path allowlist still applies. Do not rewrite form submissions.
            return NavigationDecision.navigate;
          },
          onPageFinished: (_) async {
            final back = await controller.canGoBack();
            if (active()) {
              setState(() {
                _progress = 100;
                _canBack = back;
              });
            }
          },
          onWebResourceError: (error) {
            if (active() && error.isForMainFrame != false) {
              setState(() {
                _failed = true;
                _progress = 100;
              });
            }
          },
          onHttpError: (error) {
            if (active() && error.request?.uri == mainUri) {
              setState(() {
                _failed = true;
                _progress = 100;
              });
            }
          },
        ),
      );
      if (!active()) return;
      setState(() => _controller = controller);
      await controller.loadRequest(initial);
    } catch (_) {
      if (active()) {
        setState(() {
          _failed = true;
          _progress = 100;
        });
      }
    }
  }

  Future<void> _retry() async {
    if (!mounted) return;
    setState(_start);
  }

  @override
  void dispose() {
    ++_generation;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Widget body;
    if (_failed) {
      body = Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.cloud_off_outlined,
                size: 48,
                color: NearbyTheme.teal,
              ),
              const SizedBox(height: 16),
              Text(
                'Unable to open Nearby',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              const Text(
                'Check your connection and try again. No action has been confirmed here.',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: _retry,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Try again'),
              ),
            ],
          ),
        ),
      );
    } else if (_controller == null) {
      body = const Center(
        child: CircularProgressIndicator(
          semanticsLabel: 'Preparing Nearby portal',
        ),
      );
    } else {
      body = WebViewWidget(controller: _controller!);
    }
    return Column(
      children: [
        Material(
          color: Colors.white,
          child: Row(
            children: [
              IconButton(
                onPressed: _canBack ? () => _controller?.goBack() : null,
                tooltip: 'Previous page',
                icon: const Icon(Icons.arrow_back_rounded),
              ),
              Expanded(
                child: Text(
                  widget.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              IconButton(
                onPressed: _reload,
                tooltip: 'Reload page',
                icon: const Icon(Icons.refresh_rounded),
              ),
            ],
          ),
        ),
        if (_progress < 100)
          LinearProgressIndicator(
            value: _progress / 100,
            semanticsLabel: 'Loading Nearby',
          ),
        if (_notice != null)
          Material(
            color: const Color(0xFFFFF0DE),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Semantics(liveRegion: true, child: Text(_notice!)),
            ),
          ),
        Expanded(child: body),
      ],
    );
  }

  Future<void> _reload() async {
    // Refresh requests are not silently replayed; unsaved shipment details may
    // disappear when starting the approved portal again.
    final proceed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Reload Nearby?'),
        content: const Text(
          'Unsaved form details may be lost. If you already submitted a request, check its status before trying again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Stay here'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Reload'),
          ),
        ],
      ),
    );
    if (proceed == true && mounted) await _retry();
  }
}
