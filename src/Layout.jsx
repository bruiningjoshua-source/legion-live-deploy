import { useAuth } from '@/lib/supabase/SupabaseAuthContext';
import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { initLegionForge, legionBus, legionStorage } from '@/components/core/legion';
import Navbar from '@/components/layout/Navbar.jsx';
import BottomNav from '@/components/layout/BottomNav.jsx';
import LoadingScreen from '@/components/shared/LoadingScreen';
import PageThemeBackground, { PAGE_BACKGROUNDS } from '@/components/shared/PageThemeBackground';
import ShieldMenu from '@/components/shared/ShieldMenu.jsx';
import AnimatedBackground, { PAGE_THEME_MAP } from '@/components/shared/AnimatedBackground';
import ErrorBoundary from '@/components/shared/ErrorBoundary';
import NetworkStatus from '@/components/shared/NetworkStatus';
import { RateLimitProvider } from '@/components/security/RateLimiter';
import { CSRFProvider } from '@/components/security/CSRFProtection';
import { ErrorTrackerProvider } from '@/components/monitoring/ErrorTracker';
import InstallPrompt from '@/components/pwa/InstallPrompt';
import PWAInstallBanner from '@/components/pwa/PWAInstallBanner';
import AgeVerificationGate from '@/components/auth/AgeVerificationGate';
import GettingStartedTutorial from '@/components/onboarding/GettingStartedTutorial';
import CreatorOnboarding from '@/components/onboarding/CreatorOnboarding';
import useScrollPreservation from '@/components/navigation/useScrollPreservation';
import NotificationService from '@/components/services/NotificationService';
import OfflineService from '@/components/services/OfflineService';
import { Toaster } from 'sonner';
import { AnimatePresence } from 'framer-motion';

export default function Layout({ children, currentPageName }) {
  const [showLoadingScreen, setShowLoadingScreen] = useState(false);
  const [showAgeVerification, setShowAgeVerification] = useState(false);
  const [showShieldMenu, setShowShieldMenu] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  
  // Single initializer for all localStorage-backed preferences (via legionStorage)
  const [prefs, setPrefs] = useState(() => ({
    theme:      legionStorage.get('theme', 'auto'),
    particles:  legionStorage.get('particles', 'medium'),
    animatedBg: legionStorage.get('animated_bg', true),
  }));
  // Theme resolution: if the user has explicitly chosen a theme (not 'auto'),
  // honor it everywhere. Otherwise use the Roman theme matched to the page.
  const userThemePref = prefs.theme; // 'auto' | 'roman' | 'neon' | a specific theme
  const pageTheme = PAGE_THEME_MAP[currentPageName] || 'roman_forum';
  const currentTheme = (!userThemePref || userThemePref === 'auto') ? pageTheme : userThemePref;
  const particleIntensity = prefs.particles;
  const animatedBg = prefs.animatedBg;
  const [background, setBackground] = useState(() => legionStorage.get('background', localStorage.getItem('legion_background') || 'auto'));
  const [customBgUrl, setCustomBgUrl] = useState(() => localStorage.getItem('legion_custom_bg_url') || '');
  const [customBgType, setCustomBgType] = useState(() => localStorage.getItem('legion_custom_bg_type') || 'image');

  // Toggle a body class so pages that paint an opaque background go transparent
  // when a custom wallpaper OR a themed page background is active.
  useEffect(() => {
    const customActive = background === 'custom' && !!customBgUrl;
    const themedActive = !customActive && !!PAGE_BACKGROUNDS[currentPageName];
    document.body.classList.toggle('ll-custom-bg', customActive || themedActive);
    return () => document.body.classList.remove('ll-custom-bg');
  }, [background, customBgUrl, currentPageName]);
  const setCurrentTheme     = useCallback((v) => { legionStorage.set('theme', v);       setPrefs(p => ({ ...p, theme: v })); }, []);
  const setParticleIntensity= useCallback((v) => { legionStorage.set('particles', v);    setPrefs(p => ({ ...p, particles: v })); }, []);
  const setAnimatedBg       = useCallback((v) => { legionStorage.set('animated_bg', v);  setPrefs(p => ({ ...p, animatedBg: v })); }, []);

  // Boot the Legion forge fingerprint + tamper detection
  useEffect(() => {
    const cleanup = initLegionForge();
    return cleanup;
  }, []);

  // Preserve scroll positions across navigation for native-like back stack
  useScrollPreservation();

  // Initialize offline support
  useEffect(() => {
    OfflineService.init();
  }, []);

  const { isAuthenticated } = useAuth();

  useEffect(() => {
    // The signed-in intro includes shortcuts that need an account.
    if (!isAuthenticated) return;
    const sessionKey = window.__legionSessionStarted;
    if (!sessionKey) {
      window.__legionSessionStarted = true;
      setShowLoadingScreen(true);
    }
  }, [isAuthenticated]);

  const { data: currentUser, refetch: refetchUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 1
  });

  const user = isAuthenticated ? currentUser : null;

  useEffect(() => {
    // Show the age gate on startup for any signed-in, non-admin user who
    // hasn't verified their age yet. Blocks until they confirm 21+.
    if (user && user.role !== 'admin' && !user.age_verified) {
      setShowAgeVerification(true);
    } else {
      setShowAgeVerification(false);
    }
  }, [user]);

  // Show tutorial for new users — cleanup ensures it only fires once
  useEffect(() => {
    if (user && !localStorage.getItem('legion_tutorial_completed')) {
      const timer = setTimeout(() => setShowTutorial(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [user?.email]);

  // Start live notification monitoring for followed creators
  useEffect(() => {
    if (user?.email) {
      NotificationService.startMonitoring(user.email);
      return () => NotificationService.stopMonitoring();
    }
  }, [user?.email]);

  const walletCreatingRef = useRef(false);
  const { data: wallet } = useQuery({
    queryKey: ['user-wallet', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      // Mutex via ref to prevent race-condition double-create
      if (walletCreatingRef.current) return null;
      try {
        const wallets = await base44.entities.Wallet.filter({ user_email: user.email }, null, 1);
        if (wallets.length > 0) return wallets[0];
        walletCreatingRef.current = true;
        // Double-check after acquiring mutex (another query could have created it)
        const recheck = await base44.entities.Wallet.filter({ user_email: user.email }, null, 1);
        if (recheck.length > 0) {
          walletCreatingRef.current = false;
          return recheck[0];
        }
        const newWallet = await base44.entities.Wallet.create({ 
          user_email: user.email, 
          denarii_balance: 500,
          sestertii_balance: 0,
          as_balance: 0
        });
        walletCreatingRef.current = false;
        return newWallet;
      } catch (error) {
        walletCreatingRef.current = false;
        console.error('Wallet fetch failed:', error);
        // One more attempt to fetch in case create failed due to race
        const fallback = await base44.entities.Wallet.filter({ user_email: user.email }, null, 1).catch(() => []);
        return fallback[0] || null;
      }
    },
    enabled: !!user?.email,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: 1
  });

  // Disable heavy animations on mobile for performance
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const needsAnimatedBg = !['GoLive', 'WatchStream', 'LegionAI'].includes(currentPageName);
  const optimizedParticles = isMobile ? 'low' : particleIntensity;

  // CSS variables and animations are now in globals.css

  // Listen for theme changes via the Legion event bus (Settings page)
  useEffect(() => {
    const unsub = legionBus.on('theme-change', ({ theme, particles, animatedBg: bg, background: bgMode, customBgUrl: cbg, customBgType: cbt }) => {
      if (theme)             setCurrentTheme(theme);
      if (particles)         setParticleIntensity(particles);
      if (bg !== undefined)  setAnimatedBg(bg);
      if (bgMode !== undefined) setBackground(bgMode);
      if (cbg !== undefined) setCustomBgUrl(cbg);
      if (cbt) setCustomBgType(cbt);
    });
    // Also keep the legacy DOM-event listener for backward compat
    const domHandler = (e) => {
      if (e.detail?.theme)              setCurrentTheme(e.detail.theme);
      if (e.detail?.particles)          setParticleIntensity(e.detail.particles);
      if (e.detail?.animatedBg !== undefined) setAnimatedBg(e.detail.animatedBg);
      if (e.detail?.background !== undefined) setBackground(e.detail.background);
      if (e.detail?.customBgUrl !== undefined) setCustomBgUrl(e.detail.customBgUrl);
      if (e.detail?.customBgType) setCustomBgType(e.detail.customBgType);
    };
    window.addEventListener('legion-theme-change', domHandler);
    return () => { unsub(); window.removeEventListener('legion-theme-change', domHandler); };
  }, [setCurrentTheme, setParticleIntensity, setAnimatedBg]);

  const handleTutorialComplete = () => {
    localStorage.setItem('legion_tutorial_completed', 'true');
    setShowTutorial(false);
  };

  const renderContent = () => (
    <>
      {/* Themed per-page backdrop (only when no custom user wallpaper) */}
      {!(background === 'custom' && customBgUrl) && (
        <PageThemeBackground pageName={currentPageName} />
      )}

      <AnimatePresence>
        {showLoadingScreen && <LoadingScreen onComplete={() => setShowLoadingScreen(false)} />}
      </AnimatePresence>

      {/* PWA Install Banner */}
      <PWAInstallBanner />

      {/* Creator Onboarding — shown once on first login */}
      <AnimatePresence>
        {showOnboarding && user && (
          <CreatorOnboarding user={user} onComplete={() => {
            setShowOnboarding(false);
            localStorage.setItem('legion_onboarding_done', '1');
          }} />
        )}
      </AnimatePresence>
      
      {showTutorial && user && (
        <GettingStartedTutorial 
          onComplete={handleTutorialComplete} 
          onDismiss={handleTutorialComplete} 
        />
      )}
      
      <ShieldMenu isGuest={!isAuthenticated} isOpen={showShieldMenu} onClose={() => setShowShieldMenu(false)} />
      
      {showAgeVerification && user && user.role !== 'admin' && (
        <AgeVerificationGate 
          user={user} 
          onVerified={() => { setShowAgeVerification(false); refetchUser(); }} 
        />
      )}
      
      {/* Theme variables are now in globals.css */}
      
      {!['VideoEditor', 'WatchStream', 'WatchMarketplaceLive'].includes(currentPageName) && (
        <Navbar user={user} wallet={wallet} currentPageName={currentPageName} onOpenShieldMenu={() => setShowShieldMenu(true)} />
      )}
      
      <main
        className={`${
          ['GoLive', 'WatchStream', 'VideoEditor'].includes(currentPageName)
            ? 'h-screen overflow-hidden'
          : currentPageName === 'LegionAI'
            ? 'h-screen overflow-hidden pb-16'
            : 'min-h-screen pb-24'
        }`}
        style={
          // Fullscreen immersive pages manage their own layout (no navbar offset).
          ['GoLive', 'WatchStream', 'VideoEditor'].includes(currentPageName)
            ? undefined
            : { paddingTop: 'calc(3.5rem + env(safe-area-inset-top))' }
        }
      >
        <Suspense fallback={
          <div className="flex items-center justify-center min-h-[60vh]">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-white/40 text-xs font-medium">Loading…</span>
            </div>
          </div>
        }>
          {children}
        </Suspense>
      </main>
      
      {!['GoLive', 'WatchStream', 'WatchMarketplaceLive', 'VideoEditor'].includes(currentPageName) && <BottomNav />}
      
      <InstallPrompt />
      

    </>
  );

  return (
    <ErrorBoundary>
      <CSRFProvider>
        <RateLimitProvider>
          <ErrorTrackerProvider user={user}>
            <NetworkStatus />
            <Toaster 
              position="top-center" 
              toastOptions={{
                style: {
                  background: '#1c1917',
                  border: '1px solid rgba(217, 119, 6, 0.3)',
                  color: '#fef3c7'
                }
              }}
            />
            
            {needsAnimatedBg ? (
              <AnimatedBackground
                theme={currentTheme}
                intensity={optimizedParticles}
                showParticles={optimizedParticles !== 'off' && background !== 'custom'}
                customBgUrl={background === 'custom' ? customBgUrl : ''}
                customBgType={customBgType}
              >
                <div className="min-h-screen">

                  {renderContent()}
                </div>
              </AnimatedBackground>
            ) : (
              <div className="min-h-screen" style={{ background: "var(--ll-bg)" }}>
                {renderContent()}
              </div>
            )}
          </ErrorTrackerProvider>
        </RateLimitProvider>
      </CSRFProvider>
    </ErrorBoundary>
  );
}
