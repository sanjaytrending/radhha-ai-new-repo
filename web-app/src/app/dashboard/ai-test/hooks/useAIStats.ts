'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { AIStats } from '../types';

interface UseAIStatsReturn {
  stats: AIStats | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useAIStats(hotelId: string | undefined): UseAIStatsReturn {
  const [stats, setStats] = useState<AIStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!hotelId) return;
    const thisFetch = ++fetchRef.current;

    try {
      const res = await fetch('/api/dashboard/ai-health');
      const data = await res.json();
      console.log('[AI Status Frontend]', res.status, data);
      if (thisFetch === fetchRef.current) {
        if (data.success) {
          setStats(data.data);
          setError(null);
        } else {
          setError(data.error || 'Failed to fetch AI stats');
        }
      }
    } catch (err: any) {
      console.error('[AI Status Frontend Error]', err);
      if (thisFetch === fetchRef.current) {
        setError(err.message || 'Failed to fetch AI stats');
      }
    } finally {
      if (thisFetch === fetchRef.current) {
        setLoading(false);
      }
    }
  }, [hotelId]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30000);
    return () => clearInterval(interval);
  }, [refresh]);

  return { stats, loading, error, refresh };
}
