import 'package:flutter/material.dart';
import 'api.dart';
import 'applications.dart';
import 'login_screen.dart';
import 'manual_queue.dart';
import 'new_application.dart';
import 'theme.dart';
import 'widgets.dart';

void main() => runApp(const App());

class App extends StatelessWidget {
  final Api Function(String? token, void Function() onSessionEnded)? apiFactory; // tests pass a fake API here
  const App({super.key, this.apiFactory});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Scholarship Tracker',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: Root(apiFactory: apiFactory),
      );
}

// Decides between the sign-in page and the app. The session lives in memory only.
class Root extends StatefulWidget {
  final Api Function(String? token, void Function() onSessionEnded)? apiFactory;
  const Root({super.key, this.apiFactory});

  @override
  State<Root> createState() => _RootState();
}

class _RootState extends State<Root> {
  Session? session;
  String? notice;
  late Api api = _make(null);

  Api _make(String? token) => widget.apiFactory?.call(token, _sessionEnded) ?? Api(token: token, onSessionEnded: _sessionEnded);

  // The server said our session is no longer valid (expired, or signed out elsewhere).
  void _sessionEnded() {
    if (!mounted || session == null) return;
    setState(() {
      session = null;
      api = _make(null);
      notice = 'Your session has ended. Please sign in again.';
    });
  }

  void _signedIn(Session s) => setState(() {
        session = s;
        notice = null;
        api = _make(s.token);
      });

  void _signOut() {
    final old = api;
    setState(() {
      session = null;
      notice = null;
      api = _make(null);
    });
    old.logout(); // tells the server to end the session; the person is already on the sign-in page
  }

  @override
  Widget build(BuildContext context) {
    final s = session;
    if (s == null) return LoginScreen(api: api, onSignedIn: _signedIn, notice: notice);
    return Shell(key: ValueKey(s.token), api: api, user: s.user, onSignOut: _signOut);
  }
}

class _Dest {
  final String label;
  final IconData icon;
  final IconData selectedIcon;
  const _Dest(this.label, this.icon, this.selectedIcon);
}

// ---------------------------------------------------------------- shell (top bar + navigation)
class Shell extends StatefulWidget {
  final Api api;
  final User user;
  final VoidCallback onSignOut;
  const Shell({super.key, required this.api, required this.user, required this.onSignOut});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int index = 0;

  // Which pages a role can reach. The server still enforces permissions (401 / 403).
  List<_Dest> get dests => [
        const _Dest('Applications', Icons.school_outlined, Icons.school_rounded),
        if (widget.user.role != 'reviewer') const _Dest('New application', Icons.add_circle_outline_rounded, Icons.add_circle_rounded),
        if (widget.user.role == 'staff') const _Dest('Manual queue', Icons.rule_rounded, Icons.rule_rounded),
      ];

  Widget get body {
    switch (dests[index].label) {
      case 'New application':
        return NewApplication(api: widget.api, user: widget.user, onCreated: () => setState(() => index = 0));
      case 'Manual queue':
        return ManualQueuePage(api: widget.api);
      default:
        return ApplicationsPage(api: widget.api, user: widget.user, onNew: () => setState(() => index = 1));
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = dests;
    final wide = MediaQuery.of(context).size.width >= 900;
    final showNav = d.length >= 2; // the bottom bar needs at least two destinations
    final content = Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 860),
        child: Padding(padding: EdgeInsets.fromLTRB(wide ? 40 : 16, 28, wide ? 40 : 16, 0), child: body),
      ),
    );
    if (wide) {
      // Wide screens: dark sidebar with the brand, the pages and the signed-in person.
      return Scaffold(
        body: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _Sidebar(dests: d, index: index, onSelect: (i) => setState(() => index = i), user: widget.user, onSignOut: widget.onSignOut),
          Expanded(child: SafeArea(child: content)),
        ]),
      );
    }
    // Narrow screens: top bar and a bottom navigation bar.
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          _TopBar(user: widget.user, onSignOut: widget.onSignOut),
          Expanded(child: content),
        ]),
      ),
      bottomNavigationBar: !showNav
          ? null
          : NavigationBar(
              backgroundColor: Palette.surface,
              selectedIndex: index,
              onDestinationSelected: (i) => setState(() => index = i),
              destinations: [
                for (final x in d) NavigationDestination(icon: Icon(x.icon), selectedIcon: Icon(x.selectedIcon), label: x.label),
              ],
            ),
    );
  }
}

const _roleNames = {'student': 'Student', 'staff': 'Staff', 'reviewer': 'Reviewer'};

// Dark sidebar (same navy as the sign-in page): brand, pages, then the signed-in person with a sign-out menu.
class _Sidebar extends StatelessWidget {
  final List<_Dest> dests;
  final int index;
  final ValueChanged<int> onSelect;
  final User user;
  final VoidCallback onSignOut;
  const _Sidebar({required this.dests, required this.index, required this.onSelect, required this.user, required this.onSignOut});

  @override
  Widget build(BuildContext context) {
    final soft = Colors.white.withValues(alpha: 0.72);
    return Container(
      width: 252,
      color: Palette.ink,
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 16),
      child: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Padding(padding: EdgeInsets.symmetric(horizontal: 8), child: Brand(onDark: true)),
          const SizedBox(height: 32),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            child: Text('MENU', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Colors.white.withValues(alpha: 0.45))),
          ),
          for (var i = 0; i < dests.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Material(
                color: i == index ? Colors.white.withValues(alpha: 0.14) : Colors.transparent,
                borderRadius: BorderRadius.circular(8),
                child: InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: () => onSelect(i),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    child: Row(children: [
                      Icon(i == index ? dests[i].selectedIcon : dests[i].icon, size: 20, color: i == index ? Colors.white : soft),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          dests[i].label,
                          style: TextStyle(fontWeight: i == index ? FontWeight.w700 : FontWeight.w500, color: i == index ? Colors.white : soft),
                        ),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          const Spacer(),
          PopupMenuButton<String>(
            key: const ValueKey('user-menu'),
            tooltip: 'Account',
            onSelected: (_) => onSignOut(),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'signout', child: Row(children: [Icon(Icons.logout_rounded, size: 18), SizedBox(width: 10), Text('Sign out')])),
            ],
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10)),
              child: Row(children: [
                CircleAvatar(
                  radius: 18,
                  backgroundColor: Palette.cobaltSoft,
                  child: Text(initials(user.displayName), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Palette.cobalt)),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(user.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 14)),
                    Text(_roleNames[user.role] ?? user.role, style: TextStyle(color: soft, fontSize: 12)),
                  ]),
                ),
                Icon(Icons.unfold_more_rounded, size: 20, color: soft),
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}

class _TopBar extends StatelessWidget {
  final User user;
  final VoidCallback onSignOut;
  const _TopBar({required this.user, required this.onSignOut});

  @override
  Widget build(BuildContext context) {
    final narrow = MediaQuery.of(context).size.width < 560;
    return Container(
      height: 60,
      padding: EdgeInsets.symmetric(horizontal: narrow ? 14 : 24),
      decoration: const BoxDecoration(color: Palette.surface, border: Border(bottom: BorderSide(color: Palette.line))),
      child: Row(children: [
        const Brand(),
        const Spacer(),
        PopupMenuButton<String>(
          key: const ValueKey('user-menu'),
          tooltip: 'Account',
          offset: const Offset(0, 48),
          onSelected: (_) => onSignOut(),
          itemBuilder: (_) => const [
            PopupMenuItem(value: 'signout', child: Row(children: [Icon(Icons.logout_rounded, size: 18), SizedBox(width: 10), Text('Sign out')])),
          ],
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              CircleAvatar(
                radius: 16,
                backgroundColor: Palette.cobaltSoft,
                child: Text(initials(user.displayName), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Palette.cobalt)),
              ),
              if (!narrow) ...[
                const SizedBox(width: 10),
                Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(user.displayName, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14, height: 1.2)),
                  Text(_roleNames[user.role] ?? user.role, style: const TextStyle(fontSize: 12, color: Palette.muted, height: 1.2)),
                ]),
              ],
              const Icon(Icons.expand_more_rounded, size: 20, color: Palette.muted),
            ]),
          ),
        ),
      ]),
    );
  }
}
