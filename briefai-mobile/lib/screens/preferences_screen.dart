import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/user_preferences.dart';
import '../providers/preferences_provider.dart';

/// Settings / Preferences screen allowing selection of language, country/region,
/// host voice persona, and instant voice previews.
class PreferencesScreen extends ConsumerStatefulWidget {
  const PreferencesScreen({super.key});

  @override
  ConsumerState<PreferencesScreen> createState() => _PreferencesScreenState();
}

class _PreferencesScreenState extends ConsumerState<PreferencesScreen> {
  String? _selectedLanguage;
  String? _selectedVoice;
  String? _selectedCountryCode;
  String? _previewingVoiceId;
  bool _initialized = false;
  bool _isSaving = false;

  void _syncFromPreferences(UserPreferences prefs) {
    if (_initialized) return;
    _selectedLanguage = prefs.language;
    _selectedVoice = prefs.voice;
    _selectedCountryCode = prefs.countryCode;
    _initialized = true;
  }

  List<VoicePersona> _voicesForLanguage(String languageCode) {
    return kDefaultVoiceCatalog
        .where((persona) => persona.language == languageCode)
        .toList(growable: false);
  }

  Future<void> _handlePreviewVoice(VoicePersona persona) async {
    final previewService = ref.read(voicePreviewServiceProvider);
    if (_previewingVoiceId == persona.voiceId) {
      await previewService.stopDemo();
      if (!mounted) return;
      setState(() => _previewingVoiceId = null);
      return;
    }

    setState(() => _previewingVoiceId = persona.voiceId);
    try {
      await previewService.playDemo(persona);
    } catch (error) {
      if (!mounted) return;
      setState(() => _previewingVoiceId = null);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not play preview for ${persona.displayName}: $error'),
          backgroundColor: Colors.redAccent,
        ),
      );
    }
  }

  Future<void> _handleSave(UserPreferences basePrefs) async {
    final lang = _selectedLanguage ?? basePrefs.language;
    final voice = _selectedVoice ?? defaultVoiceForLanguage(lang);
    final country = _selectedCountryCode ?? basePrefs.countryCode;

    setState(() => _isSaving = true);
    await ref.read(preferencesProvider.notifier).savePreferences(
          basePrefs.copyWith(
            language: lang,
            voice: voice,
            countryCode: country,
          ),
        );
    if (!mounted) return;
    setState(() => _isSaving = false);

    final currentState = ref.read(preferencesProvider);
    final messenger = ScaffoldMessenger.of(context);
    if (currentState.hasError) {
      messenger.showSnackBar(
        SnackBar(
          content: Text('Failed to save preferences: ${currentState.error}'),
          backgroundColor: Colors.redAccent,
        ),
      );
      return;
    }

    messenger.showSnackBar(
      const SnackBar(
        content: Text(
          'Preferences saved! Your next briefing will use these settings.',
        ),
        backgroundColor: Color(0xFFF59E0B),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncPrefs = ref.watch(preferencesProvider);

    return Scaffold(
      backgroundColor: const Color(0xFF020617),
      appBar: AppBar(
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
        title: const Text('Settings & Preferences'),
      ),
      body: asyncPrefs.when(
        loading: () => const Center(
          child: CircularProgressIndicator(color: Color(0xFFF59E0B)),
        ),
        error: (error, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Could not load preferences: $error',
                  style: const TextStyle(color: Colors.redAccent),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: () => ref.invalidate(preferencesProvider),
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
        data: (prefs) {
          _syncFromPreferences(prefs);
          final activeLanguage = _selectedLanguage ?? prefs.language;
          final activeRegion = _selectedCountryCode ?? prefs.countryCode;
          final availableVoices = _voicesForLanguage(activeLanguage);
          final activeVoice = availableVoices.any((v) => v.voiceId == _selectedVoice)
              ? _selectedVoice!
              : availableVoices.first.voiceId;

          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const Text(
                'Briefing Language',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Briefings are written directly in your chosen language while keeping common names and technical terms clear.',
                style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                key: const Key('language_dropdown'),
                initialValue: activeLanguage,
                dropdownColor: const Color(0xFF0F172A),
                style: const TextStyle(color: Colors.white, fontSize: 14),
                decoration: InputDecoration(
                  filled: true,
                  fillColor: const Color(0xFF0F172A),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Color(0xFF334155)),
                  ),
                ),
                items: kSupportedLanguages
                    .map(
                      (lang) => DropdownMenuItem<String>(
                        value: lang.code,
                        child: Text('${lang.label} (${lang.nativeLabel})'),
                      ),
                    )
                    .toList(growable: false),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() {
                    _selectedLanguage = value;
                    _selectedVoice = defaultVoiceForLanguage(value);
                  });
                },
              ),
              const SizedBox(height: 24),
              const Text(
                'News Country / Region Filter',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Prioritize headlines matching your chosen country or listen to global updates.',
                style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                key: const Key('region_dropdown'),
                initialValue: activeRegion,
                dropdownColor: const Color(0xFF0F172A),
                style: const TextStyle(color: Colors.white, fontSize: 14),
                decoration: InputDecoration(
                  filled: true,
                  fillColor: const Color(0xFF0F172A),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Color(0xFF334155)),
                  ),
                ),
                items: kSupportedRegions
                    .map(
                      (reg) => DropdownMenuItem<String>(
                        value: reg.code,
                        child: Text('${reg.label} (${reg.code.toUpperCase()})'),
                      ),
                    )
                    .toList(growable: false),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() => _selectedCountryCode = value);
                },
              ),
              const SizedBox(height: 28),
              const Text(
                'Host Voice',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              ...availableVoices.map(
                (persona) {
                  final selected = persona.voiceId == activeVoice;
                  final isPreviewPlaying = _previewingVoiceId == persona.voiceId;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: InkWell(
                      key: Key('voice_option_${persona.voiceId}'),
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => setState(() => _selectedVoice = persona.voiceId),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: selected
                              ? const Color(0x26F59E0B)
                              : const Color(0xFF0F172A),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: selected
                                ? const Color(0xFFF59E0B)
                                : const Color(0xFF1E293B),
                          ),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${persona.displayName} · ${persona.gender}',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w600,
                                      fontSize: 14,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    persona.style,
                                    style: const TextStyle(
                                      color: Color(0xFF94A3B8),
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              key: Key('play_demo_${persona.voiceId}'),
                              tooltip: isPreviewPlaying ? 'Stop preview' : 'Preview voice',
                              onPressed: () => _handlePreviewVoice(persona),
                              icon: Icon(
                                isPreviewPlaying
                                    ? Icons.stop_circle
                                    : Icons.volume_up_rounded,
                                color: const Color(0xFFF59E0B),
                              ),
                            ),
                            Icon(
                              selected
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_unchecked,
                              color: selected
                                  ? const Color(0xFFF59E0B)
                                  : const Color(0xFF64748B),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                key: const Key('save_preferences_button'),
                onPressed: _isSaving ? null : () => _handleSave(prefs),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFF59E0B),
                  foregroundColor: const Color(0xFF020617),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                icon: _isSaving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.check),
                label: Text(_isSaving ? 'Saving...' : 'Save Preferences'),
              ),
            ],
          );
        },
      ),
    );
  }
}
