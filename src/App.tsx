import React, { useCallback, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AuthUser, authService } from './services/authService';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';

type AppScreen = 'splash' | 'auth' | 'dashboard';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('splash');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() =>
    authService.getCurrentUser()
  );

  const handleSplashComplete = useCallback(() => {
    const existingUser = authService.getCurrentUser();
    if (existingUser) {
      setCurrentUser(existingUser);
      setScreen('dashboard');
    } else {
      setCurrentUser(null);
      setScreen('auth');
    }
  }, []);

  const handleAuthSuccess = useCallback((user: AuthUser) => {
    setCurrentUser(user);
    setScreen('dashboard');
  }, []);

  const handleSignOut = useCallback(async () => {
    await authService.signOut();
    setCurrentUser(null);
    setScreen('auth');
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {screen === 'splash' && <SplashScreen key="splash" onComplete={handleSplashComplete} />}

        {screen === 'auth' && (
          <AuthScreen key="auth" onAuthSuccess={handleAuthSuccess} />
        )}

        {screen === 'dashboard' && currentUser && (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            <Dashboard currentUser={currentUser} onSignOut={handleSignOut} />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
