import { createContext, useContext, useMemo } from 'react';
import { useStore } from './store.jsx';
import { fmtCompact, fmtMoney } from './format.js';
import { OTHER_COLOR, themedColor } from './defaults.js';

const AppContext = createContext(null);

export function AppProvider({ isDark, navigate, route, openAddTx, openCsvImport, children }) {
  const { data } = useStore();
  const currency = data.settings.currency;
  const value = useMemo(() => {
    const catMap = new Map(data.categories.map((c) => [c.id, c]));
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    return {
      isDark,
      navigate,
      route,
      openAddTx,
      openCsvImport,
      currency,
      fmt: (v, o) => fmtMoney(v, currency, o),
      fmt0: (v) => fmtMoney(v, currency, { decimals: 0 }),
      fmtC: (v) => fmtCompact(v, currency),
      catMap,
      catName: (id) => catMap.get(id)?.name || 'Uncategorized',
      accMap,
      /** "TD · Everyday Chequing", or just the name when no institution is set. */
      accName: (id, { short = false } = {}) => {
        const a = accMap.get(id);
        if (!a) return id ? 'Unknown account' : '—';
        return short || !a.institution ? a.name : `${a.institution} · ${a.name}`;
      },
      catColor: (id) => (id === '__other' ? (isDark ? OTHER_COLOR.dark : OTHER_COLOR.light) : themedColor(catMap.get(id)?.color, isDark)),
      chart: isDark
        ? { grid: '#2c2c2a', axis: '#383835', muted: '#9a998f', ink: '#f0efec', ink2: '#c3c2b7', surface: '#1b1a18', income: '#3987e5', expense: '#d95926', net: '#199e70', s4: '#c98500' }
        : { grid: '#e1e0d9', axis: '#c3c2b7', muted: '#898781', ink: '#0b0b0b', ink2: '#52514e', surface: '#ffffff', income: '#2a78d6', expense: '#eb6834', net: '#1baf7a', s4: '#eda100' },
    };
  }, [isDark, navigate, route, openAddTx, openCsvImport, currency, data.categories, data.accounts]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  return useContext(AppContext);
}
