'use client';

import { Bot } from 'lucide-react';
import { QuickAction, Category } from '../../types';

interface WelcomeScreenProps {
  categories: Category[];
  quickActions: QuickAction[];
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  onQuickAction: (action: QuickAction) => void;
}

export function WelcomeScreen({
  categories,
  quickActions,
  selectedCategory,
  onSelectCategory,
  onQuickAction,
}: WelcomeScreenProps) {
  return (
    <div className="flex flex-col items-center justify-center py-6 px-4">
      {/* Logo */}
      <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/20 p-5 mb-5">
        <Bot className="h-10 w-10 text-indigo-500" />
      </div>

      <h2 className="text-lg font-bold text-neutral-900 dark:text-white mb-1">
        Radha AI Operations
      </h2>
      <p className="text-sm text-neutral-500 text-center max-w-md mb-6">
        Your intelligent hotel operations assistant. Ask about bookings, rooms, guests, revenue, or any hotel operations.
      </p>

      {/* Quick Actions */}
      <div className="max-w-3xl mx-auto w-full space-y-4">
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`inline-flex items-center gap-1.5 shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {cat.icon}
              {cat.label}
            </button>
          ))}
        </div>

        {/* Action Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {quickActions.map(action => (
            <button
              key={action.id}
              onClick={() => onQuickAction(action)}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/20 transition-all text-center"
            >
              <div className="text-indigo-500 dark:text-indigo-400">{action.icon}</div>
              <span className="text-[10px] font-semibold text-neutral-700 dark:text-neutral-300 leading-tight">
                {action.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
