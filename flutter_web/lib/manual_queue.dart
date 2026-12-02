import 'package:flutter/material.dart';
import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

String _kindText(String kind) {
  switch (kind) {
    case 'missing_items':
      return 'Missing-documents reminder';
    case 'deadline_alert':
      return 'Deadline alert';
    case 'status_update':
      return 'Status update';
    default:
      return kind.replaceAll('_', ' ');
  }
}

// Notifications the automation could not deliver after several tries. Staff contact the student by hand, then close the item.
class ManualQueuePage extends StatelessWidget {
  final Api api;
  const ManualQueuePage({super.key, required this.api});

  @override
  Widget build(BuildContext context) {
    return AsyncList<Notice>(
      key: const ValueKey('manual-queue'),
      title: 'Manual queue',
      subtitle: (items) => items.isEmpty ? 'Nothing waiting' : plural(items.length, 'item', 'items') + ' to handle by hand',
      loader: api.manualQueue,
      builder: (context, items, reload) {
        if (items.isEmpty) {
          return const EmptyState(
            icon: Icons.task_alt_rounded,
            title: 'All caught up',
            text: 'Nothing needs manual handling right now. Failed notifications show up here after the automatic retries run out.',
          );
        }
        return ListView(padding: const EdgeInsets.only(bottom: 32), children: [
          for (final n in items)
            Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Panel(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Icon(Icons.warning_amber_rounded, color: Palette.warn),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${_kindText(n.kind)} for application #${n.applicationId}', style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: 2),
                        Text('Tried ${plural(n.attempts, 'time', 'times')} without success.', style: Theme.of(context).textTheme.bodySmall),
                        if (n.lastError != null) Text('Last error: ${n.lastError}', style: Theme.of(context).textTheme.bodySmall),
                      ]),
                    ),
                  ]),
                  const SizedBox(height: 12),
                  FilledButton.tonal(
                    onPressed: () async {
                      final note = await askNote(
                        context,
                        title: 'Mark as handled?',
                        label: 'What did you do?',
                        confirmLabel: 'Mark as handled',
                        help: 'For example: called the student and confirmed the deadline.',
                      );
                      if (note == null || !context.mounted) return;
                      await runAction(context, () => api.resolveNotice(n.id, note), 'Marked as handled.', reload);
                    },
                    child: const Text('Mark as handled'),
                  ),
                ]),
              ),
            ),
        ]);
      },
    );
  }
}
