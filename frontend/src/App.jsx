import React, { useState, useEffect, useCallback } from 'react';
import SuperAdminDashboard from './pages/superadmin/SuperAdminDashboard';
import GymDashboard from './pages/gym/GymDashboard';
import LoginPage from './pages/auth/LoginPage';
import AdminLoginPage from './pages/auth/AdminLoginPage';
import MobileAttendancePage from './pages/attendance/MobileAttendancePage';
import {
  fetchBootstrap,
  apiVerifyAdminToken,
  ADMIN_SESSION_KEY,
  OWNER_SESSION_KEY
} from './services/api';

const isAdminPath = () => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  return path === '/admin' || path.startsWith('/admin/');
};

const isAttendancePath = () => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  return path === '/attendance' || path.startsWith('/attendance/');
};

const readStoredSession = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const PLATFORM_SETTINGS_KEY = 'gymcentric_platform_settings';

const readStoredPlatformSettings = () => {
  const stored = readStoredSession(PLATFORM_SETTINGS_KEY);
  return {
    supportWhatsApp: stored?.supportWhatsApp || import.meta.env.VITE_PLATFORM_WHATSAPP_NUMBER || ''
  };
};

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(isAdminPath);
  const [isAttendanceRoute, setIsAttendanceRoute] = useState(isAttendancePath);
  const [searchQuery, setSearchQuery] = useState('');
  const [dbConnected, setDbConnected] = useState(false);

  const [adminSession, setAdminSession] = useState(() => readStoredSession(ADMIN_SESSION_KEY));
  const [authenticatedOwner, setAuthenticatedOwner] = useState(() => readStoredSession(OWNER_SESSION_KEY));
  const [platformSettings, setPlatformSettings] = useState(readStoredPlatformSettings);

  const [gyms, setGyms] = useState([]);
  const [activeGymId, setActiveGymId] = useState('');
  const [plansByGym, setPlansByGym] = useState({});
  const [membersByGym, setMembersByGym] = useState({});
  const [trashedMembersByGym, setTrashedMembersByGym] = useState({});
  const [memberStatsByGym, setMemberStatsByGym] = useState({});
  const [memberPaymentsByGym, setMemberPaymentsByGym] = useState({});
  const [gymLedgerByGym, setGymLedgerByGym] = useState({});
  const [saasPayments, setSaasPayments] = useState([]);
  const [platformTrend, setPlatformTrend] = useState([]);

  const resetDashboardState = useCallback(() => {
    setGyms([]);
    setActiveGymId('');
    setPlansByGym({});
    setMembersByGym({});
    setTrashedMembersByGym({});
    setMemberStatsByGym({});
    setMemberPaymentsByGym({});
    setGymLedgerByGym({});
    setSaasPayments([]);
    setPlatformTrend([]);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPath());
      setIsAttendanceRoute(isAttendancePath());
      setSearchQuery('');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncFromDatabase = useCallback(async (tokenOverride) => {
    try {
      const res = await fetchBootstrap(tokenOverride);
      if (!res?.data) return;
      const {
        gyms: dbGyms,
        plansByGym: dbPlans,
        membersByGym: dbMembers,
        trashedMembersByGym: dbTrashedMembers,
        memberStatsByGym: dbMemberStats,
        memberPaymentsByGym: dbPayments,
        gymLedgerByGym: dbLedger,
        saasPayments: dbSaas,
        platformTrend: dbPlatformTrend,
        platformSettings: dbPlatformSettings
      } = res.data;

      setDbConnected(true);
      if (dbPlatformSettings) {
        const nextSettings = {
          supportWhatsApp: dbPlatformSettings.supportWhatsApp || import.meta.env.VITE_PLATFORM_WHATSAPP_NUMBER || ''
        };
        setPlatformSettings(nextSettings);
        try {
          localStorage.setItem(PLATFORM_SETTINGS_KEY, JSON.stringify(nextSettings));
        } catch {
          // ignore storage errors
        }
      }
      if (res.authenticated !== false) {
        const nextGyms = Array.isArray(dbGyms) ? dbGyms : [];
        setGyms(nextGyms);
        setActiveGymId((prevId) => (nextGyms.some((g) => g.id === prevId) ? prevId : nextGyms[0]?.id || ''));
        setPlansByGym(dbPlans || {});
        setMembersByGym(dbMembers || {});
        setTrashedMembersByGym(dbTrashedMembers || {});
        setMemberStatsByGym(dbMemberStats || {});
        setMemberPaymentsByGym(dbPayments || {});
        setGymLedgerByGym(dbLedger || dbPayments || {});
        setSaasPayments(dbSaas || []);
        setPlatformTrend(Array.isArray(dbPlatformTrend) ? dbPlatformTrend : []);
      } else if (tokenOverride && !isAdminPath()) {
        try {
          localStorage.removeItem(OWNER_SESSION_KEY);
        } catch {
          // ignore
        }
        setAuthenticatedOwner(null);
        resetDashboardState();
      }
    } catch {
      setDbConnected(false);
    }
  }, []);

  // Sync database state on route/session change and verify persisted /admin JWT
  useEffect(() => {
    if (isAttendanceRoute) return;
    let active = true;

    const init = async () => {
      if (isAdminRoute) {
        if (adminSession?.token) {
          try {
            const valid = await apiVerifyAdminToken(adminSession.token);
            if (!active) return;
            if (!valid) {
              try {
                localStorage.removeItem(ADMIN_SESSION_KEY);
              } catch {
                // ignore
              }
              setAdminSession(null);
              return;
            }
            await syncFromDatabase(adminSession.token);
          } catch {
            if (!active) return;
            setDbConnected(false);
          }
        }
      } else if (authenticatedOwner?.token) {
        await syncFromDatabase(authenticatedOwner.token);
      } else {
        await syncFromDatabase('');
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [isAttendanceRoute, isAdminRoute, adminSession?.token, authenticatedOwner?.token, syncFromDatabase]);

  // Auto-retry backend connection when offline / waking up (e.g. cold start)
  useEffect(() => {
    if (isAttendanceRoute || dbConnected) return;
    const token = isAdminRoute ? adminSession?.token : authenticatedOwner?.token || '';
    if (isAdminRoute && !token) return;

    const timer = setInterval(() => {
      syncFromDatabase(token);
    }, 10000);

    return () => clearInterval(timer);
  }, [isAttendanceRoute, dbConnected, isAdminRoute, adminSession?.token, authenticatedOwner?.token, syncFromDatabase]);

  const normalizeDigits = (val = '') => String(val || '').replace(/\D/g, '').slice(-10);

  const loggedInGym = authenticatedOwner
    ? gyms.find((g) => g.id === authenticatedOwner.gymId) ||
      gyms.find((g) => normalizeDigits(g.phone) && normalizeDigits(g.phone) === normalizeDigits(authenticatedOwner.phone)) ||
      authenticatedOwner.gym ||
      null
    : null;

  const activeGym = isAdminRoute
    ? gyms.find((g) => g.id === activeGymId) || gyms[0]
    : loggedInGym || gyms[0];

  const setScopedMembers = (updater) => {
    if (!activeGym?.id) return;
    setMembersByGym((prev) => {
      const current = prev[activeGym.id] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeGym.id]: next };
    });
  };

  const setScopedTrashedMembers = (updater) => {
    if (!activeGym?.id) return;
    setTrashedMembersByGym((prev) => {
      const current = prev[activeGym.id] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeGym.id]: next };
    });
  };

  const setScopedPlans = (updater) => {
    if (!activeGym?.id) return;
    setPlansByGym((prev) => {
      const current = prev[activeGym.id] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeGym.id]: next };
    });
  };

  const setScopedPayments = (updater) => {
    if (!activeGym?.id) return;
    setMemberPaymentsByGym((prev) => {
      const current = prev[activeGym.id] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeGym.id]: next };
    });
  };

  const setScopedLedger = (updater) => {
    if (!activeGym?.id) return;
    setGymLedgerByGym((prev) => {
      const current = prev[activeGym.id] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeGym.id]: next };
    });
  };

  const handleAddGym = (newGym, initialPayment, initialPlans) => {
    setGyms((prev) => (prev.some((g) => g.id === newGym.id) ? prev : [newGym, ...prev]));
    setMembersByGym((prev) => ({ ...prev, [newGym.id]: prev[newGym.id] || [] }));
    setMemberStatsByGym((prev) => ({
      ...prev,
      [newGym.id]: prev[newGym.id] || { active: 0, expiring: 0, blocked: 0, total: 0 }
    }));
    setPlansByGym((prev) => ({
      ...prev,
      [newGym.id]:
        prev[newGym.id] && prev[newGym.id].length > 0
          ? prev[newGym.id]
          : Array.isArray(initialPlans)
          ? initialPlans
          : []
    }));
    setMemberPaymentsByGym((prev) => ({ ...prev, [newGym.id]: prev[newGym.id] || [] }));
    setGymLedgerByGym((prev) => ({ ...prev, [newGym.id]: prev[newGym.id] || [] }));
    if (initialPayment) {
      setSaasPayments((prev) => [initialPayment, ...prev]);
    }
  };

  const handleDeleteGym = (gymId) => {
    setGyms((prev) => {
      const remaining = prev.filter((g) => g.id !== gymId);
      setActiveGymId((currId) => (currId === gymId ? remaining[0]?.id || '' : currId));
      return remaining;
    });
    setMembersByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setTrashedMembersByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setMemberStatsByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setPlansByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setMemberPaymentsByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setGymLedgerByGym((prev) => {
      const next = { ...prev };
      delete next[gymId];
      return next;
    });
    setSaasPayments((prev) => prev.filter((p) => p.gymId !== gymId));

    if (authenticatedOwner?.gymId === gymId) {
      try {
        localStorage.removeItem(OWNER_SESSION_KEY);
      } catch {
        // ignore
      }
      setAuthenticatedOwner(null);
    }
  };

  const handleLoginSuccess = async (gymData, token) => {
    const matched = gyms.find(
      (g) => g.id === gymData.id || (normalizeDigits(g.phone) && normalizeDigits(g.phone) === normalizeDigits(gymData.phone))
    );

    const resolvedGym = matched || {
      ...gymData,
      logoInitial:
        gymData.logoInitial ||
        (gymData.gymName || 'GY')
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join(''),
      daysLeft: 30
    };

    if (!matched) {
      handleAddGym(resolvedGym);
    }

    const session = {
      gymId: resolvedGym.id,
      phone: resolvedGym.phone,
      token: token || '',
      gym: resolvedGym
    };
    try {
      localStorage.setItem(OWNER_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore storage quota errors
    }

    setAuthenticatedOwner(session);
    setActiveGymId(resolvedGym.id);
    setSearchQuery('');

    await syncFromDatabase(session.token);
  };

  const handleOwnerLogout = () => {
    try {
      localStorage.removeItem(OWNER_SESSION_KEY);
    } catch {
      // ignore
    }
    setAuthenticatedOwner(null);
    resetDashboardState();
    setSearchQuery('');
  };

  const handleAdminLoginSuccess = async (token) => {
    const session = { token };
    try {
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
    setAdminSession(session);
    setSearchQuery('');
    await syncFromDatabase(token);
  };

  const handleAdminLogout = () => {
    try {
      localStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore
    }
    setAdminSession(null);
    resetDashboardState();
    setSearchQuery('');
  };

  const navigateToGymLogin = () => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
    setSearchQuery('');
  };

  const handleUpdatePlatformSettings = (nextSettings) => {
    setPlatformSettings(nextSettings);
    try {
      localStorage.setItem(PLATFORM_SETTINGS_KEY, JSON.stringify(nextSettings));
    } catch {
      // ignore storage errors
    }
  };

  // ROUTE 0: /attendance -> Public Mobile Camera QR Check-In Page (no login needed)
  if (isAttendanceRoute) {
    return <MobileAttendancePage />;
  }

  // ROUTE 1: /admin -> Password-Protected Super Admin Portal
  if (isAdminRoute) {
    if (!adminSession?.token) {
      return (
        <AdminLoginPage
          onAdminLoginSuccess={handleAdminLoginSuccess}
          onGoOwnerPortal={navigateToGymLogin}
        />
      );
    }

    return (
      <SuperAdminDashboard
        activeRole="superadmin"
        setActiveRole={() => {}}
        gyms={gyms}
        setGyms={setGyms}
        activeGym={activeGym}
        onSelectGym={setActiveGymId}
        membersByGym={membersByGym}
        memberStatsByGym={memberStatsByGym}
        saasPayments={saasPayments}
        setSaasPayments={setSaasPayments}
        platformTrend={platformTrend}
        onAddGym={handleAddGym}
        onDeleteGym={handleDeleteGym}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        dbConnected={dbConnected}
        platformSettings={platformSettings}
        onUpdatePlatformSettings={handleUpdatePlatformSettings}
        onOpenLogin={navigateToGymLogin}
        allowPortalSwitch={false}
        onLogout={handleAdminLogout}
      />
    );
  }

  // ROUTE 2: / -> Gym Owner Email/Mobile OTP Portal (Login or New Gym Registration)
  if (!authenticatedOwner || !loggedInGym) {
    return <LoginPage gyms={[]} onLoginSuccess={handleLoginSuccess} />;
  }

  // Scoped Gym Owner Dashboard (strictly for the OTP-verified Gym Owner)
  return (
    <GymDashboard
      activeRole="gym"
      setActiveRole={() => {}}
      gyms={[loggedInGym]}
      gymProfile={loggedInGym}
      onSelectGym={() => {}}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      members={membersByGym[loggedInGym.id] || []}
      setMembers={setScopedMembers}
      trashedMembers={trashedMembersByGym[loggedInGym.id] || []}
      setTrashedMembers={setScopedTrashedMembers}
      onRefreshData={() => syncFromDatabase(authenticatedOwner?.token)}
      gymPlans={plansByGym[loggedInGym.id] || []}
      setGymPlans={setScopedPlans}
      payments={memberPaymentsByGym[loggedInGym.id] || []}
      setPayments={setScopedPayments}
      ledgerEntries={gymLedgerByGym[loggedInGym.id] || []}
      setLedgerEntries={setScopedLedger}
      dbConnected={dbConnected}
      platformSettings={platformSettings}
      allowPortalSwitch={false}
      onLogout={handleOwnerLogout}
    />
  );
}
