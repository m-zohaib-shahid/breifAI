import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:briefai_mobile/models/user_preferences.dart';
import 'package:briefai_mobile/providers/preferences_provider.dart';
import 'package:briefai_mobile/screens/preferences_screen.dart';
import 'package:briefai_mobile/services/audio_player_service.dart';
import 'package:briefai_mobile/services/preferences_api_client.dart';

class _FakePreferencesApiClient extends PreferencesApiClient {
  _FakePreferencesApiClient() : super(dio: Dio());

  UserPreferences stored = UserPreferences.defaults();

  @override
  Future<UserPreferences> fetchPreferences() async => stored;

  @override
  Future<UserPreferences> updatePreferences(UserPreferences preferences) async {
    stored = preferences;
    return stored;
  }
}

class _SpyVoicePreviewService implements VoicePreviewService {
  final List<String> playedVoiceIds = <String>[];
  int stopCalls = 0;

  @override
  Future<void> playDemo(VoicePersona persona) async {
    playedVoiceIds.add(persona.voiceId);
  }

  @override
  Future<void> stopDemo() async {
    stopCalls += 1;
  }

  @override
  void dispose() {}
}

void main() {
  testWidgets(
      'PreferencesScreen selects Urdu, Pakistan region, plays demo, and saves',
      (WidgetTester tester) async {
    final fakeClient = _FakePreferencesApiClient();
    final spyPreview = _SpyVoicePreviewService();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          preferencesApiClientProvider.overrideWithValue(fakeClient),
          voicePreviewServiceProvider.overrideWithValue(spyPreview),
        ],
        child: const MaterialApp(home: PreferencesScreen()),
      ),
    );

    await tester.pumpAndSettle();

    // 1. Switch language to Urdu
    expect(find.byKey(const Key('language_dropdown')), findsOneWidget);
    await tester.tap(find.byKey(const Key('language_dropdown')));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Urdu (اردو)').last);
    await tester.pumpAndSettle();

    // 2. Switch country/region filter to Pakistan (PK)
    expect(find.byKey(const Key('region_dropdown')), findsOneWidget);
    await tester.tap(find.byKey(const Key('region_dropdown')));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Pakistan (PK)').last);
    await tester.pumpAndSettle();

    // 3. Tap Play Demo speaker button for Asad neural voice
    final playDemoFinder = find.byKey(const Key('play_demo_ur-PK-AsadNeural'));
    expect(playDemoFinder, findsOneWidget);
    await tester.tap(playDemoFinder);
    await tester.pumpAndSettle();

    expect(spyPreview.playedVoiceIds, <String>['ur-PK-AsadNeural']);

    // 4. Save preferences
    await tester.tap(find.byKey(const Key('save_preferences_button')));
    await tester.pumpAndSettle();

    expect(fakeClient.stored.language, 'ur');
    expect(fakeClient.stored.voice, 'ur-PK-AsadNeural');
    expect(fakeClient.stored.countryCode, 'pk');
  });
}
