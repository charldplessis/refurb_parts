import { useState } from 'react';
import LogRepairForm from './components/LogRepairForm';
import Dashboard from './components/Dashboard';
import AdminPanel from './components/AdminPanel';

type Tab = 'log' | 'dashboard' | 'admin';

export default function App() {
  const [tab, setTab] = useState<Tab>('log');

  return (
    <>
      <header className="app-header">
        <div className="logo">loop<span>care</span> parts</div>
        <nav className="tab-nav">
          <button
            className={`tab-btn${tab === 'log' ? ' active' : ''}`}
            onClick={() => setTab('log')}
          >
            Log Repair
          </button>
          <button
            className={`tab-btn${tab === 'dashboard' ? ' active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            Dashboard
          </button>
          <button
            className={`tab-btn${tab === 'admin' ? ' active' : ''}`}
            onClick={() => setTab('admin')}
          >
            Admin
          </button>
        </nav>
      </header>

      <main className="page">
        {tab === 'log' && <LogRepairForm />}
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'admin' && <AdminPanel />}
      </main>
    </>
  );
}
