import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiFetch } from '../api';

const DEFAULTS = { businessName: 'Hotelflow', taxRate: 8, mpesaMode: 'manual' };
const SettingsContext = createContext({ settings: DEFAULTS, reload: () => {} });

export function SettingsProvider({ children }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState(DEFAULTS);

  const reload = useCallback(async () => {
    try {
      setSettings(await apiFetch('/api/settings'));
    } catch {
      // keep the current values
    }
  }, []);

  useEffect(() => {
    if (user) reload();
  }, [user, reload]);

  return (
    <SettingsContext.Provider value={{ settings, reload }}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);