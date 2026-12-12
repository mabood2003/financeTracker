import { useCallback, useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store.jsx';
import { AppProvider } from './lib/app.jsx';
import { AutoSaveProvider } from './lib/autosave.jsx';
import { AutoSaveBanner, AutoSaveConflict } from './components/AutoSave.jsx';
import { SyncProvider } from './lib/sync.jsx';
import { SyncDialogs } from './components/Sync.jsx';
import { ToastProvider, useToast } from './components/ui.jsx';
import Sidebar from './components/Sidebar.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import TransactionModal from './components/TransactionModal.jsx';
import CsvImportModal from './components/CsvImportModal.jsx';
import Dashboard from './views/Dashboard.jsx';
import Accounts from './views/Accounts.jsx';
import Transactions from './views/Transactions.jsx';
import Budgets from './views/Budgets.jsx';
import Recurring from './views/Recurring.jsx';
import Goals from './views/Goals.jsx';

export const TABS = ['dashboard', 'accounts', 'transactions', 'budgets', 'recurring', 'goals'];

function parseHash() {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [tab, query = ''] = h.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  return { tab: TABS.includes(tab) ? tab : 'dashboard', params };
}

function useTheme(pref) {
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  const isDark = pref === 'dark' || (pref === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);
  return isDark;
}

function Shell() {
  const { data } = useStore();
  const isDark = useTheme(data.settings.theme);
  const [route, setRoute] = useState(parseHash);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [txModal, setTxModal] = useState(null); // null | { initial }
  const [csvOpen, setCsvOpen] = useState(false);

  useEffect(() => {
    const fn = () => setRoute(parseHash());
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, []);

  const navigate = useCallback((tab, params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
    window.location.hash = `/${tab}${q ? `?${q}` : ''}`;
    window.scrollTo({ top: 0 });
  }, []);
  const openAddTx = useCallback((initial = {}) => setTxModal({ initial }), []);
  const openCsvImport = useCallback(() => setCsvOpen(true), []);

  // Global shortcut: "n" opens quick add (when not typing in a field).
  useEffect(() => {
    const fn = (e) => {
      if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('[role=dialog]')) return;
      e.preventDefault();
      openAddTx();
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [openAddTx]);

  const View = { dashboard: Dashboard, accounts: Accounts, transactions: Transactions, budgets: Budgets, recurring: Recurring, goals: Goals }[route.tab];

  return (
    <AppProvider isDark={isDark} navigate={navigate} route={route} openAddTx={openAddTx} openCsvImport={openCsvImport}>
      <div className="flex min-h-full">
        <Sidebar active={route.tab} onNavigate={navigate} onOpenSettings={() => setSettingsOpen(true)} />
        <main className="min-w-0 flex-1 px-4 pt-20 pb-10 sm:px-6 lg:px-8 lg:pt-8">
          <div className="mx-auto max-w-[1400px]">
            <AutoSaveBanner />
            <div key={route.tab + (route.params.id || '') + (route.params.view || '')} className="anim-rise">
              <View params={route.params} />
            </div>
          </div>
        </main>
      </div>
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <TransactionModal open={!!txModal} initial={txModal?.initial} onClose={() => setTxModal(null)} />
      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} />
      <AutoSaveConflict />
      <SyncDialogs />
    </AppProvider>
  );
}

function WithStore() {
  const toast = useToast();
  const onSaveError = useCallback(
    () => toast('Could not save — browser storage is full or blocked. Export a backup now.', { tone: 'error', duration: 10000 }),
    [toast]
  );
  return (
    <StoreProvider onSaveError={onSaveError}>
      <AutoSaveProvider>
        <SyncProvider>
          <Shell />
        </SyncProvider>
      </AutoSaveProvider>
    </StoreProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <WithStore />
    </ToastProvider>
  );
}
