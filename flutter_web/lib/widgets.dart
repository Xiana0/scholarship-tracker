import 'package:flutter/material.dart';
import 'api.dart';
import 'theme.dart';

// Demo helpers (sample accounts on the sign-in screen, failure simulator on the new-application form).
// Turn them off for a real deployment:  flutter build web --dart-define=SHOW_DEMO_TOOLS=false
const showDemoTools = bool.fromEnvironment('SHOW_DEMO_TOOLS', defaultValue: true);

// ---------------------------------------------------------------- text and dates
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

String fmtDate(DateTime d) {
  final l = d.toLocal();
  final h = l.hour % 12 == 0 ? 12 : l.hour % 12;
  final m = l.minute.toString().padLeft(2, '0');
  return '${_days[l.weekday - 1]} ${l.day} ${_months[l.month - 1]}, $h:$m ${l.hour < 12 ? 'am' : 'pm'}';
}

String relativeDeadline(DateTime d, DateTime now) {
  final diff = d.difference(now);
  if (diff.isNegative) return 'Deadline passed';
  if (diff.inHours < 1) return 'Due within the hour';
  if (diff.inHours < 24) return 'Due in ${diff.inHours} hours';
  return diff.inDays == 1 ? 'Due tomorrow' : 'Due in ${diff.inDays} days';
}

Color deadlineColor(DateTime d, DateTime now) {
  final diff = d.difference(now);
  if (diff.inHours < 24) return Palette.bad; // also true when the deadline has passed
  if (diff.inDays < 3) return Palette.warn;
  return Palette.muted;
}

String initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  return (parts.length == 1 ? parts[0][0] : parts[0][0] + parts[1][0]).toUpperCase();
}

String plural(int n, String one, String many) => '$n ${n == 1 ? one : many}';

// ---------------------------------------------------------------- building blocks
class Panel extends StatelessWidget {
  final Widget child;
  final EdgeInsets padding;
  final Color? color;
  final Color? borderColor;
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(20), this.color, this.borderColor});

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(
          color: color ?? Palette.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: borderColor ?? Palette.line),
        ),
        child: child,
      );
}

class StatusPill extends StatelessWidget {
  final String label;
  final Color fg;
  final Color bg;
  final IconData? icon;
  const StatusPill({super.key, required this.label, required this.fg, required this.bg, this.icon});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[Icon(icon, size: 14, color: fg), const SizedBox(width: 5)],
          Flexible(child: Text(label, style: TextStyle(color: fg, fontSize: 12.5, fontWeight: FontWeight.w600))),
        ]),
      );
}

InputDecoration fieldDeco(String label, {String? hint, Widget? suffix}) {
  OutlineInputBorder border(Color c, [double w = 1]) =>
      OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: c, width: w));
  return InputDecoration(
    labelText: label,
    hintText: hint,
    suffixIcon: suffix,
    filled: true,
    fillColor: Palette.surface,
    border: border(Palette.line),
    enabledBorder: border(Palette.line),
    focusedBorder: border(Palette.cobalt, 2),
    errorBorder: border(Palette.bad),
    focusedErrorBorder: border(Palette.bad, 2),
  );
}

class Brand extends StatelessWidget {
  final bool onDark;
  const Brand({super.key, this.onDark = false});

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(color: onDark ? Colors.white : Palette.cobalt, borderRadius: BorderRadius.circular(8)),
          child: Icon(Icons.check_rounded, size: 20, color: onDark ? Palette.cobalt : Colors.white),
        ),
        const SizedBox(width: 10),
        Text('Scholarship Tracker',
            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17, letterSpacing: -0.2, color: onDark ? Colors.white : Palette.ink)),
      ]);
}

// ---------------------------------------------------------------- messages and dialogs
void showMsg(BuildContext context, String text) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

// Runs one API call, shows the success text or the server's message, then refreshes the list.
// A second tap while a request is still running is ignored (stops accidental double submissions).
bool _actionRunning = false;

Future<void> runAction(BuildContext ctx, Future<void> Function() call, String okText, VoidCallback reload) async {
  if (_actionRunning) return;
  _actionRunning = true;
  try {
    await call();
    if (ctx.mounted) showMsg(ctx, okText);
  } on ApiException catch (e) {
    if (ctx.mounted) showMsg(ctx, e.message);
  } finally {
    _actionRunning = false;
  }
  reload();
}

// Small dialog that asks for a note. Returns null if the person cancels.
Future<String?> askNote(
  BuildContext ctx, {
  required String title,
  required String label,
  required String confirmLabel,
  String? help,
  bool required = false,
}) async {
  final note = TextEditingController();
  String? error;
  final result = await showDialog<String>(
    context: ctx,
    builder: (c) => StatefulBuilder(
      builder: (c, setLocal) => AlertDialog(
        backgroundColor: Palette.surface,
        title: Text(title),
        content: SizedBox(
          width: 400,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (help != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(help, style: Theme.of(c).textTheme.bodySmall)),
            TextField(autofocus: true, controller: note, maxLength: 200, minLines: 1, maxLines: 3, decoration: fieldDeco(label).copyWith(errorText: error)),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final t = note.text.trim();
              if (required && t.isEmpty) {
                setLocal(() => error = 'Write a short note so the student knows what to fix.');
                return;
              }
              Navigator.pop(c, t);
            },
            child: Text(confirmLabel),
          ),
        ],
      ),
    ),
  );
  return result;
}

// ---------------------------------------------------------------- states
class EmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String text;
  final String? actionLabel;
  final VoidCallback? onAction;
  const EmptyState({super.key, required this.icon, required this.title, required this.text, this.actionLabel, this.onAction});

  @override
  Widget build(BuildContext context) => Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 56,
              height: 56,
              decoration: const BoxDecoration(color: Palette.cobaltSoft, shape: BoxShape.circle),
              child: Icon(icon, color: Palette.cobalt, size: 26),
            ),
            const SizedBox(height: 16),
            Text(title, style: Theme.of(context).textTheme.titleMedium, textAlign: TextAlign.center),
            const SizedBox(height: 6),
            Text(text, style: Theme.of(context).textTheme.bodySmall, textAlign: TextAlign.center),
            if (actionLabel != null) ...[
              const SizedBox(height: 16),
              FilledButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ]),
        ),
      );
}

class ErrorState extends StatelessWidget {
  final Object? error;
  final VoidCallback onRetry;
  const ErrorState({super.key, required this.error, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    final e = error;
    final text = e is ApiException ? e.message : 'Something went wrong. Please try again.';
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 360),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 56,
            height: 56,
            decoration: const BoxDecoration(color: Palette.badSoft, shape: BoxShape.circle),
            child: const Icon(Icons.cloud_off_rounded, color: Palette.bad, size: 26),
          ),
          const SizedBox(height: 16),
          Text('Could not load this page', style: Theme.of(context).textTheme.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(text, style: Theme.of(context).textTheme.bodySmall, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(onPressed: onRetry, child: const Text('Try again')),
        ]),
      ),
    );
  }
}

// A page body that loads its data, with loading, error and (via the builder) empty states.
class AsyncList<T> extends StatefulWidget {
  final String title;
  final String Function(List<T> items)? subtitle;
  final Future<List<T>> Function() loader;
  final Widget Function(BuildContext, List<T>, VoidCallback reload) builder;
  const AsyncList({super.key, required this.title, this.subtitle, required this.loader, required this.builder});

  @override
  State<AsyncList<T>> createState() => _AsyncListState<T>();
}

class _AsyncListState<T> extends State<AsyncList<T>> {
  late Future<List<T>> future = widget.loader();
  List<T>? last; // the previous result, shown while a refresh is running so the page does not jump to the top
  // Braces matter here: `setState(() => future = ...)` would hand setState a Future, which Flutter's debug mode
  // rejects, so the screen would never redraw after an action.
  void reload() {
    setState(() {
      future = widget.loader();
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<T>>(
      future: future,
      builder: (context, snap) {
        final done = snap.connectionState == ConnectionState.done;
        if (done && !snap.hasError) last = snap.data;
        final items = last;
        Widget content;
        if (done && snap.hasError) {
          content = ErrorState(error: snap.error, onRetry: reload);
        } else if (items == null) {
          content = const Center(child: CircularProgressIndicator());
        } else {
          content = widget.builder(context, items, reload);
        }
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(widget.title, style: Theme.of(context).textTheme.headlineSmall),
                if (items != null && widget.subtitle != null) Text(widget.subtitle!(items), style: Theme.of(context).textTheme.bodySmall),
              ]),
            ),
            IconButton(tooltip: 'Refresh', onPressed: reload, icon: const Icon(Icons.refresh_rounded)),
          ]),
          const SizedBox(height: 16),
          Expanded(child: content),
        ]);
      },
    );
  }
}
