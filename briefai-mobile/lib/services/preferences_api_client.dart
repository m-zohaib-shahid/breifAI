import 'dart:math';

import 'package:dio/dio.dart';

import '../models/user_preferences.dart';

/// Dio HTTP client communicating with BriefAI FastAPI `/v1/preferences`.
class PreferencesApiClient {
  PreferencesApiClient({
    required Dio dio,
    this.profileId,
  }) : _dio = dio {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          options.headers['x-request-id'] = _generateRequestId();
          if (profileId != null && profileId!.isNotEmpty) {
            options.headers['X-Profile-Id'] = profileId;
          }
          handler.next(options);
        },
      ),
    );
  }

  final Dio _dio;
  final String? profileId;

  static String _generateRequestId() {
    final random = Random.secure();
    final hex = List.generate(
      12,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
    return 'req_flt_$hex';
  }

  Future<UserPreferences> fetchPreferences() async {
    final response = await _dio.get<Map<String, dynamic>>('/v1/preferences');
    final data = response.data;
    if (data == null) {
      throw const FormatException('Empty response from GET /v1/preferences');
    }
    return UserPreferences.fromJson(data);
  }

  Future<UserPreferences> updatePreferences(UserPreferences preferences) async {
    final response = await _dio.put<Map<String, dynamic>>(
      '/v1/preferences',
      data: preferences.toUpdateJson(),
    );
    final data = response.data;
    if (data == null) {
      throw const FormatException('Empty response from PUT /v1/preferences');
    }
    return UserPreferences.fromJson(data);
  }
}
