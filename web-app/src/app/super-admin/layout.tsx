'use client';

import React, { useState, useEffect } from 'react';
import { useSession, signOut, SessionProvider } from 'next-auth/react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { 
  ShieldCheck, 
  LayoutDashboard, 
  Building2, 
  Receipt, 
  History, 
  LogOut, 
  Sun, 
  Moon, 
  Menu, 
  X, 
  Loader2, 
  User as UserIcon,
  BellRing,
  Activity,
  FileText,
  Bell,
  Ticket,
  CreditCard,
  Bot,
  MessageSquare,
  HardDrive,
  LifeBuoy,
  Megaphone,
  Flag,
  Workflow
} from 'lucide-react';
import { ThemeProvider, useTheme } from '@/components/ThemeProvider'; // Fallback / use existing
import EnterpriseSearch from '@/components/super-admin/EnterpriseSearch';

function SuperAdminLayoutContent({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login?portal=super-admin');
    }
  }, [status, router]);

  // Safety fallback: if session fetch hangs for over 3 seconds, redirect to /login
  useEffect(() => {
    if (status === 'loading') {
      const timer = setTimeout(() => {
        router.replace('/login?portal=super-admin');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [status, router]);

  // Verify Super Admin role
  useEffect(() => {
    if (session && (session.user as any)?.role !== 'Super Admin') {
      router.push('/dashboard');
    }
  }, [session, router]);

  if (status === 'loading' || (session && (session.user as any)?.role !== 'Super Admin')) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-900 text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
          <p className="text-sm font-medium tracking-wide">Securing Portal Access...</p>
        </div>
      </div>
    );
  }

  const userName = session?.user?.name || session?.user?.email || 'Super Admin';
  const userEmail = session?.user?.email || 'admin@jjnexus.com';

  const menuItems = [
    { name: 'Overview', href: '/super-admin', icon: LayoutDashboard },
    { name: 'Hotels Management', href: '/super-admin/hotels', icon: Building2 },
    { name: 'Billing & Subscriptions', href: '/super-admin/billing', icon: Receipt },
    { name: 'Usage Billing', href: '/super-admin/usage-billing', icon: CreditCard },
    { name: 'Coupons', href: '/super-admin/coupons', icon: Ticket },
    { name: 'Alerts', href: '/super-admin/alerts', icon: Bell },
    { name: 'Background Jobs', href: '/super-admin/jobs', icon: Activity },
    { name: 'Logs', href: '/super-admin/logs', icon: FileText },
    { name: 'Audit Logs', href: '/super-admin/audit', icon: History },
    { name: 'AI Usage', href: '/super-admin/ai-usage', icon: Bot },
    { name: 'WhatsApp Usage', href: '/super-admin/whatsapp-usage', icon: MessageSquare },
    { name: 'Storage Usage', href: '/super-admin/storage', icon: HardDrive },
    { name: 'API Usage', href: '/super-admin/api-usage', icon: Activity },
    { name: 'Support Tickets', href: '/super-admin/support', icon: LifeBuoy },
    { name: 'Broadcasts', href: '/super-admin/broadcasts', icon: Megaphone },
    { name: 'Automation Platform', href: '/super-admin/automation', icon: Workflow },
    { name: 'Feature Flags', href: '/super-admin/feature-flags', icon: Flag },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 transition-colors duration-200">
      {/* Sidebar (Desktop) */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
        {/* Brand */}
        <div className="flex h-16 items-center gap-3 border-b border-neutral-200 dark:border-neutral-800 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight">JJ Nexus</span>
            <span className="text-[10px] uppercase font-mono tracking-widest text-neutral-500">Super Admin</span>
          </div>
        </div>

        {/* Sidebar Links */}
        <nav className="flex-1 space-y-1 px-4 py-6">
          {menuItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-all duration-150 ${
                  isActive 
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-xs' 
                    : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* Admin profile footer */}
        <div className="border-t border-neutral-200 dark:border-neutral-800 p-4">
          <div className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-800/40 p-3 rounded-xl">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-700">
              <UserIcon className="h-4 w-4 text-neutral-500 dark:text-neutral-300" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-xs font-semibold">{userName}</p>
              <p className="truncate text-[10px] text-neutral-400">{userEmail}</p>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: '/login?portal=super-admin' })}
              title="Sign out"
              className="text-neutral-400 hover:text-red-500 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-neutral-950/65 backdrop-blur-xs">
          <div className="w-64 bg-white dark:bg-neutral-950 flex flex-col h-full border-r border-neutral-200 dark:border-neutral-800 animate-slide-in">
            <div className="flex h-16 items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-6">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-neutral-950 dark:text-white" />
                <span className="text-sm font-bold tracking-tight">JJ Nexus Admin</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-4 py-6">
              {menuItems.map((item) => {
                const isActive = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-all duration-150 ${
                      isActive 
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' 
                        : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.name}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-neutral-200 dark:border-neutral-800 p-4">
              <div className="flex items-center gap-3 p-2">
                <UserIcon className="h-4 w-4 text-neutral-400" />
                <p className="truncate text-xs font-semibold">{userName}</p>
                <button
                  onClick={() => signOut({ callbackUrl: '/login?portal=super-admin' })}
                  className="ml-auto text-neutral-400 hover:text-red-500"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Navbar */}
        <header className="flex h-16 items-center justify-between border-b border-neutral-200 dark:border-neutral-800 px-6 bg-white dark:bg-neutral-900/60 dark:backdrop-blur-md">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <h1 className="text-base font-semibold tracking-tight">Platform Control Center</h1>
          </div>

          <div className="flex items-center gap-3">
            <EnterpriseSearch />
            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              title="Toggle theme"
              className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {/* Scrollable Main Content */}
        <main className="flex-1 overflow-y-auto p-8 bg-neutral-50/50 dark:bg-neutral-950">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider basePath="/api/auth/super-admin">
      <ThemeProvider>
        <SuperAdminLayoutContent>{children}</SuperAdminLayoutContent>
      </ThemeProvider>
    </SessionProvider>
  );
}
