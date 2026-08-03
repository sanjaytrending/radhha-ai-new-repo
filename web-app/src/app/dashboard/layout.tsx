'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { SessionProvider, useSession, signOut } from 'next-auth/react';
import { ThemeProvider, useTheme } from '@/components/ThemeProvider';
import dynamic from 'next/dynamic';

const NotificationCenter = dynamic(
  () => import('@/components/dashboard/notifications/NotificationCenter').then(m => m.NotificationCenter),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import('@/components/dashboard/search/CommandPalette').then(m => m.CommandPalette),
  { ssr: false }
);
import { 
  LayoutDashboard, 
  MessageSquare, 
  Calendar, 
  Users, 
  Settings, 
  Sun, 
  Moon, 
  LogOut, 
  User as UserIcon,
  ShieldCheck,
  BarChart3,
  Loader2,
  Menu,
  X,
  Bot,
  BedDouble,
  Activity,
  BookOpen,
  ArrowRightLeft,
  Workflow,
  Radio,
  Bell,
  CheckCircle2,
  Gauge,
  Puzzle,
  Zap,
  Clock,
  Shirt,
  Search,
  UtensilsCrossed,
  Sparkles,
  Plane,
  Car,
  CheckSquare,
  CalendarRange,
  AlertTriangle,
  Package,
  Building2,
  ChevronDown
} from 'lucide-react';

import { disconnectSocketClient } from '@/lib/socket/client';

function SidebarNavigation({ userRole, onNavigate }: { userRole: string; onNavigate?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();

  const isRoleAuthorized = (allowedRoles: string[]) => {
    return allowedRoles.includes(userRole);
  };

  const navItems = [
    { name: 'Overview', path: '/dashboard', icon: LayoutDashboard, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Receptionist'] },
    { name: 'Live Chats', path: '/dashboard/chats', icon: MessageSquare, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Receptionist', 'Staff'] },
    { name: 'Reservations', path: '/dashboard/bookings', icon: Calendar, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Receptionist'] },
    { name: 'Rooms & Gallery', path: '/dashboard/rooms', icon: BedDouble, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Receptionist'] },
    { name: 'Channel Manager', path: '/dashboard/channel-manager', icon: ArrowRightLeft, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
    { name: 'Guest CRM', path: '/dashboard/guests', icon: Users, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Receptionist'] },
    { name: 'Analytics', path: '/dashboard/analytics', icon: BarChart3, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
    { name: 'AI Console', path: '/dashboard/ai-test', icon: Bot, roles: ['Super Admin', 'Hotel Admin'] },
    { name: 'Knowledge', path: '/dashboard/knowledge', icon: BookOpen, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
    { name: 'Automation', path: '/dashboard/automation', icon: Workflow, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
    { name: 'Settings', path: '/dashboard/settings', icon: Settings, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
  ];

  const opsNavItems = [
    { name: 'Operations Hub', path: '/dashboard/operations', icon: Zap, roles: ['Super Admin', 'Hotel Admin', 'Manager'] },
    { name: 'Housekeeping', path: '/dashboard/housekeeping', icon: Building2, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Laundry', path: '/dashboard/operations/laundry', icon: Shirt, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Lost & Found', path: '/dashboard/operations/lost-found', icon: Search, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Restaurant POS', path: '/dashboard/operations/restaurant', icon: UtensilsCrossed, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Spa & Wellness', path: '/dashboard/operations/spa', icon: Sparkles, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Transfers', path: '/dashboard/operations/transfers', icon: Plane, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Vehicles', path: '/dashboard/operations/vehicles', icon: Car, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Tasks', path: '/dashboard/operations/tasks', icon: CheckSquare, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Scheduling', path: '/dashboard/operations/scheduling', icon: CalendarRange, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Incidents', path: '/dashboard/operations/incidents', icon: AlertTriangle, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
    { name: 'Assets', path: '/dashboard/operations/assets', icon: Package, roles: ['Super Admin', 'Hotel Admin', 'Manager', 'Staff'] },
  ];

  const [opsExpanded, setOpsExpanded] = useState(true);

  return (
    <nav className="flex-1 space-y-1 px-2 py-4 overflow-y-auto">
      {navItems.map((item) => {
        if (!isRoleAuthorized(item.roles)) return null;

        const isActive = item.path === '/dashboard'
          ? pathname === '/dashboard'
          : pathname.startsWith(item.path);
        return (
          <button
            key={item.name}
            onClick={() => {
              router.push(item.path);
              onNavigate?.();
            }}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-white'
                : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900/50 dark:hover:text-white'
            }`}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span>{item.name}</span>
          </button>
        );
      })}

      {/* Operations Section */}
      {opsNavItems.some(item => isRoleAuthorized(item.roles)) && (
        <>
          <div className="pt-3 pb-1">
            <button
              onClick={() => setOpsExpanded(!opsExpanded)}
              className="flex w-full items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Zap className="h-3 w-3" />
                Operations
              </span>
              <ChevronDown className={`h-3 w-3 transition-transform ${opsExpanded ? 'rotate-0' : '-rotate-90'}`} />
            </button>
          </div>
          {opsExpanded && opsNavItems.map((item) => {
            if (!isRoleAuthorized(item.roles)) return null;

            const isActive = pathname.startsWith(item.path);
            return (
              <button
                key={item.name}
                onClick={() => {
                  router.push(item.path);
                  onNavigate?.();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900/50 dark:hover:text-white'
                }`}
              >
                <item.icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.name}</span>
              </button>
            );
          })}
        </>
      )}
    </nav>
  );
}

function LayoutContent({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  // Safety fallback: only redirect if session fetch hangs for >15s (covers cold starts on Vercel).
  // The unauthenticated handler above already covers the normal no-session case.
  useEffect(() => {
    if (status === 'loading') {
      const timer = setTimeout(() => {
        router.replace('/login');
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, [status, router]);

  // Global Navigation Keyboard Shortcuts for receptionist efficiency
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      // Prevent shortcut triggers when typing in inputs/textareas
      const activeEl = document.activeElement;
      if (
        activeEl && 
        (activeEl.tagName === 'INPUT' || 
         activeEl.tagName === 'TEXTAREA' || 
         activeEl.getAttribute('contenteditable') === 'true')
      ) {
        return;
      }

      if (e.ctrlKey && e.shiftKey) {
        const key = e.key.toLowerCase();
        if (key === 'd') {
          e.preventDefault();
          router.push('/dashboard');
        } else if (key === 'c') {
          e.preventDefault();
          router.push('/dashboard/bookings/calendar');
        } else if (key === 'l') {
          e.preventDefault();
          router.push('/dashboard/chats');
        }
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [router]);

  // Show loading spinner while session is being fetched
  if (status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-white dark:bg-neutral-950">
        <Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
      </div>
    );
  }

  const userRole = (session?.user as any)?.role || 'Staff';
  const userName = session?.user?.name || session?.user?.email || 'User';
  const hotelId = (session?.user as any)?.hotel_id;
  const sessionToken = (session as any)?.sessionToken || '';

  const handleLogout = async () => {
    try {
      // Disconnect socket client
      disconnectSocketClient();
      
      // Synchronously call session revocation API before clearing NextAuth cookie
      await fetch('/api/auth/session/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokeCurrent: true })
      });
    } catch (err) {
      console.error('[Session Revocation API Error]:', err);
    }
    // Clear client-side cookie and redirect to login
    await signOut({ callbackUrl: '/login' });
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 transition-colors duration-200">
      {/* Sidebar Navigation (Desktop) */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950">
        {/* Brand */}
        <div className="flex h-16 items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 px-6">
          <ShieldCheck className="h-6 w-6 text-neutral-900 dark:text-white" />
          <span className="text-lg font-bold tracking-tight flex items-baseline gap-1"><span className="text-orange-500 font-black">JJ</span><span className="font-semibold text-slate-800 dark:text-white">Nexus</span></span>
        </div>

        {/* Navigation list */}
        <SidebarNavigation userRole={userRole} />

        {/* User Card */}
        <div className="border-t border-neutral-200 dark:border-neutral-800 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800">
              <UserIcon className="h-4 w-4 text-neutral-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-xs font-semibold">{userName}</p>
              <p className="truncate text-[10px] text-neutral-400 font-mono">{userRole}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="text-neutral-400 hover:text-red-500 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Menu Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-neutral-950/60 backdrop-blur-xs">
          <div className="w-64 bg-white dark:bg-neutral-950 border-r border-neutral-200 dark:border-neutral-800 flex flex-col h-full animate-slide-in">
            <div className="flex h-16 items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-6 w-6 text-neutral-900 dark:text-white" />
                <span className="text-lg font-bold tracking-tight flex items-baseline gap-1"><span className="text-orange-500 font-black">JJ</span><span className="font-semibold text-slate-800 dark:text-white">Nexus</span></span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarNavigation userRole={userRole} onNavigate={() => setMobileMenuOpen(false)} />
            <div className="border-t border-neutral-200 dark:border-neutral-800 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <UserIcon className="h-4 w-4 text-neutral-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate text-xs font-semibold">{userName}</p>
                  <p className="truncate text-[10px] text-neutral-400 font-mono">{userRole}</p>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="text-neutral-400 hover:text-red-500 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Panel */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Navbar */}
        <header className="flex h-16 items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-6 bg-white dark:bg-neutral-950">
          <div className="flex items-center gap-4">
            {/* Mobile Menu Toggle Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900 transition-colors md:hidden"
              aria-label="Toggle mobile menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            {/* Notifications Center */}
            {hotelId && (
              <NotificationCenter hotelId={hotelId} sessionToken={sessionToken} />
            )}
          </div>
        </header>

        {/* Dynamic Route Content */}
        <main className="flex-1 overflow-y-auto p-8 bg-neutral-50/50 dark:bg-neutral-950">
          {children}
        </main>
      </div>

      {/* Global Command Palette */}
      {hotelId && <CommandPalette hotelId={hotelId} />}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        <LayoutContent>{children}</LayoutContent>
      </ThemeProvider>
    </SessionProvider>
  );
}
