import React from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Navigate, Route, Routes, Link, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/supabase/SupabaseAuthContext';
import { MiniPlayerProvider } from '@/components/stream/MiniPlayerContext';
import FloatingMiniPlayer from '@/components/stream/FloatingMiniPlayer';
import Auth, { isAuthRoute, isRecoveryRoute } from './pages/Auth';
import DailyLoginReward from '@/components/rewards/DailyLoginReward';
import OnboardingFlow from '@/components/onboarding/OnboardingFlow';


const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const guestPages = new Set(['Home', 'Explore', 'HelpAndInfo', 'CommunityGuidelines', 'PrivacyPolicy', 'TermsOfService']);

function GuestSignInPrompt({ page }) {
  const { pathname, search, hash } = useLocation();
  const login = '/login?' + new URLSearchParams({ next: pathname + search + hash });
  let message = 'Sign in to access this part of Legion Live.';
  if (page.startsWith('Watch') || page === 'TheAmphitheatre' || page === 'Videos') {
    message = 'Sign in to watch streams and videos.';
  } else if (['GoLive', 'AffiliateGoLive', 'CreatorStudio'].includes(page)) {
    message = 'Sign in to start a stream or use creator tools.';
  } else if (page.startsWith('Affiliate') || ['Wallet', 'PPVEvents'].includes(page)) {
    message = 'Sign in to use the marketplace, manage your wallet, or make purchases.';
  }

  return (
    <section className="mx-auto max-w-md px-4 py-20 text-center text-white">
      <h1 className="text-2xl font-bold">Sign in to continue</h1>
      <p className="mb-6 mt-2 text-gray-300">{message}</p>
      <Link to={login} className="inline-flex rounded-xl bg-amber-500 px-5 py-3 font-bold text-black hover:bg-amber-400">
        Sign in
      </Link>
      <p className="mt-5"><Link to="/explore" className="text-gray-300 underline">Keep browsing</Link></p>
    </section>
  );
}

const AuthenticatedApp = () => {
  const location = useLocation();
  const { isLoadingAuth, isAuthenticated, user } = useAuth();

  const [showDailyReward, setShowDailyReward] = React.useState(false);
  const [showOnboarding, setShowOnboarding] = React.useState(false);

  React.useEffect(() => {
    if (!user?.email) return;
    if (!localStorage.getItem('ll_onboarded')) {
      const t = setTimeout(() => setShowOnboarding(true), 1500);
      return () => clearTimeout(t);
    }
  }, [user?.email]);

  React.useEffect(() => {
    if (!user?.email) return;
    const key = 'll_last_reward_claimed';
    const today = new Date().toISOString().split('T')[0];
    // Only skip if the user already CLAIMED today (not just saw the modal)
    if (localStorage.getItem(key) === today) return;
    const t = setTimeout(() => setShowDailyReward(true), 2000);
    return () => clearTimeout(t);
  }, [user?.email]);

  if (isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/" element={
          <LayoutWrapper currentPageName={mainPageKey}>
            <MainPage />
          </LayoutWrapper>
        } />
        {Object.entries(Pages).map(([path, Page]) => {
          const canBrowse = isAuthenticated || guestPages.has(path);
          const element = (
            <LayoutWrapper currentPageName={canBrowse ? path : 'Guest'}>
              {canBrowse ? <Page /> : <GuestSignInPrompt page={path} />}
            </LayoutWrapper>
          );

          return (
            <React.Fragment key={path}>
              <Route
                path={`/${path.replace(/([A-Z])/g, (m, l, i) => (i ? '-' : '') + l.toLowerCase())}`}
                element={element}
              />
              <Route path={`/${path}`} element={element} />
            </React.Fragment>
          );
        })}
        <Route path="/watch-highlight" element={<Navigate to={{ pathname: '/highlights', search: location.search }} replace />} />
        <Route path="/WatchHighlight" element={<Navigate to={{ pathname: '/highlights', search: location.search }} replace />} />
        <Route path="*" element={<PageNotFound />} />
      </Routes>
      {isAuthenticated && <FloatingMiniPlayer />}
      {showOnboarding && user && (
        <OnboardingFlow user={user} onComplete={() => setShowOnboarding(false)} />
      )}
      {showDailyReward && user && (
        <DailyLoginReward user={user} onClose={() => setShowDailyReward(false)} onClaimed={() => {
          localStorage.setItem('ll_last_reward_claimed', new Date().toISOString().split('T')[0]);
        }} />
      )}
    </>
  );
};

function AppRoutes() {
  const location = useLocation();
  return isAuthRoute(location.pathname) || isRecoveryRoute(location) ? <Auth /> : <AuthenticatedApp />;
}

function AppRoutes() {
  const location = useLocation();
  return isAuthRoute(location.pathname) || isRecoveryRoute(location) ? <Auth /> : <AuthenticatedApp />;
}

function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <MiniPlayerProvider>
          <Router>
            <NavigationTracker />
            <AppRoutes />
          </Router>
          <Toaster />
        </MiniPlayerProvider>
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
