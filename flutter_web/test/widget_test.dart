import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_web/api.dart';
import 'package:flutter_web/applications.dart';
import 'package:flutter_web/login_screen.dart';
import 'package:flutter_web/main.dart';
import 'package:flutter_web/new_application.dart';
import 'package:flutter_web/theme.dart';

User userOf(String role, [String name = 'Ana Reyes']) =>
    User.fromJson({'username': '${role}1', 'displayName': name, 'role': role});

class FakeApi extends Api {
  FakeApi({this.apps = const [], this.loginError}) : super(token: 'fake');
  final List<Application> apps;
  final ApiException? loginError;
  int listCalls = 0; // how many times the app asked for the list

  @override
  Future<List<Application>> list() async {
    listCalls += 1;
    return apps;
  }

  @override
  Future<List<Notice>> manualQueue() async => [];

  @override
  Future<void> submitDocument(int id, String documentName) async {}

  @override
  Future<Session> login(String username, String password) async {
    if (loginError != null) throw loginError!;
    return Session('fake-token', userOf(username.startsWith('staff') ? 'staff' : 'student'));
  }

  @override
  Future<void> logout() async {}
}

Application sampleApp({String status = 'needs_correction'}) => Application.fromJson({
      'id': 1,
      'studentName': 'Ana Reyes',
      'scholarship': 'Financial Assistance Grant',
      'status': status,
      'deadline': DateTime.now().add(const Duration(days: 2)).millisecondsSinceEpoch,
      'reviewer': null,
      'decision': null,
      'requirements': [
        {'name': 'Income statement (sample)', 'status': 'rejected', 'note': 'Please upload a clearer copy.'},
        {'name': 'Enrollment certificate', 'status': 'accepted', 'note': null},
      ],
    });

void useWideScreen(WidgetTester tester) {
  tester.view.physicalSize = const Size(1200, 900);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Widget shellFor(User user, {List<Application> apps = const [], FakeApi? api}) => MaterialApp(
      theme: buildTheme(),
      home: Shell(api: api ?? FakeApi(apps: apps), user: user, onSignOut: () {}),
    );

void main() {
  group('Sign in', () {
    testWidgets('shows both fields and the demo accounts', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: LoginScreen(api: FakeApi(), onSignedIn: (_) {})));
      expect(find.text('Sign in'), findsWidgets);
      expect(find.text('Username'), findsOneWidget);
      expect(find.text('Password'), findsOneWidget);
      expect(find.text('Demo accounts'), findsOneWidget);
    });

    testWidgets('empty form shows a message and does not call the server', (tester) async {
      useWideScreen(tester);
      var signedIn = false;
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: LoginScreen(api: FakeApi(), onSignedIn: (_) => signedIn = true)));
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pump();
      expect(find.text('Enter your username and password.'), findsOneWidget);
      expect(signedIn, isFalse);
    });

    testWidgets('tapping a demo account fills the form', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: LoginScreen(api: FakeApi(), onSignedIn: (_) {})));
      await tester.tap(find.text('Staff: Maria'));
      await tester.pump();
      expect(find.text('staff1'), findsOneWidget);
    });

    testWidgets("a wrong password shows the server's message", (tester) async {
      useWideScreen(tester);
      final api = FakeApi(loginError: ApiException(401, 'BAD_CREDENTIALS', 'Wrong username or password.'));
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: LoginScreen(api: api, onSignedIn: (_) {})));
      await tester.tap(find.text('Student: Ana'));
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      expect(find.text('Wrong username or password.'), findsOneWidget);
    });

    testWidgets('sign in then sign out returns to the sign-in page', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(App(apiFactory: (token, onEnded) => FakeApi()));
      await tester.tap(find.text('Student: Ana'));
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      expect(find.text('My applications'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('user-menu')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(find.text('Demo accounts'), findsOneWidget);
    });
  });

  group('Pages by role', () {
    testWidgets('student sees Applications and New application, not Manual queue', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('student')));
      await tester.pumpAndSettle();
      expect(find.text('Applications'), findsWidgets);
      expect(find.text('New application'), findsWidgets);
      expect(find.text('Manual queue'), findsNothing);
      expect(find.text('Ana Reyes'), findsOneWidget); // signed-in name in the top bar
    });

    testWidgets('staff also sees the Manual queue', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('staff', 'Maria Santos')));
      await tester.pumpAndSettle();
      expect(find.text('Manual queue'), findsWidgets);
    });

    testWidgets('reviewer has a single page and no navigation to other pages', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('reviewer', 'Dr. Lim')));
      await tester.pumpAndSettle();
      expect(find.text('New application'), findsNothing);
      expect(find.text('Manual queue'), findsNothing);
      expect(find.text('Assigned to you'), findsOneWidget);
    });

    testWidgets('empty state tells a student what to do next', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('student')));
      await tester.pumpAndSettle();
      expect(find.text('No applications yet'), findsOneWidget);
      expect(find.text('Start an application'), findsOneWidget);
    });
  });

  group('Refreshing', () {
    testWidgets('the refresh button loads the list again', (tester) async {
      useWideScreen(tester);
      final api = FakeApi();
      await tester.pumpWidget(shellFor(userOf('student'), api: api));
      await tester.pumpAndSettle();
      expect(api.listCalls, 1);

      await tester.tap(find.byTooltip('Refresh'));
      await tester.pumpAndSettle();
      expect(api.listCalls, 2); // fails if reload throws, which is what stopped the screen updating after Submit
    });

    testWidgets('submitting a document reloads the list', (tester) async {
      useWideScreen(tester);
      final api = FakeApi(apps: [sampleApp()]);
      await tester.pumpWidget(shellFor(userOf('student'), api: api));
      await tester.pumpAndSettle();
      expect(api.listCalls, 1);

      await tester.tap(find.text('Submit again'));
      await tester.pumpAndSettle();
      expect(api.listCalls, 2);
    });
  });

  group('Application card', () {
    testWidgets('shows status, staff note and the student action', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('student'), apps: [sampleApp()]));
      await tester.pumpAndSettle();
      expect(find.text('Needs correction'), findsOneWidget);
      expect(find.text('Needs fixing'), findsOneWidget);
      expect(find.text('Staff note: Please upload a clearer copy.'), findsOneWidget);
      expect(find.text('Submit again'), findsOneWidget);
      expect(find.text('Needs your action'), findsOneWidget);
    });

    testWidgets('a student never sees reviewer actions', (tester) async {
      useWideScreen(tester);
      await tester.pumpWidget(shellFor(userOf('student'), apps: [sampleApp(status: 'under_review')]));
      await tester.pumpAndSettle();
      expect(find.text('Approve'), findsNothing);
      expect(find.text('Decline'), findsNothing);
    });
  });

  group('New application form', () {
    Widget form(User u) => MaterialApp(
          theme: buildTheme(),
          home: Scaffold(body: NewApplication(api: FakeApi(), user: u, onCreated: () {})),
        );

    testWidgets('student: no name field, scholarship is required', (tester) async {
      await tester.pumpWidget(form(userOf('student')));
      expect(find.text('Applying as Ana Reyes'), findsOneWidget);
      expect(find.text('Student name'), findsNothing);
      await tester.ensureVisible(find.text('Create application'));
      await tester.tap(find.text('Create application'));
      await tester.pumpAndSettle();
      expect(find.text('Please choose a scholarship.'), findsOneWidget);
    });

    testWidgets('staff: name and scholarship are required', (tester) async {
      await tester.pumpWidget(form(userOf('staff', 'Maria Santos')));
      await tester.ensureVisible(find.text('Create application'));
      await tester.tap(find.text('Create application'));
      await tester.pumpAndSettle();
      expect(find.text('Name is required.'), findsOneWidget);
      expect(find.text('Please choose a scholarship.'), findsOneWidget);
    });

    testWidgets('staff: names longer than 80 characters are rejected', (tester) async {
      await tester.pumpWidget(form(userOf('staff', 'Maria Santos')));
      await tester.enterText(find.byType(TextFormField), 'A' * 81);
      await tester.ensureVisible(find.text('Create application'));
      await tester.tap(find.text('Create application'));
      await tester.pumpAndSettle();
      expect(find.text('Use 80 characters or fewer.'), findsOneWidget);
    });
  });

  group('Wording helpers', () {
    test('every status has a plain-language label', () {
      for (final s in ['open', 'needs_correction', 'submitted', 'ready_for_review', 'under_review', 'decided', 'closed_incomplete']) {
        expect(statusLook(s).label.contains('_'), isFalse, reason: s);
      }
    });
    test('progress step follows the status', () {
      expect(stageOf('open'), 0);
      expect(stageOf('submitted'), 1);
      expect(stageOf('under_review'), 2);
      expect(stageOf('decided'), 3);
    });
  });
}
