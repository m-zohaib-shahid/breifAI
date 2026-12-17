import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/user_preferences.dart';
import '../services/audio_player_service.dart';
import '../services/preferences_api_client.dart';

final dioProvider = Provider<Dio>((ref) {
  const baseUrl = String.fromEnvironment(
    'BRIEFAI_API_URL',
    defaultValue: 'http://localhost:8000',
  );
  return Dio(
    BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
      headers: const {'Content-Type': 'application/json'},
    ),
  );
});

final preferencesApiClientProvider = Provider<PreferencesApiClient>((ref) {
  return PreferencesApiClient(dio: ref.watch(dioProvider));
});

final voicePreviewServiceProvider = Provider<VoicePreviewService>((ref) {
  final service = JustAudioVoicePreviewService(dio: ref.watch(dioProvider));
  ref.onDispose(service.dispose);
  return service;
});

class PreferencesNotifier extends AsyncNotifier<UserPreferences> {
  @override
  Future<UserPreferences> build() async {
    final client = ref.watch(preferencesApiClientProvider);
    return client.fetchPreferences();
  }

  Future<void> savePreferences(UserPreferences updated) async {
    final client = ref.read(preferencesApiClientProvider);
    state = const AsyncValue.loading();
    state = await AsyncValue.guard(() => client.updatePreferences(updated));
  }
}

final preferencesProvider =
    AsyncNotifierProvider<PreferencesNotifier, UserPreferences>(
  PreferencesNotifier.new,
);
