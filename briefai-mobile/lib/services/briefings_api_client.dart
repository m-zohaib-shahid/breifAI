import 'package:dio/dio.dart';

class BriefingAccepted {
  const BriefingAccepted({
    required this.briefingId,
    required this.status,
    required this.idempotencyKey,
    required this.location,
  });

  final String briefingId;
  final String status;
  final String idempotencyKey;
  final String location;

  factory BriefingAccepted.fromJson(Map<String, dynamic> json) {
    return BriefingAccepted(
      briefingId: json['briefing_id'] as String,
      status: json['status'] as String,
      idempotencyKey: json['idempotency_key'] as String,
      location: json['location'] as String,
    );
  }
}

/// Async Dio client handling 202 Accepted queue creation & polling /v1/briefings/{id}.
class BriefingsApiClient {
  BriefingsApiClient({required Dio dio}) : _dio = dio;

  final Dio _dio;

  Future<BriefingAccepted> triggerBriefingGeneration({
    String userName = 'Listener',
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/v1/briefings',
      data: {'user_name': userName},
    );
    final data = response.data;
    if (data == null) {
      throw const FormatException('Empty response from POST /v1/briefings');
    }
    return BriefingAccepted.fromJson(data);
  }

  Future<Map<String, dynamic>> pollUntilReady(
    String location, {
    Duration interval = const Duration(seconds: 2),
    int maxAttempts = 45,
  }) async {
    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      final response = await _dio.get<Map<String, dynamic>>(location);
      final data = response.data;
      if (data == null) {
        throw const FormatException('Empty response polling briefing status');
      }
      final status = data['status'] as String?;
      if (status == 'ready') {
        return data;
      }
      if (status == 'failed') {
        throw StateError('Background briefing generation failed');
      }
      await Future<void>.delayed(interval);
    }
    throw StateError('Timed out waiting for briefing generation to complete');
  }
}
