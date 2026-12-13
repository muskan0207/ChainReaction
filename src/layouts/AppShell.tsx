import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Cpu,
  GitBranch,
  Home,
  LayoutGrid,
  Layers,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { useProjectStore } from '../stores/useProjectStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { cn } from '../utils/cn';

const NAV_ITEMS = [
  { to: '/app', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/app/workspace', label: 'Workspace', icon: GitBranch, end: false },
  { to: '/app/templates', label: 'Templates', icon: Layers, end: true },
  { to: '/app/simulation', label: 'Simulation', icon: Cpu, end: true },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, end: true },
  { to: '/app/team', label: 'Team & Access', icon: Users, end: true },
  { to: '/app/settings', label: 'Settings', icon: Settings, end: true },
];

export function AppShell() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarCollapsed = useSettingsStore((s) => s.preferences.sidebarCollapsed);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);
  const theme = useSettingsStore((s) => s.preferences.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const projects = useProjectStore((s) => s.projects);

  const isWorkspaceRoute = location.pathname.startsWith('/app/workspace');
  const firstProjectId = projects[0]?.id;

  const handleToggleTheme = () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    setTheme(isCurrentlyDark ? 'light' : 'dark');
  };

  const resolveNavTarget = (to: string) => {
    if (to === '/app/workspace' && firstProjectId) {
      return `/app/workspace/${firstProjectId}`;
    }
    return to;
  };

  const renderSidebarLinks = (collapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex flex-1 flex-col gap-1 px-2.5 py-3" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const target = resolveNavTarget(item.to);
        return (
          <NavLink
            key={item.to}
            to={target}
            end={item.end}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) => {
              const active =
                isActive ||
                (item.to === '/app/workspace' && location.pathname.startsWith('/app/workspace'));
              return cn(
                'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0',
                collapsed && 'justify-center px-2',
                active
                  ? 'bg-[#6366F1]/12 text-[#4F46E5] dark:bg-[#6366F1]/18 dark:text-[#A5B4FC]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
              );
            }}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0D12] dark:text-[#F1F5F9]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col shrink-0 border-r border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] transition-[width] duration-200 ease-out',
          sidebarCollapsed ? 'w-[60px]' : 'w-[228px]'
        )}
      >
        <div
          className={cn(
            'flex h-13 items-center border-b border-slate-200 dark:border-[#1E2433] px-3.5',
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          )}
        >
          <Link to="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] rounded">
            <BrandLogo compact={sidebarCollapsed} />
          </Link>
        </div>

        {renderSidebarLinks(sidebarCollapsed)}

        <div className="border-t border-slate-200 dark:border-[#1E2433] p-2.5 flex flex-col gap-1">
          <Link
            to="/"
            title={sidebarCollapsed ? 'Overview' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0',
              sidebarCollapsed && 'justify-center px-2'
            )}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Overview</span>}
          </Link>

          <button
            type="button"
            onClick={handleToggleTheme}
            title={sidebarCollapsed ? 'Switch theme' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0',
              sidebarCollapsed && 'justify-center px-2'
            )}
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4 shrink-0" />
            ) : (
              <Sun className="h-4 w-4 shrink-0" />
            )}
            {!sidebarCollapsed && <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>}
          </button>

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#64748B] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0',
              sidebarCollapsed && 'justify-center px-2'
            )}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col border-r border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118]">
            <div className="flex h-13 items-center justify-between border-b border-slate-200 dark:border-[#1E2433] px-4">
              <Link to="/" onClick={() => setMobileOpen(false)}>
                <BrandLogo />
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 dark:text-[#94A3B8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarLinks(false, () => setMobileOpen(false))}
            <div className="border-t border-slate-200 dark:border-[#1E2433] p-3 flex flex-col gap-1">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 dark:text-[#94A3B8]"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
              </button>
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 dark:text-[#94A3B8]"
              >
                <Home className="h-4 w-4" />
                <span>Overview</span>
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile header bar */}
        <header className="flex h-13 items-center justify-between border-b border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] px-4 md:hidden shrink-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogo />
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label="Toggle theme"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </header>

        <main
          className={cn(
            'min-h-0 flex-1',
            isWorkspaceRoute ? 'overflow-hidden' : 'overflow-y-auto'
          )}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
