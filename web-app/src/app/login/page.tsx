import { Suspense } from 'react';
import LoginContent from './login-content';

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-brand-navy-900 flex items-center justify-center">
        <div className="text-gray-500 text-sm font-mono animate-pulse">Loading login credentials module...</div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
