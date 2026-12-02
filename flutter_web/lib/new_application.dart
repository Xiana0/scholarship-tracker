import 'package:flutter/material.dart';
import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

// Students apply as themselves (name comes from their account). Staff enter a walk-in applicant's name.
class NewApplication extends StatefulWidget {
  final Api api;
  final User user;
  final VoidCallback onCreated;
  const NewApplication({super.key, required this.api, required this.user, required this.onCreated});

  @override
  State<NewApplication> createState() => _NewApplicationState();
}

class _NewApplicationState extends State<NewApplication> {
  final formKey = GlobalKey<FormState>();
  final name = TextEditingController();
  String? scholarship;
  String failMode = 'none'; // demo only: lets you trigger the retry and manual-handling paths
  DateTime? deadline;
  bool busy = false;
  String? formError; // deadline problems and messages from the server (the server is authoritative)

  bool get isStudent => widget.user.role == 'student';

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Future<void> pickDeadline() async {
    final d = await showDatePicker(
      context: context,
      initialDate: DateTime.now().add(const Duration(days: 7)),
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 17, minute: 0));
    if (t == null) return;
    setState(() {
      deadline = DateTime(d.year, d.month, d.day, t.hour, t.minute);
      formError = null;
    });
  }

  Future<void> submit() async {
    setState(() => formError = null);
    if (!formKey.currentState!.validate()) return;
    if (deadline == null || !deadline!.isAfter(DateTime.now())) {
      setState(() => formError = 'Choose a deadline in the future.');
      return;
    }
    setState(() => busy = true);
    try {
      await widget.api.create(isStudent ? null : name.text.trim(), scholarship!, deadline!, failMode: failMode);
      if (!mounted) return;
      showMsg(context, 'Application created.');
      widget.onCreated();
    } on ApiException catch (e) {
      if (mounted) setState(() => formError = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(padding: const EdgeInsets.only(bottom: 32), children: [
      Text('New application', style: Theme.of(context).textTheme.headlineSmall),
      Text(
        isStudent ? 'Choose a scholarship and the date you need to finish by.' : 'Create an application for a walk-in student.',
        style: Theme.of(context).textTheme.bodySmall,
      ),
      const SizedBox(height: 16),
      Align(
        alignment: Alignment.topLeft,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Panel(
            child: Form(
              key: formKey,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (isStudent)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Row(children: [
                      CircleAvatar(radius: 16, backgroundColor: Palette.cobaltSoft, child: Text(initials(widget.user.displayName), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Palette.cobalt))),
                      const SizedBox(width: 10),
                      Expanded(child: Text('Applying as ${widget.user.displayName}', style: const TextStyle(fontWeight: FontWeight.w600))),
                    ]),
                  )
                else
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: TextFormField(
                      controller: name,
                      decoration: fieldDeco('Student name'),
                      validator: (v) {
                        final t = (v ?? '').trim();
                        if (t.isEmpty) return 'Name is required.';
                        if (t.length > 80) return 'Use 80 characters or fewer.';
                        return null;
                      },
                    ),
                  ),
                DropdownButtonFormField<String>(
                  initialValue: scholarship,
                  isExpanded: true,
                  decoration: fieldDeco('Scholarship'),
                  items: [for (final s in scholarships) DropdownMenuItem(value: s, child: Text(s))],
                  onChanged: (v) => setState(() => scholarship = v),
                  validator: (v) => v == null ? 'Please choose a scholarship.' : null,
                ),
                const SizedBox(height: 16),
                InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: pickDeadline,
                  child: InputDecorator(
                    decoration: fieldDeco('Deadline', suffix: const Icon(Icons.event_rounded)),
                    child: Text(deadline == null ? 'Pick a date and time' : fmtDate(deadline!),
                        style: TextStyle(color: deadline == null ? Palette.muted : Palette.ink)),
                  ),
                ),
                if (showDemoTools)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      shape: const Border(),
                      collapsedShape: const Border(),
                      title: const Text('Demo options', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Palette.muted)),
                      childrenPadding: const EdgeInsets.only(bottom: 8),
                      children: [
                        DropdownButtonFormField<String>(
                          initialValue: failMode,
                          isExpanded: true,
                          decoration: fieldDeco('Simulated notification delivery'),
                          items: const [
                            DropdownMenuItem(value: 'none', child: Text('Normal')),
                            DropdownMenuItem(value: 'transient', child: Text('Temporary failure (recovers on retry)')),
                            DropdownMenuItem(value: 'permanent', child: Text('Permanent failure (goes to staff)')),
                          ],
                          onChanged: (v) => setState(() => failMode = v ?? 'none'),
                        ),
                      ],
                    ),
                  ),
                if (formError != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const Icon(Icons.error_outline_rounded, size: 18, color: Palette.bad),
                      const SizedBox(width: 8),
                      Expanded(child: Text(formError!, style: const TextStyle(color: Palette.bad, fontWeight: FontWeight.w600))),
                    ]),
                  ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: busy ? null : submit,
                    child: busy
                        ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Text('Create application'),
                  ),
                ),
              ]),
            ),
          ),
        ),
      ),
    ]);
  }
}
