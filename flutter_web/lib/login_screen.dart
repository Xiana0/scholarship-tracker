import 'package:flutter/material.dart';
import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

// Public demo data (the server creates these accounts only when DEMO_MODE=true).
const demoPassword = 'Demo-Pass-2026';
const demoAccounts = [
  ('student1', 'Student: Ana'),
  ('student2', 'Student: Ben'),
  ('staff1', 'Staff: Maria'),
  ('reviewer1', 'Reviewer: Dr. Lim'),
  ('reviewer2', 'Reviewer: Prof. Tan'),
];

class LoginScreen extends StatefulWidget {
  final Api api;
  final void Function(Session) onSignedIn;
  final String? notice; // for example "Your session has ended"
  const LoginScreen({super.key, required this.api, required this.onSignedIn, this.notice});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final username = TextEditingController();
  final password = TextEditingController();
  bool busy = false;
  bool hide = true;
  String? error;

  @override
  void dispose() {
    username.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    final u = username.text.trim();
    final p = password.text;
    if (u.isEmpty || p.isEmpty) {
      setState(() => error = 'Enter your username and password.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final s = await widget.api.login(u, p);
      if (!mounted) return;
      widget.onSignedIn(s);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _form(BuildContext context) {
    return AutofillGroup(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text('Sign in', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 4),
        Text('Use the account from your scholarship office.', style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: 20),
        if (widget.notice != null) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Palette.warnSoft, borderRadius: BorderRadius.circular(8)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Icon(Icons.info_outline_rounded, size: 18, color: Palette.warn),
              const SizedBox(width: 10),
              Expanded(child: Text(widget.notice!, style: const TextStyle(color: Palette.warn, fontWeight: FontWeight.w600))),
            ]),
          ),
          const SizedBox(height: 16),
        ],
        TextField(
          controller: username,
          autofillHints: const [AutofillHints.username],
          textInputAction: TextInputAction.next,
          decoration: fieldDeco('Username'),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: password,
          obscureText: hide,
          autofillHints: const [AutofillHints.password],
          onSubmitted: (_) => busy ? null : submit(),
          decoration: fieldDeco(
            'Password',
            suffix: IconButton(
              tooltip: hide ? 'Show password' : 'Hide password',
              onPressed: () => setState(() => hide = !hide),
              icon: Icon(hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
            ),
          ),
        ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Icon(Icons.error_outline_rounded, size: 18, color: Palette.bad),
              const SizedBox(width: 8),
              Expanded(child: Text(error!, style: const TextStyle(color: Palette.bad, fontWeight: FontWeight.w600))),
            ]),
          ),
        const SizedBox(height: 20),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: busy ? null : submit,
            child: busy
                ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Text('Sign in'),
          ),
        ),
        if (showDemoTools) ...[
          const SizedBox(height: 28),
          Panel(
            color: Palette.cobaltSoft,
            borderColor: Palette.cobaltSoft,
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Demo accounts', style: TextStyle(fontWeight: FontWeight.w700, color: Palette.cobalt)),
              const SizedBox(height: 2),
              const Text('Tap one to fill the form. The password is $demoPassword.', style: TextStyle(color: Palette.ink, fontSize: 13)),
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final (user, label) in demoAccounts)
                  ActionChip(
                    label: Text(label),
                    backgroundColor: Palette.surface,
                    side: const BorderSide(color: Palette.line),
                    onPressed: () => setState(() {
                      username.text = user;
                      password.text = demoPassword;
                      error = null;
                    }),
                  ),
              ]),
            ]),
          ),
        ],
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: LayoutBuilder(builder: (context, c) {
        final wide = c.maxWidth >= 860;
        final form = Center(
          child: SingleChildScrollView(
            padding: EdgeInsets.symmetric(horizontal: wide ? 48 : 20, vertical: 32),
            child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 400), child: _form(context)),
          ),
        );
        if (wide) {
          return Row(children: [
            Expanded(flex: 5, child: const _BrandPanel(compact: false)),
            Expanded(flex: 4, child: form),
          ]);
        }
        return SingleChildScrollView(
          child: Column(children: [
            const _BrandPanel(compact: true),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
              child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 400), child: _form(context))),
            ),
          ]),
        );
      }),
    );
  }
}

// Left side of the sign-in page: what the app is for, shown with a sample of the real document ledger.
class _BrandPanel extends StatelessWidget {
  final bool compact;
  const _BrandPanel({required this.compact});

  @override
  Widget build(BuildContext context) {
    final headline = Text(
      'See what is missing before the deadline passes.',
      style: Theme.of(context).textTheme.headlineMedium?.copyWith(color: Colors.white, fontSize: compact ? 26 : 38),
    );
    if (compact) {
      return Container(
        width: double.infinity,
        color: Palette.ink,
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 28),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [const Brand(onDark: true), const SizedBox(height: 20), headline]),
      );
    }
    return Container(
      color: Palette.ink,
      padding: const EdgeInsets.all(56),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Brand(onDark: true),
        const Spacer(),
        headline,
        const SizedBox(height: 16),
        Text(
          'Students submit their documents, staff check them, and reviewers decide. Everyone can see where each application stands.',
          style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Colors.white.withValues(alpha: 0.78)),
        ),
        const SizedBox(height: 32),
        const _SampleLedger(),
        const Spacer(),
      ]),
    );
  }
}

class _SampleLedger extends StatelessWidget {
  const _SampleLedger();

  Widget row(IconData icon, Color color, String name, String state) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: Row(children: [
          Icon(icon, size: 20, color: color),
          const SizedBox(width: 12),
          Expanded(child: Text(name, style: const TextStyle(fontWeight: FontWeight.w600, color: Palette.ink))),
          Text(state, style: TextStyle(fontSize: 13, color: color, fontWeight: FontWeight.w600)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: Panel(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
          child: Column(children: [
            row(Icons.check_circle_rounded, Palette.good, 'Enrollment certificate', 'Accepted'),
            const Divider(),
            row(Icons.hourglass_top_rounded, Palette.warn, 'Income statement', 'Submitted'),
            const Divider(),
            row(Icons.error_rounded, Palette.bad, 'Recommendation letter', 'Needs fixing'),
          ]),
        ),
      ),
    );
  }
}
