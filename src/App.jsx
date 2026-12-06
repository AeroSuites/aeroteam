import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import Layout from './components/Layout'
import ProfileSelector from './pages/ProfileSelector'
import Dashboard from './pages/Dashboard'
import ImportExcel from './pages/ImportExcel'
import Taches from './pages/Taches'
import TeamsAssignment from './pages/TeamsAssignment'
import Export from './pages/Export'
import Preparation from './pages/Preparation'
import BlocNotes from './pages/BlocNotes'
import Consignes from './pages/Consignes'
import Messagerie from './pages/Messagerie'
import ImportConsignes from './pages/ImportConsignes'
import Admin from './pages/Admin'
import Primes from './pages/Primes'
import MaCharge from './pages/MaCharge'
import WorkCalendar from './pages/WorkCalendar'
import { PRIMES_ENABLED } from './utils/helpers'

function AppContent() {
  const { activeProfile, loading, error, isAdmin } = useApp()
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center gap-3">
        <p className="text-slate-500">Loading…</p>
        {error && <p className="text-sm text-red-600 max-w-md text-center">{error}</p>}
      </div>
    )
  }
  if (!activeProfile) return <ProfileSelector />
  if (isAdmin === null) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center gap-3">
        <p className="text-slate-500">Checking permissions…</p>
      </div>
    )
  }
  const isAgent = activeProfile?.type === 'agent'
  return (
    <Layout>
      <Routes>
        {isAgent ? (
          <>
            <Route path="/ma-charge" element={<MaCharge />} />
            <Route path="/calendrier" element={<WorkCalendar />} />
            <Route path="/notes" element={<BlocNotes />} />
            <Route path="/consignes" element={<Consignes />} />
            <Route path="/messagerie" element={<Messagerie />} />
            <Route path="*" element={<Navigate to="/ma-charge" replace />} />
          </>
        ) : (
          <>
            <Route path="/" element={<Dashboard />} />
            <Route path="/import" element={<ImportExcel />} />
            <Route path="/taches" element={<Taches />} />
            <Route path="/equipes" element={<TeamsAssignment />} />
            <Route path="/affectation" element={<Navigate to="/equipes" replace />} />
            <Route path="/preparation" element={<Preparation />} />
            <Route path="/notes" element={<BlocNotes />} />
            <Route path="/consignes" element={<Consignes />} />
            <Route path="/messagerie" element={<Messagerie />} />
            <Route path="/export" element={<Export />} />
            <Route path="/ma-charge" element={<MaCharge />} />
            <Route path="/calendrier" element={<WorkCalendar />} />
            {isAdmin && <Route path="/admin" element={<Admin />} />}
            {isAdmin && PRIMES_ENABLED && <Route path="/primes" element={<Primes />} />}
            {isAdmin && <Route path="/import-consignes" element={<ImportConsignes />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )}
      </Routes>
    </Layout>
  )
}

function App() {
  return (
    <AppProvider>
      <HashRouter>
        <AppContent />
      </HashRouter>
    </AppProvider>
  )
}

export default App
