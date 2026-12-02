import 'package:flutter/material.dart';
import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

// ---------------------------------------------------------------- status wording
class StatusLook {
  final String label;
  final Color fg;
  final Color bg;
  final IconData icon;
  const StatusLook(this.label, this.fg, this.bg, this.icon);
}

StatusLook statusLook(String status) {
  switch (status) {
    case 'open':
      return const StatusLook('Collecting documents', Palette.cobalt, Palette.cobaltSoft, Icons.folder_open_rounded);
    case 'needs_correction':
      return const StatusLook('Needs correction', Palette.bad, Palette.badSoft, Icons.edit_note_rounded);
    case 'submitted':
      return const StatusLook('With staff', Palette.warn, Palette.warnSoft, Icons.hourglass_top_rounded);
    case 'ready_for_review':
      return const StatusLook('Waiting for a reviewer', Palette.warn, Palette.warnSoft, Icons.hourglass_top_rounded);
    case 'under_review':
      return const StatusLook('Under review', Palette.cobalt, Palette.cobaltSoft, Icons.rate_review_rounded);
    case 'decided':
      return const StatusLook('Decided', Palette.good, Palette.goodSoft, Icons.verified_rounded);
    case 'closed_incomplete':
      return const StatusLook('Closed', Palette.muted, Palette.paper, Icons.lock_outline_rounded);
    default:
      return StatusLook(status.replaceAll('_', ' '), Palette.muted, Palette.paper, Icons.info_outline_rounded);
  }
}

class DocLook {
  final String label;
  final Color color;
  final IconData icon;
  const DocLook(this.label, this.color, this.icon);
}

DocLook docLook(String status) {
  switch (status) {
    case 'accepted':
      return const DocLook('Accepted', Palette.good, Icons.check_circle_rounded);
    case 'submitted':
      return const DocLook('Submitted, waiting for staff', Palette.warn, Icons.hourglass_top_rounded);
    case 'rejected':
      return const DocLook('Needs fixing', Palette.bad, Icons.error_rounded);
    default:
      return const DocLook('Not submitted', Palette.muted, Icons.radio_button_unchecked_rounded);
  }
}

// Which of the four steps the application is on.
const stageLabels = ['Documents', 'Staff check', 'Review', 'Decision'];
int stageOf(String status) {
  switch (status) {
    case 'submitted':
      return 1;
    case 'ready_for_review':
    case 'under_review':
      return 2;
    case 'decided':
      return 3;
    default:
      return 0; // open, needs_correction, closed_incomplete
  }
}

// Is it this person's turn to do something? Used to list those applications first.
bool needsAction(String role, Application a) {
  switch (role) {
    case 'student':
      return (a.status == 'open' || a.status == 'needs_correction') &&
          a.requirements.any((r) => r.status == 'missing' || r.status == 'rejected');
    case 'staff':
      return a.requirements.any((r) => r.status == 'submitted');
    case 'reviewer':
      return a.status == 'under_review';
    default:
      return false;
  }
}

String? nextStepFor(Application a) {
  switch (a.status) {
    case 'open':
      return 'Submit every document before the deadline.';
    case 'needs_correction':
      return 'Fix the documents marked "Needs fixing" and submit them again.';
    case 'submitted':
      return 'Staff are checking your documents.';
    case 'ready_for_review':
      return 'All documents are accepted. A reviewer will be assigned soon.';
    case 'under_review':
      return 'A reviewer is looking at your application.';
    default:
      return null;
  }
}

// ---------------------------------------------------------------- the page
class ApplicationsPage extends StatelessWidget {
  final Api api;
  final User user;
  final VoidCallback onNew;
  const ApplicationsPage({super.key, required this.api, required this.user, required this.onNew});

  String get _title => user.role == 'student' ? 'My applications' : user.role == 'staff' ? 'All applications' : 'Assigned to you';

  @override
  Widget build(BuildContext context) {
    return AsyncList<Application>(
      key: ValueKey('apps-${user.username}'),
      title: _title,
      subtitle: (items) => plural(items.length, 'application', 'applications'),
      loader: api.list,
      builder: (context, items, reload) {
        if (items.isEmpty) {
          if (user.role == 'reviewer') {
            return const EmptyState(
              icon: Icons.inbox_outlined,
              title: 'Nothing to review yet',
              text: 'Applications appear here once all their documents are accepted and one is assigned to you.',
            );
          }
          return EmptyState(
            icon: Icons.school_outlined,
            title: 'No applications yet',
            text: user.role == 'student'
                ? 'Start an application to see which documents you need and when they are due.'
                : 'Create an application for a walk-in student, or wait for students to apply.',
            actionLabel: 'Start an application',
            onAction: onNew,
          );
        }
        final todo = items.where((a) => needsAction(user.role, a)).toList();
        final rest = items.where((a) => !needsAction(user.role, a)).toList();
        final children = <Widget>[];
        void section(String? heading, List<Application> list) {
          if (list.isEmpty) return;
          if (heading != null) {
            children.add(Padding(
              padding: const EdgeInsets.only(top: 4, bottom: 10),
              child: Text(heading, style: Theme.of(context).textTheme.titleMedium?.copyWith(color: Palette.muted)),
            ));
          }
          for (final a in list) {
            children.add(Padding(padding: const EdgeInsets.only(bottom: 14), child: ApplicationCard(api: api, user: user, a: a, reload: reload)));
          }
        }

        section(todo.isEmpty ? null : 'Needs your action', todo);
        section(todo.isEmpty ? null : 'Everything else', rest);
        return ListView(padding: const EdgeInsets.only(bottom: 32), children: children);
      },
    );
  }
}

// ---------------------------------------------------------------- one application
class ApplicationCard extends StatelessWidget {
  final Api api;
  final User user;
  final Application a;
  final VoidCallback reload;
  const ApplicationCard({super.key, required this.api, required this.user, required this.a, required this.reload});

  bool get _collecting => a.status == 'open' || a.status == 'needs_correction';

  @override
  Widget build(BuildContext context) {
    final look = statusLook(a.status);
    final now = DateTime.now();
    final finished = a.status == 'decided' || a.status == 'closed_incomplete';
    final next = user.role == 'student' ? nextStepFor(a) : null;
    final urgent = needsAction(user.role, a);
    return Panel(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
      borderColor: urgent ? Palette.cobalt.withValues(alpha: 0.5) : Palette.line,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(a.scholarship, style: Theme.of(context).textTheme.titleLarge),
              if (user.role != 'student') Text(a.studentName, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Palette.muted)),
            ]),
          ),
          const SizedBox(width: 12),
          Flexible(child: StatusPill(label: look.label, fg: look.fg, bg: look.bg, icon: look.icon)),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 10, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Icon(Icons.event_rounded, size: 16, color: finished ? Palette.muted : deadlineColor(a.deadline, now)),
          if (!finished)
            Text(relativeDeadline(a.deadline, now),
                style: TextStyle(fontWeight: FontWeight.w700, color: deadlineColor(a.deadline, now))),
          Text(fmtDate(a.deadline), style: const TextStyle(color: Palette.muted)),
          if (user.role == 'staff' && a.reviewer != null)
            Text('Reviewer: ${a.reviewer}', style: const TextStyle(color: Palette.muted)),
        ]),
        const SizedBox(height: 16),
        JourneyTrack(stage: stageOf(a.status), closed: a.status == 'closed_incomplete'),
        if (next != null) ...[
          const SizedBox(height: 12),
          Text(next, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Palette.muted)),
        ],
        if (a.status == 'closed_incomplete') ...[
          const SizedBox(height: 12),
          const Callout(
            color: Palette.muted,
            background: Palette.paper,
            icon: Icons.lock_outline_rounded,
            text: 'Closed. The deadline passed before every document was accepted.',
          ),
        ],
        if (a.status == 'decided' && a.decisionResult != null) ...[
          const SizedBox(height: 12),
          a.decisionResult == 'approved'
              ? Callout(
                  color: Palette.good,
                  background: Palette.goodSoft,
                  icon: Icons.verified_rounded,
                  text: user.role == 'student' ? 'Your application was approved.' : 'Decision: approved.')
              : Callout(
                  color: Palette.bad,
                  background: Palette.badSoft,
                  icon: Icons.do_not_disturb_on_outlined,
                  text: user.role == 'student' ? 'Your application was declined.' : 'Decision: declined.'),
        ],
        const SizedBox(height: 14),
        const Divider(),
        const SizedBox(height: 4),
        for (final r in a.requirements) RequirementRow(api: api, user: user, a: a, r: r, collecting: _collecting, reload: reload),
        if (user.role == 'reviewer' && a.status == 'under_review') ...[
          const SizedBox(height: 12),
          Wrap(spacing: 10, runSpacing: 8, children: [
            FilledButton.icon(
              onPressed: () => _decide(context, 'approved'),
              icon: const Icon(Icons.check_rounded, size: 18),
              label: const Text('Approve'),
            ),
            OutlinedButton.icon(
              onPressed: () => _decide(context, 'declined'),
              icon: const Icon(Icons.close_rounded, size: 18),
              label: const Text('Decline'),
            ),
          ]),
        ],
      ]),
    );
  }

  Future<void> _decide(BuildContext ctx, String result) async {
    final verb = result == 'approved' ? 'Approve' : 'Decline';
    final note = await askNote(
      ctx,
      title: '$verb this application?',
      label: 'Note (optional)',
      confirmLabel: verb,
      help: 'The student sees the result, not your note.',
    );
    if (note == null || !ctx.mounted) return;
    await runAction(ctx, () => api.decide(a.id, result, note), 'Decision recorded.', reload);
  }
}

// A short highlighted message inside a card.
class Callout extends StatelessWidget {
  final Color color;
  final Color background;
  final IconData icon;
  final String text;
  const Callout({super.key, required this.color, required this.background, required this.icon, required this.text});

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(8)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600, height: 1.35))),
        ]),
      );
}

// Four steps: Documents, Staff check, Review, Decision. Filled up to the current step.
class JourneyTrack extends StatelessWidget {
  final int stage;
  final bool closed;
  const JourneyTrack({super.key, required this.stage, required this.closed});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: closed ? 'Progress: closed' : 'Progress: step ${stage + 1} of ${stageLabels.length}, ${stageLabels[stage]}',
      child: ExcludeSemantics(
        child: Row(children: [
          for (var i = 0; i < stageLabels.length; i++)
            Expanded(
              child: Padding(
                padding: EdgeInsets.only(right: i == stageLabels.length - 1 ? 0 : 6),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    height: 5,
                    decoration: BoxDecoration(
                      color: closed || i > stage
                          ? Palette.line
                          : (i == stage ? Palette.cobalt : Palette.cobalt.withValues(alpha: 0.4)),
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    stageLabels[i],
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: !closed && i == stage ? FontWeight.w700 : FontWeight.w500,
                      color: !closed && i <= stage ? Palette.ink : Palette.muted,
                    ),
                  ),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

// One required document: its state, any staff note, and the actions this role may take.
class RequirementRow extends StatelessWidget {
  final Api api;
  final User user;
  final Application a;
  final Requirement r;
  final bool collecting;
  final VoidCallback reload;
  const RequirementRow({super.key, required this.api, required this.user, required this.a, required this.r, required this.collecting, required this.reload});

  @override
  Widget build(BuildContext context) {
    final look = docLook(r.status);
    final actions = <Widget>[];
    if (user.role == 'student' && collecting && (r.status == 'missing' || r.status == 'rejected')) {
      actions.add(FilledButton.tonal(
        onPressed: () => runAction(context, () => api.submitDocument(a.id, r.name), 'Document submitted.', reload),
        child: Text(r.status == 'rejected' ? 'Submit again' : 'Submit'),
      ));
    }
    if (user.role == 'staff' && r.status == 'submitted') {
      actions.add(FilledButton.tonal(
        onPressed: () => runAction(context, () => api.validate(a.id, r.name, true, ''), 'Document accepted.', reload),
        child: const Text('Accept'),
      ));
      actions.add(TextButton(
        style: TextButton.styleFrom(foregroundColor: Palette.bad),
        onPressed: () async {
          final note = await askNote(
            context,
            title: 'Reject "${r.name}"?',
            label: 'What should the student fix?',
            confirmLabel: 'Reject',
            help: 'The student sees this note next to the document.',
            required: true,
          );
          if (note == null || !context.mounted) return;
          await runAction(context, () => api.validate(a.id, r.name, false, note), 'Document rejected.', reload);
        },
        child: const Text('Reject'),
      ));
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(top: 1), child: Icon(look.icon, size: 20, color: look.color)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(r.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text(look.label, style: TextStyle(fontSize: 13, color: look.color)),
            if (r.status == 'rejected' && r.note != null) ...[
              const SizedBox(height: 6),
              Callout(color: Palette.bad, background: Palette.badSoft, icon: Icons.chat_bubble_outline_rounded, text: 'Staff note: ${r.note}'),
            ],
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 6, children: actions),
            ],
          ]),
        ),
      ]),
    );
  }
}
