import 'dart:convert';
import 'package:http/http.dart' as http;

// Not a secret: the address of the test API. Override per environment with
//   flutter run -d chrome --dart-define=API_BASE=https://your-test-host:3000
const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://localhost:3000');

// The server is authoritative; this list only fills the dropdown.
const scholarships = [
  'Academic Excellence Grant',
  'Community Service Scholarship',
  'Financial Assistance Grant',
];

class ApiException implements Exception {
  final int status;
  final String code;
  final String message;
  ApiException(this.status, this.code, this.message);
  @override
  String toString() => message;
}

// The signed-in person, as the server describes them.
class User {
  final String username;
  final String displayName;
  final String role; // student | staff | reviewer

  User.fromJson(Map<String, dynamic> j)
      : username = j['username'] as String,
        displayName = j['displayName'] as String,
        role = j['role'] as String;
}

// A sign-in: the session token (sent with every request) and who it belongs to.
// It is kept in memory only, so closing or refreshing the page signs you out.
class Session {
  final String token;
  final User user;
  Session(this.token, this.user);
}

class Requirement {
  final String name;
  final String status; // missing | submitted | accepted | rejected
  final String? note; // correction note from staff

  Requirement.fromJson(Map<String, dynamic> j)
      : name = j['name'] as String,
        status = j['status'] as String,
        note = j['note'] as String?;
}

class Application {
  final int id;
  final String studentName;
  final String scholarship;
  final String status;
  final DateTime deadline;
  final List<Requirement> requirements;
  final String? reviewer; // not sent to students
  final String? decisionResult; // students only get this once decided

  Application.fromJson(Map<String, dynamic> j)
      : id = (j['id'] as num).toInt(),
        studentName = j['studentName'] as String,
        scholarship = j['scholarship'] as String,
        status = j['status'] as String,
        deadline = DateTime.fromMillisecondsSinceEpoch((j['deadline'] as num).toInt()),
        requirements = (j['requirements'] as List)
            .map((r) => Requirement.fromJson(r as Map<String, dynamic>))
            .toList(),
        reviewer = j['reviewer'] as String?,
        decisionResult = (j['decision'] is Map) ? ((j['decision'] as Map)['result'] as String?) : null;
}

// A notification the automation could not deliver (staff handle it by hand).
class Notice {
  final int id;
  final int applicationId;
  final String kind;
  final String status;
  final int attempts;
  final String? lastError;

  Notice.fromJson(Map<String, dynamic> j)
      : id = (j['id'] as num).toInt(),
        applicationId = (j['applicationId'] as num).toInt(),
        kind = j['kind'] as String,
        status = j['status'] as String,
        attempts = (j['attempts'] as num).toInt(),
        lastError = j['lastError'] as String?;
}

class Api {
  Api({this.token, this.onSessionEnded});
  final String? token; // sent as "Authorization: Bearer <token>"
  final void Function()? onSessionEnded; // called when the server says the session expired or was ended

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> _send(Future<http.Response> Function() request, {bool endsSessionOn401 = true}) async {
    http.Response r;
    try {
      r = await request().timeout(const Duration(seconds: 8));
    } catch (_) {
      throw ApiException(0, 'NETWORK', 'Cannot reach the server. Check that it is running, then try again.');
    }
    dynamic body;
    try {
      body = r.body.isEmpty ? null : jsonDecode(r.body);
    } catch (_) {
      body = null;
    }
    if (r.statusCode >= 200 && r.statusCode < 300) return body;
    final err = body is Map ? body['error'] : null;
    if (r.statusCode == 401 && endsSessionOn401) onSessionEnded?.call();
    throw ApiException(
      r.statusCode,
      (err is Map ? err['code'] : null) ?? 'ERROR',
      (err is Map ? err['message'] : null) ?? 'Something went wrong. Please try again.',
    );
  }

  Future<Session> login(String username, String password) async {
    final body = await _send(
      () => http.post(Uri.parse('$apiBase/login'),
          headers: _headers, body: jsonEncode({'username': username, 'password': password})),
      endsSessionOn401: false, // a wrong password is not an ended session
    );
    return Session(body['token'] as String, User.fromJson(body['user'] as Map<String, dynamic>));
  }

  // Best effort: the server invalidates this token. Errors are ignored because the person is leaving anyway.
  Future<void> logout() async {
    try {
      await _send(() => http.post(Uri.parse('$apiBase/logout'), headers: _headers, body: '{}'), endsSessionOn401: false);
    } catch (_) {}
  }

  Future<List<Application>> list() async {
    final body = await _send(() => http.get(Uri.parse('$apiBase/applications'), headers: _headers));
    return (body as List).map((j) => Application.fromJson(j as Map<String, dynamic>)).toList();
  }

  Future<List<Notice>> manualQueue() async {
    final body = await _send(() => http.get(Uri.parse('$apiBase/manual-queue'), headers: _headers));
    return (body as List).map((j) => Notice.fromJson(j as Map<String, dynamic>)).toList();
  }

  // Students apply as themselves (the server uses their account name); staff enter the applicant's name.
  Future<void> create(String? name, String scholarship, DateTime deadline, {String failMode = 'none'}) =>
      _send(() => http.post(Uri.parse('$apiBase/applications'),
          headers: _headers,
          body: jsonEncode({
            if (name != null) 'studentName': name,
            'scholarship': scholarship,
            'deadline': deadline.toUtc().toIso8601String(),
            'failMode': failMode,
          })));

  Future<void> submitDocument(int id, String documentName) =>
      _send(() => http.post(Uri.parse('$apiBase/applications/$id/documents'),
          headers: _headers, body: jsonEncode({'name': documentName})));

  Future<void> validate(int id, String documentName, bool accept, String note) =>
      _send(() => http.post(Uri.parse('$apiBase/applications/$id/validate'),
          headers: _headers, body: jsonEncode({'name': documentName, 'accept': accept, 'note': note})));

  Future<void> decide(int id, String result, String note) =>
      _send(() => http.post(Uri.parse('$apiBase/applications/$id/decide'),
          headers: _headers, body: jsonEncode({'result': result, 'note': note})));

  Future<void> resolveNotice(int id, String note) =>
      _send(() => http.post(Uri.parse('$apiBase/notices/$id/resolve'),
          headers: _headers, body: jsonEncode({'note': note})));
}
