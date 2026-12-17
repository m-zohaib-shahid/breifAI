import 'package:go_router/go_router.dart';

import '../screens/preferences_screen.dart';

final appRouter = GoRouter(
  initialLocation: '/preferences',
  routes: [
    GoRoute(
      path: '/preferences',
      builder: (context, state) => const PreferencesScreen(),
    ),
  ],
);
