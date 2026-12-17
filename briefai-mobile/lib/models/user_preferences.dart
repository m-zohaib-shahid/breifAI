/// Domain models and supported language, region, and voice demo personas.
class VoicePersona {
  const VoicePersona({
    required this.voiceId,
    required this.displayName,
    required this.language,
    required this.locale,
    required this.gender,
    required this.style,
    required this.previewUrl,
  });

  final String voiceId;
  final String displayName;
  final String language;
  final String locale;
  final String gender;
  final String style;
  final String previewUrl;

  factory VoicePersona.fromJson(Map<String, dynamic> json) {
    final id = json['voice_id'] as String;
    return VoicePersona(
      voiceId: id,
      displayName: json['display_name'] as String,
      language: json['language'] as String,
      locale: json['locale'] as String,
      gender: json['gender'] as String,
      style: json['style'] as String,
      previewUrl:
          (json['preview_url'] as String?) ?? '/v1/preferences/voices/$id/preview',
    );
  }
}

class LanguageOption {
  const LanguageOption({
    required this.code,
    required this.label,
    required this.nativeLabel,
  });

  final String code;
  final String label;
  final String nativeLabel;
}

class RegionOption {
  const RegionOption({
    required this.code,
    required this.label,
    required this.description,
  });

  final String code;
  final String label;
  final String description;
}

const List<LanguageOption> kSupportedLanguages = [
  LanguageOption(code: 'en', label: 'English', nativeLabel: 'English'),
  LanguageOption(code: 'ur', label: 'Urdu', nativeLabel: 'اردو'),
];

const List<RegionOption> kSupportedRegions = [
  RegionOption(
    code: 'global',
    label: 'Global',
    description: 'Worldwide top wires & international technology coverage',
  ),
  RegionOption(
    code: 'us',
    label: 'United States',
    description: 'Prioritize US markets, policy & engineering feeds',
  ),
  RegionOption(
    code: 'pk',
    label: 'Pakistan',
    description: 'Prioritize Pakistan domestic & regional tech/economy feeds',
  ),
];

const List<VoicePersona> kDefaultVoiceCatalog = [
  VoicePersona(
    voiceId: 'en-US-AndrewMultilingualNeural',
    displayName: 'Andrew Multilingual',
    language: 'en',
    locale: 'en-US',
    gender: 'Male',
    style: 'Warm & Expressive Radio Host',
    previewUrl: '/v1/preferences/voices/en-US-AndrewMultilingualNeural/preview',
  ),
  VoicePersona(
    voiceId: 'en-US-AvaMultilingualNeural',
    displayName: 'Ava Multilingual',
    language: 'en',
    locale: 'en-US',
    gender: 'Female',
    style: 'Bright, Conversational Anchor',
    previewUrl: '/v1/preferences/voices/en-US-AvaMultilingualNeural/preview',
  ),
  VoicePersona(
    voiceId: 'en-US-BrianMultilingualNeural',
    displayName: 'Brian Multilingual',
    language: 'en',
    locale: 'en-US',
    gender: 'Male',
    style: 'Deep, Authoritative Narrator',
    previewUrl: '/v1/preferences/voices/en-US-BrianMultilingualNeural/preview',
  ),
  VoicePersona(
    voiceId: 'en-US-EmmaMultilingualNeural',
    displayName: 'Emma Multilingual',
    language: 'en',
    locale: 'en-US',
    gender: 'Female',
    style: 'Natural Morning Co-Host',
    previewUrl: '/v1/preferences/voices/en-US-EmmaMultilingualNeural/preview',
  ),
  VoicePersona(
    voiceId: 'ur-PK-AsadNeural',
    displayName: 'Asad',
    language: 'ur',
    locale: 'ur-PK',
    gender: 'Male',
    style: 'Expressive Studio Anchor',
    previewUrl: '/v1/preferences/voices/ur-PK-AsadNeural/preview',
  ),
  VoicePersona(
    voiceId: 'ur-PK-UzmaNeural',
    displayName: 'Uzma',
    language: 'ur',
    locale: 'ur-PK',
    gender: 'Female',
    style: 'Warm & Natural Storyteller',
    previewUrl: '/v1/preferences/voices/ur-PK-UzmaNeural/preview',
  ),
  VoicePersona(
    voiceId: 'ur-IN-SalmanNeural',
    displayName: 'Salman',
    language: 'ur',
    locale: 'ur-IN',
    gender: 'Male',
    style: 'Calm Broadcast Anchor',
    previewUrl: '/v1/preferences/voices/ur-IN-SalmanNeural/preview',
  ),
  VoicePersona(
    voiceId: 'ur-IN-GulNeural',
    displayName: 'Gul',
    language: 'ur',
    locale: 'ur-IN',
    gender: 'Female',
    style: 'Gentle Morning Host',
    previewUrl: '/v1/preferences/voices/ur-IN-GulNeural/preview',
  ),
];

String defaultVoiceForLanguage(String languageCode) {
  return languageCode == 'ur'
      ? 'ur-PK-AsadNeural'
      : 'en-US-AndrewMultilingualNeural';
}

class UserPreferences {
  const UserPreferences({
    required this.language,
    required this.voice,
    required this.countryCode,
    required this.wakeTime,
    required this.targetDurationSeconds,
    required this.playbackSpeed,
    required this.topicsCsv,
  });

  final String language;
  final String voice;
  final String countryCode;
  final String wakeTime;
  final int targetDurationSeconds;
  final double playbackSpeed;
  final String topicsCsv;

  factory UserPreferences.defaults() {
    return const UserPreferences(
      language: 'en',
      voice: 'en-US-AndrewMultilingualNeural',
      countryCode: 'global',
      wakeTime: '06:30',
      targetDurationSeconds: 300,
      playbackSpeed: 1.0,
      topicsCsv: 'weather,tech,world,calendar,markets',
    );
  }

  factory UserPreferences.fromJson(Map<String, dynamic> json) {
    return UserPreferences(
      language: (json['language'] as String?) ?? 'en',
      voice: (json['voice'] as String?) ?? 'en-US-AndrewMultilingualNeural',
      countryCode: (json['country_code'] as String?) ?? 'global',
      wakeTime: (json['wake_time'] as String?) ?? '06:30',
      targetDurationSeconds: (json['target_duration_seconds'] as int?) ?? 300,
      playbackSpeed: ((json['playback_speed'] as num?) ?? 1.0).toDouble(),
      topicsCsv:
          (json['topics_csv'] as String?) ?? 'weather,tech,world,calendar,markets',
    );
  }

  Map<String, dynamic> toUpdateJson() {
    return {
      'language': language,
      'voice': voice,
      'country_code': countryCode,
      'wake_time': wakeTime,
      'target_duration_seconds': targetDurationSeconds,
      'playback_speed': playbackSpeed,
      'topics_csv': topicsCsv,
    };
  }

  UserPreferences copyWith({
    String? language,
    String? voice,
    String? countryCode,
    String? wakeTime,
    int? targetDurationSeconds,
    double? playbackSpeed,
    String? topicsCsv,
  }) {
    return UserPreferences(
      language: language ?? this.language,
      voice: voice ?? this.voice,
      countryCode: countryCode ?? this.countryCode,
      wakeTime: wakeTime ?? this.wakeTime,
      targetDurationSeconds:
          targetDurationSeconds ?? this.targetDurationSeconds,
      playbackSpeed: playbackSpeed ?? this.playbackSpeed,
      topicsCsv: topicsCsv ?? this.topicsCsv,
    );
  }
}
