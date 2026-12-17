import 'dart:typed_data';

import 'package:audio_session/audio_session.dart';
import 'package:dio/dio.dart';
import 'package:just_audio/just_audio.dart';
import 'package:just_audio_background/just_audio_background.dart';

import '../models/user_preferences.dart';

/// In-memory AudioSource backed by cached MP3 bytes so repeated voice demos
/// never spam the backend network.
class _InMemoryMp3AudioSource extends StreamAudioSource {
  _InMemoryMp3AudioSource(this._bytes, {super.tag});

  final Uint8List _bytes;

  @override
  Future<StreamAudioResponse> request([int? start, int? end]) async {
    final s = start ?? 0;
    final e = end ?? _bytes.length;
    return StreamAudioResponse(
      sourceLength: _bytes.length,
      contentLength: e - s,
      offset: s,
      stream: Stream<List<int>>.value(_bytes.sublist(s, e)),
      contentType: 'audio/mpeg',
    );
  }
}

/// Interface for playing cached voice demo samples in onboarding & settings.
abstract class VoicePreviewService {
  Future<void> playDemo(VoicePersona persona);
  Future<void> stopDemo();
  void dispose();
}

/// Free just_audio-backed voice preview service with in-memory byte cache.
class JustAudioVoicePreviewService implements VoicePreviewService {
  JustAudioVoicePreviewService({
    required Dio dio,
    AudioPlayer? player,
  })  : _dio = dio,
        _player = player ?? AudioPlayer();

  final Dio _dio;
  final AudioPlayer _player;
  final Map<String, Uint8List> _byteCache = <String, Uint8List>{};
  bool _sessionConfigured = false;

  Future<void> _ensureAudioSession() async {
    if (_sessionConfigured) return;
    final session = await AudioSession.instance;
    await session.configure(const AudioSessionConfiguration.speech());
    _sessionConfigured = true;
  }

  @override
  Future<void> playDemo(VoicePersona persona) async {
    await _ensureAudioSession();
    await _player.stop();

    var bytes = _byteCache[persona.voiceId];
    if (bytes == null) {
      final response = await _dio.get<List<int>>(
        persona.previewUrl,
        options: Options(responseType: ResponseType.bytes),
      );
      final data = response.data;
      if (data == null || data.isEmpty) {
        throw StateError('Empty audio demo bytes for ${persona.voiceId}');
      }
      bytes = Uint8List.fromList(data);
      _byteCache[persona.voiceId] = bytes;
    }

    await _player.setAudioSource(
      _InMemoryMp3AudioSource(
        bytes,
        tag: MediaItem(
          id: 'demo_${persona.voiceId}',
          album: 'BriefAI Voice Demos',
          title: '${persona.displayName} (${persona.style})',
          artist: 'BriefAI Edge-TTS',
        ),
      ),
    );
    await _player.play();
  }

  @override
  Future<void> stopDemo() async {
    await _player.stop();
  }

  @override
  void dispose() {
    _player.dispose();
  }
}

/// Background-capable Briefing player with lock-screen MediaItem notification controls.
class BriefingAudioController {
  BriefingAudioController({AudioPlayer? player})
      : _player = player ?? AudioPlayer();

  final AudioPlayer _player;
  bool _sessionConfigured = false;

  AudioPlayer get player => _player;

  Future<void> configureAudioSession() async {
    if (_sessionConfigured) return;
    final session = await AudioSession.instance;
    await session.configure(const AudioSessionConfiguration.speech());
    _sessionConfigured = true;
  }

  Future<void> loadAndPlay({
    required String briefingId,
    required String audioUrl,
    required String title,
    required String voiceName,
    double playbackSpeed = 1.0,
  }) async {
    await configureAudioSession();
    await _player.setAudioSource(
      AudioSource.uri(
        Uri.parse(audioUrl),
        tag: MediaItem(
          id: briefingId,
          album: 'BriefAI Morning Briefing',
          title: title,
          artist: voiceName,
        ),
      ),
    );
    await _player.setSpeed(playbackSpeed);
    await _player.play();
  }

  Future<void> pause() => _player.pause();
  Future<void> play() => _player.play();
  Future<void> seek(Duration position) => _player.seek(position);
  void dispose() => _player.dispose();
}
