'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { HotelSettings } from '../types';

interface UseHotelSettingsReturn {
  settings: HotelSettings | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useHotelSettings(hotelId: string | undefined): UseHotelSettingsReturn {
  const [settings, setSettings] = useState<HotelSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!hotelId) return;
    const thisFetch = ++fetchRef.current;

    try {
      const res = await fetch(`/api/settings?hotel_id=${hotelId}`);
      const data = await res.json();
      if (thisFetch === fetchRef.current) {
        if (data.success && data.hotel) {
          setSettings(data.hotel);
          setError(null);
        } else {
          setError(data.error || 'Failed to fetch hotel settings');
        }
      }
    } catch (err: any) {
      if (thisFetch === fetchRef.current) {
        setError(err.message || 'Failed to fetch hotel settings');
      }
    } finally {
      if (thisFetch === fetchRef.current) {
        setLoading(false);
      }
    }
  }, [hotelId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { settings, loading, error, refresh };
}
