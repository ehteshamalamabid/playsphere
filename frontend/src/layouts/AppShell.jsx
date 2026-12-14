import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import Button from '../components/Button.jsx';
import SidebarIcon from '../components/SidebarIcon.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { dashboardPathByRole, dashboardTitles, roleNavigation } from './navigation.js';
import { getPendingPaymentCount } from '../services/operationsService.js';

function isActiveItem(item, location, dashboardPath) {
  if (item.to === '/profile') return location.pathname === '/profile';
  if (item.to === dashboardPath) {
    return location.pathname === dashboardPath && location.hash === '';
  }
  if (item.to.startsWith(`${dashboardPath}/`)) {
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  }
  if (location.pathname !== dashboardPath) return false;
  return item.section
    ? location.hash === `#${item.section}`
    : location.hash === '';
}

function getHeaderTitle(location, role) {
  if (location.pathname === '/profile') return 'Profile';
  const route = roleNavigation[role]?.find(
    (item) => item.to === location.pathname && !item.section,
  );
  if (route) return route.label === 'Overview' ? dashboardTitles[role] : route.label;
  const section = roleNavigation[role]?.find(
    (item) => item.section && location.hash === `#${item.section}`,
  );
  return section?.label || dashboardTitles[role] || 'Workspace';
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const menuButtonRef = useRef(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingPaymentCount, setPendingPaymentCount] = useState(0);
  const dashboardPath = dashboardPathByRole[user.role];
  const navigation = roleNavigation[user.role] || [];
  const headerTitle = getHeaderTitle(location, user.role);

  useEffect(() => {
    if (!location.hash) return undefined;
    const sectionId = decodeURIComponent(location.hash.slice(1));
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash, location.pathname]);

  useEffect(() => {
    if (user.role !== 'EMPLOYEE') {
      setPendingPaymentCount(0);
      return undefined;
    }
    let active = true;
    let refreshRequest = null;
    const refresh = () => {
      if (refreshRequest) return refreshRequest;
      refreshRequest = getPendingPaymentCount()
        .then((count) => {
          if (active) setPendingPaymentCount(count);
        })
        .catch((error) => {
          console.error('Unable to refresh pending payment verification count:', error);
        })
        .finally(() => {
          refreshRequest = null;
        });
      return refreshRequest;
    };
    const onFocus = () => { void refresh(); };
    const onPaymentsUpdated = () => { void refresh(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 60_000);
    window.addEventListener('focus', onFocus);
    window.addEventListener('playsphere:payments-updated', onPaymentsUpdated);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('playsphere:payments-updated', onPaymentsUpdated);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user.id, user.role]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  function closeMenu() {
    if (mobileMenuOpen) menuButtonRef.current?.focus();
    setMobileMenuOpen(false);
  }

  function handleLogout() {
    closeMenu();
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      {mobileMenuOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={closeMenu}
        />
      )}
      <aside
        className={`app-sidebar${mobileMenuOpen ? ' app-sidebar--open' : ''}`}
        id="main-sidebar"
        aria-label={`${user.role.toLowerCase()} navigation`}
      >
        <div className="sidebar-top">
          <Link className="brand-link" to={dashboardPath} onClick={closeMenu}>
            <Brand compact />
          </Link>
          <button
            className="sidebar-close"
            type="button"
            aria-label="Close navigation"
            onClick={closeMenu}
          >
            <SidebarIcon name="close" />
          </button>
        </div>
        <div className="sidebar-role">
          <span className="sidebar-role__label">Signed in as</span>
          <span className="sidebar-role__value">{user.role}</span>
        </div>
        <nav className="sidebar-navigation" aria-label="Workspace navigation">
          {navigation.map((item) => {
            const active = isActiveItem(item, location, dashboardPath);
            return (
              <Link
                className={`sidebar-link${active ? ' sidebar-link--active' : ''}`}
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                onClick={closeMenu}
              >
                <SidebarIcon name={item.icon} />
                <span>{item.label}</span>
                {user.role === 'EMPLOYEE' && item.icon === 'payments' && pendingPaymentCount > 0 && (
                  <span className="notification-dot" aria-label={`${pendingPaymentCount} payments need verification`} />
                )}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <span>PlaySphere</span>
          <span>Workspace overview</span>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-header">
          <button
            className="mobile-menu-toggle"
            type="button"
            aria-label="Open navigation"
            aria-controls="main-sidebar"
            aria-expanded={mobileMenuOpen}
            ref={menuButtonRef}
            onClick={() => setMobileMenuOpen(true)}
          >
            <SidebarIcon name="menu" />
          </button>
          <div className="app-header__context">
            <span className="app-header__overline">Workspace</span>
            <span className="app-header__title">{headerTitle}</span>
          </div>
          <div className="app-header__account">
            <ThemeToggle />
            <div className="account-summary">
              <span className="account-name">{user.name}</span>
              <span className="account-role">{user.role}</span>
            </div>
            <Link
              className={`button button--secondary button--small profile-link${location.pathname === '/profile' ? ' profile-link--active' : ''}`}
              to="/profile"
              onClick={closeMenu}
            >
              Profile
            </Link>
            <Button
              className="button--secondary button--small"
              type="button"
              onClick={handleLogout}
            >
              Sign out
            </Button>
          </div>
        </header>
        <main className="content-container" id="main-content" tabIndex="-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
