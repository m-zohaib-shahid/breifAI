import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:just_audio_background/just_audio_background.dart';

import 'router.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await JustAudioBackground.init(
    androidNotificationChannelId: 'com.briefai.mobile.channel.audio',
    androidNotificationChannelName: 'BriefAI Audio Playback',
    androidNotificationOngoing: true,
    androidShowNotificationBadge: true,
  );
  runApp(
    const ProviderScope(
      child: BriefAiApp(),
    ),
  );
}

class BriefAiApp extends StatelessWidget {
  const BriefAiApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'BriefAI',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark(useMaterial3: true).copyWith(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFF59E0B),
          brightness: Brightness.dark,
        ),
      ),
      routerConfig: appRouter,
    );
  }
}
