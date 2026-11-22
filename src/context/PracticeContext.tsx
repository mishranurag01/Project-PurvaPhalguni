import type { CatalogState } from '../services/sharedCatalogSubscription';
import { navigateAfterPublicLogin } from '../shared/publicAuthNavigation';
import { bookingReferenceQuery } from '../shared/bookingPayment';
import { wakeRender } from '../services/renderWake';
import { appHref, stripAppBase } from '../shared/appNavigation';
import {resolveAppRoute} from '../shared/appRoutes';
import type { AdminState, ResourceRecord } from '../shared/adminResources';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { UserRole, WebsiteSettings, ServicePlan, UserProfile, BookingSession, ReviewItem } from '../types/practice';
import { PracticeStore } from '../services/store';
import { ToastMessage, ToastContainer } from '../components/ui/Toast';
import { logError } from '../errors/errorHandler';
import { UI_TIMINGS } from '../config/constants';

interface PracticeContextType {
  currentRole: UserRole;
  currentUser: UserProfile | undefined;
  activeUserId: string | null;
  isAuthenticated: boolean;
  currentRoute: string;
  publicTab: 'home' | 'services' | 'about' | 'booking';
  settings: WebsiteSettings;
  services: ServicePlan[];
  catalogStatus: CatalogState['status'];
  activeServices: ServicePlan[];
  users: UserProfile[];
  reviews: ReviewItem[];
  bookings: BookingSession[];
  preselectedService: ServicePlan | null;
  reducedMotion: boolean;
  toasts: ToastMessage[];

  // Actions & Routing
  navigateTo: (path: string) => void;
  signIn: (email: string, passwordCandidate: string) => Promise<UserProfile>;
  signInWithGoogle: (consentAccepted: boolean) => Promise<UserProfile>;
  registerClient: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    birthDate?: string;
    birthTime?: string;
    birthCity?: string;
    primaryIntention?: string;
    consentAccepted: boolean;
  }) => Promise<UserProfile>;
  setRole: (role: UserRole) => void;
  setSession: (userId: string | null, role: UserRole) => void;
  signOut: () => void;
  setPublicTab: (tab: 'home' | 'services' | 'about' | 'booking') => void;
  selectServiceForBooking: (service: ServicePlan) => void;
  clearPreselectedService: () => void;
  updateSettings: (newSettings: Partial<WebsiteSettings>) => Promise<void>;
  addBooking: (booking: BookingSession) => void;
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  refreshState: () => void;
}

const PracticeContext = createContext<PracticeContextType | undefined>(undefined);

const loadAuthService = () => import('../services/api/authService');

const PUBLIC_ROUTES = new Set(['/', '/about', '/feedback', '/login', '/policy', '/client', '/affiliate', '/admin', '/ram-shalaka', '/ayurveda/kapha', '/ayurveda/pitta', '/ayurveda/vata']);
function resolveRoute(pathname: string): string {
  const normalized = pathname.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
  if (normalized === '/affiliated') return '/affiliate';
  return PUBLIC_ROUTES.has(normalized) ? normalized : '/404';
}

export const PracticeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentRole, setCurrentRole] = useState<UserRole>('public');
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  activeUserIdRef.current = activeUserId;
  const startAuthRestoreRef = useRef<(() => void) | null>(null);
  const [currentRoute, setCurrentRoute] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location?.pathname) {
      return resolveAppRoute(window.location.pathname, import.meta.env.BASE_URL);
    }
    return '/';
  });
  const [publicTab, setPublicTabState] = useState<'home' | 'services' | 'about' | 'booking'>(() => {
    const tab = typeof window !== 'undefined' ? window.history.state?.publicTab : null;
    return ['home','services','booking'].includes(tab) ? tab : 'home';
  });
  const [settings, setSettings] = useState<WebsiteSettings>(() => PracticeStore.getSettings());
  const [services, setServices] = useState<ServicePlan[]>([]);
  const [users, setUsers] = useState<UserProfile[]>(() => PracticeStore.getUsers());
  const [reviews, setReviews] = useState<ReviewItem[]>(() => PracticeStore.getReviews());
  const [bookings, setBookings] = useState<BookingSession[]>(() => PracticeStore.getBookings());
  const [preselectedService, setPreselectedService] = useState<ServicePlan | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [catalogStatus,setCatalogStatus]=useState<CatalogState['status']>('loading');
  const catalogStatusRef = useRef<CatalogState['status']>('loading');
  const catalogServicesRef = useRef<CatalogState['catalog']>(null);
  useEffect(() => {
    let disposed = false;
    let stopCatalog: (() => void) | undefined;
    let stopAdministration: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      void Promise.all([
        import('../services/visionServiceCatalog'),
        import('../services/adminPublic'),
      ]).then(([catalog, administration]) => {
        if (disposed) return;
        stopCatalog = catalog.subscribeVisionCatalog(
          error => logError(error, 'public service catalog'),
          state => {
            catalogServicesRef.current = state.catalog;
            catalogStatusRef.current = state.status;
            setCatalogStatus(state.status);
            setServices(state.status === 'ready' ? state.catalog?.services ?? [] : []);
          },
        );
        stopAdministration = administration.subscribeAdminPublic(
          error => logError(error, 'public administration subscription'),
        );
      }).catch(error => {
        if (!disposed) logError(error, 'Public data module loading');
      });
    }, 350);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      stopCatalog?.();
      stopAdministration?.();
    };
  }, []);

  // Browser navigation and URL synchronization
  const navigateTo = useCallback((path: string) => {
    if (PracticeStore.hasPendingAdministration) { window.dispatchEvent(new Event('admin-navigation-blocked')); return; }
    let target = stripAppBase(path, import.meta.env.BASE_URL);
    let nextTab: 'home' | 'services' | 'booking' | undefined;
    if (target === '/affiliated') target = '/affiliate';

    if (target === '/login' || target === '/booking') void wakeRender();
    if (target === '/services' || target === '/booking') {
      const tab = target.substring(1) as 'services' | 'about' | 'booking';
      nextTab = tab as 'services' | 'booking';
      setPublicTabState(nextTab);
      target = '/';
    } else if (target === '/' || target === '') {
      nextTab = 'home';
      setPublicTabState('home');
      target = '/';
    }

    setCurrentRoute(resolveAppRoute(target.split(/[?#]/)[0]));
    if (typeof window !== 'undefined' && window.history?.pushState) {
      const recovery = nextTab === 'booking' ? bookingReferenceQuery(window.location.search) : '';
      const browserUrl = appHref(target === '' ? '/' : target) + (recovery ? '?booking=' + encodeURIComponent(recovery) : '');
      if (window.location.pathname + window.location.search + window.location.hash !== browserUrl || (nextTab && window.history.state?.publicTab !== nextTab)) {
        window.history.pushState(nextTab ? { publicTab: nextTab } : null, '', browserUrl);
      } else if (nextTab) {
        window.history.replaceState({ ...window.history.state, publicTab: nextTab }, '', browserUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: nextTab === 'booking' || nextTab === 'services' ? 'instant' : 'smooth' });
  }, []);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (typeof window !== 'undefined' && window.location?.pathname) {
        const route = resolveAppRoute(window.location.pathname, import.meta.env.BASE_URL);
        setCurrentRoute(route);
        if (route === '/') setPublicTabState(['home','services','booking'].includes(event.state?.publicTab) ? event.state.publicTab : 'home');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync state from PracticeStore event bus
  const refreshState = useCallback(() => {
    try {
      // The complete public projection now owns contact fields as well; keeping
      // the previous footer fields would hide trusted cross-device updates.
      setSettings({ ...PracticeStore.getSettings() });
      setServices(catalogStatusRef.current === 'ready' ? catalogServicesRef.current?.services ?? [] : (PracticeStore.hasAdministrationConnection ? PracticeStore.getServices() : []));
      const storeUsers = PracticeStore.getUsers();
      setUsers((previous) => {
        // Keep the Firebase-resolved identity available to the UI when demo data refreshes.
        const authenticatedProfile = activeUserIdRef.current
          ? previous.find((user) => user.id === activeUserIdRef.current)
          : undefined;
        if (authenticatedProfile && !storeUsers.some((user) => user.id === authenticatedProfile.id)) {
          return [...storeUsers, authenticatedProfile];
        }
        return storeUsers;
      });
      setReviews(PracticeStore.getReviews());
      setBookings(PracticeStore.getBookings());
      // Authentication identity is owned by Firebase Auth, not PracticeStore.
    } catch (err) {
      logError(err, 'PracticeProvider.refreshState');
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mediaQuery.matches) {
        setReducedMotion(true);
      }
    }

    const unsubscribeStore = PracticeStore.subscribe(() => {
      refreshState();
    });
    return () => {
      unsubscribeStore();
    };
  }, [refreshState]);

  useEffect(() => {
    let disposed = false;
    let unsubscribeAuth: (() => void) | undefined;
    let timer: number | undefined;
    let restorePromise: Promise<void> | null = null;
    const restoreSession = () => {
      if (restorePromise) return;
      restorePromise = (async () => {
        try {
          const { authService } = await loadAuthService();
          if (disposed) return;
          unsubscribeAuth = authService.subscribeToAuthChanges(
            (session) => {
              if (!session.user || !session.isAuthenticated) {
                setCurrentRole('public');
                setActiveUserId(null);
                setUsers((previous) => previous.filter((user) => user.id !== activeUserIdRef.current));
                return;
              }
              setCurrentRole(session.user.role);
              setActiveUserId(session.user.id);
              setUsers((previous) => [
                ...previous.filter((user) => user.id !== session.user!.id),
                session.user!,
              ]);
            },
            (error) => logError(error, 'Firebase auth session restoration')
          );
        } catch (error) {
          logError(error, 'Firebase auth module loading');
        }
      })();
    };
    startAuthRestoreRef.current = restoreSession;
    if (currentRoute !== '/' && currentRoute !== '/about') restoreSession();
    else timer = window.setTimeout(restoreSession, 1500);
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      unsubscribeAuth?.();
      startAuthRestoreRef.current = null;
    };
  }, []);

  useEffect(() => {
    if ((currentRoute !== '/' && currentRoute !== '/about') || publicTab === 'booking') {
      startAuthRestoreRef.current?.();
    }
  }, [currentRoute, publicTab]);

  // Toast dispatchers
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newToast: ToastMessage = { ...toast, id };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      dismissToast(id);
    }, UI_TIMINGS.NOTIFICATION_AUTO_DISMISS_MS);
  }, [dismissToast]);

  /**
   * Unified Authentication Action:
   * Authenticates with Firebase email/password, resolves the trusted Firestore profile,
   * restores the authenticated identity in context, and redirects to its portal.
   */
  const completeLogin = useCallback((role: UserRole) => {
    navigateAfterPublicLogin(role, navigateTo, url => window.location.assign(url));
  }, [navigateTo]);

  const signIn = useCallback(
    async (email: string, passwordCandidate: string): Promise<UserProfile> => {
      const { authService } = await loadAuthService();
      const session = await authService.signInWithCredentials(email, passwordCandidate);
      if (!session.user) {
        throw new Error('Authentication succeeded but user identity could not be resolved.');
      }
      setUsers((previous) => [...previous.filter((user) => user.id !== session.user!.id), session.user!]);
      setCurrentRole(session.user.role);
      setActiveUserId(session.user.id);
      showToast({
        type: 'success',
        title: 'Authentication Granted',
        message: `Welcome, ${session.user.name}. Redirecting to your sanctuary portal.`
      });

      completeLogin(session.user.role);

      return session.user;
    },
    [completeLogin, showToast]
  );

  const signInWithGoogle = useCallback(async (consentAccepted: boolean): Promise<UserProfile> => {
    const { authService } = await loadAuthService();
    const session = await authService.signInWithGoogle(consentAccepted);
    if (!session.user) throw new Error('Google authentication succeeded but the client profile could not be resolved.');
    setUsers((previous) => [...previous.filter((user) => user.id !== session.user!.id), session.user!]);
    setCurrentRole(session.user.role);
    setActiveUserId(session.user.id);
    showToast({ type: 'success', title: 'Google Sign-In Successful', message: `Welcome, ${session.user.name}. Opening your authorized portal.` });
    completeLogin(session.user.role);
    return session.user;
  }, [completeLogin, showToast]);

  /**
   * Client Self-Registration Action:
   * Creates a Firebase Authentication account and a client-only Firestore profile,
   * then routes the authenticated user to /client.
   */
  const registerClient = useCallback(
    async (data: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      birthDate?: string;
      birthTime?: string;
      birthCity?: string;
      primaryIntention?: string;
      consentAccepted: boolean;
    }): Promise<UserProfile> => {
      const { authService } = await loadAuthService();
      const session = await authService.registerClient(data);
      if (!session.user) {
        throw new Error('Registration failed.');
      }
      setUsers((previous) => [...previous.filter((user) => user.id !== session.user!.id), session.user!]);
      setCurrentRole('client');
      setActiveUserId(session.user.id);
      showToast({
        type: 'success',
        title: 'Client Sanctuary Established',
        message: `Welcome to PurvaPhalguni, ${session.user.name}. Entering client portal.`
      });
      completeLogin(session.user.role);
      return session.user;
    },
    [completeLogin, showToast]
  );

  /**
   * Role change:
   * CRITICAL SECURITY PRINCIPLE: Role changes must not establish authentication.
   * If a user was authenticated, changing to an unauthenticated role clears activeUserId.
   */
  const setRole = useCallback(
    (role: UserRole) => {
      // UI role selection must never grant privileges. Only Firebase's resolved
      // profile can determine the active role.
      if (role === 'public') {
        void loadAuthService().then(({ authService }) => authService.signOut());
        setCurrentRole('public');
        setActiveUserId(null);
        navigateTo('/');
        return;
      }
      if (!activeUserId || role !== currentRole) return;
      if (role === 'client') navigateTo('/client');
      else if (role === 'affiliate') navigateTo('/affiliate');
      else if (role === 'admin') navigateTo('/');
    },
    [activeUserId, currentRole, navigateTo]
  );

  /**
   * Explicit Session Establishment:
   * Sets the authenticated session with verified user ID and role.
   */
  const setSession = useCallback(
    (userId: string | null, role: UserRole) => {
      // This legacy API can navigate only to the already authenticated identity;
      // it cannot create or change a Firebase session or role.
      if (role === 'public' || userId === null) {
        void loadAuthService().then(({ authService }) => authService.signOut());
        setCurrentRole('public');
        setActiveUserId(null);
        navigateTo('/');
        return;
      }
      if (userId !== activeUserId || role !== currentRole) return;
      if (role === 'client') navigateTo('/client');
      else if (role === 'affiliate') navigateTo('/affiliate');
      else if (role === 'admin') navigateTo('/');
    },
    [activeUserId, currentRole, navigateTo]
  );

  /**
   * Terminate Session:
   * Clears authenticated session and returns to public role.
   */
  const signOut = useCallback(() => {
    void loadAuthService().then(({ authService }) => authService.signOut());
    PracticeStore.clearSession();
    setCurrentRole('public');
    setActiveUserId(null);
    setPublicTabState('home');
    navigateTo('/');
  }, [navigateTo]);

  const setPublicTab = useCallback((tab: 'home' | 'services' | 'about' | 'booking') => {
    if (tab === 'booking') void wakeRender();
    if (tab === 'about') {
      navigateTo('/about');
      return;
    }
    navigateTo(tab === 'home' ? '/' : '/' + tab);
  }, [navigateTo]);

  const selectServiceForBooking = useCallback((service: ServicePlan) => {
    if (!service.isActive) return;
    setPreselectedService(service);
    navigateTo('/booking');
  }, [navigateTo]);

  const clearPreselectedService = useCallback(() => {
    setPreselectedService(null);
  }, []);

  const updateSettings = useCallback(async (newSettings: Partial<WebsiteSettings>) => {
    try {
      const { studioRequest } = await import('../services/studio/studioApi');
      const { auth } = await import('../services/firebase');
      if (!auth.currentUser) throw new Error('Sign in as an administrator to publish public contact details.');
      // Compatibility action uses the same backend as the unified workspace.
      const state = await studioRequest<AdminState>('administration?resources=settings');
      const saved = await studioRequest<ResourceRecord>('administration/settings', 'PUT', { value: { ...state.settings.value, ...newSettings }, version: state.settings.version });
      PracticeStore.hydrateAdministration('settings', saved.value);
      setSettings(saved.value);
      showToast({
        type: 'success',
        title: 'Website settings saved',
        message: 'Website settings are saved centrally for both administration interfaces.'
      });
    } catch (err) {
      logError(err, 'updateSettings');
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: 'Website settings were not saved. Check administrator permissions and the shared backend.'
      });
      throw err;
    }
  }, [showToast]);

  const addBooking = useCallback((booking: BookingSession) => {
    try {
      const current = PracticeStore.getBookings();
      const updated = [booking, ...current];
      PracticeStore.saveBookings(updated);
      setBookings(updated);
      showToast({
        type: 'success',
        title: 'Consultation Confirmed',
        message: `Reserved ${booking.serviceName} with ${booking.affiliateName}.`
      });
    } catch (err) {
      logError(err, 'addBooking');
      showToast({
        type: 'error',
        title: 'Booking Failure',
        message: 'Could not schedule consultation.'
      });
    }
  }, [showToast]);

  /**
   * Identity-Based User Resolution:
   * Resolves currentUser strictly using the authenticated session's unique user ID.
   * Never infers or falls back based on role (users[0], users[1], etc.).
   * Fails closed (returns undefined) if:
   * - Session is missing (activeUserId is null or role is 'public')
   * - activeUserId is not found in users list (missing user)
   * - User's role does not match currentRole (inconsistent session / cross-role attempt)
   * - User's account is deactivated or suspended (permission/status check)
   */
  const currentUser = React.useMemo(() => {
    if (currentRole === 'public' || !activeUserId) {
      return undefined;
    }

    const matchedUser = users.find((u) => u.id === activeUserId);
    if (!matchedUser) {
      // Missing user: NEVER silently fallback to another user with the same role
      return undefined;
    }

    if (matchedUser.role !== currentRole) {
      // Inconsistent session: user role mismatch
      return undefined;
    }

    if (matchedUser.activeStatus === 'deactivated' || matchedUser.activeStatus === 'suspended') {
      // Account suspended or deactivated
      return undefined;
    }

    return matchedUser;
  }, [currentRole, activeUserId, users]);

  const isAuthenticated = Boolean(currentUser && currentRole !== 'public');

  const activeServices = React.useMemo(() => {
    return services.filter((s) => s.isActive);
  }, [services]);

  const value: PracticeContextType = {
    currentRole,
    currentUser,
    activeUserId,
    isAuthenticated,
    currentRoute,
    publicTab,
    settings,
    services,
    catalogStatus,
    activeServices,
    users,
    reviews,
    bookings,
    preselectedService,
    reducedMotion,
    toasts,
    navigateTo,
    signIn,
    signInWithGoogle,
    registerClient,
    setRole,
    setSession,
    signOut,
    setPublicTab,
    selectServiceForBooking,
    clearPreselectedService,
    updateSettings,
    addBooking,
    showToast,
    dismissToast,
    refreshState
  };

  return (
    <PracticeContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </PracticeContext.Provider>
  );
};

export const usePractice = (): PracticeContextType => {
  const context = useContext(PracticeContext);
  if (!context) {
    throw new Error('usePractice must be used within a PracticeProvider');
  }
  return context;
};
