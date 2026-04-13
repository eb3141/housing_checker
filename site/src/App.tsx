import { lazy, Suspense, useMemo } from 'react';
import { NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { useCompare } from './hooks/useCompare';
import { useListings } from './hooks/useListings';
import type { AppOutletContext } from './types/appShell';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const ListingDetail = lazy(() => import('./pages/ListingDetail'));
const CompareView = lazy(() => import('./pages/CompareView'));
const DataView = lazy(() => import('./pages/DataView'));

function PageFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-gray-600">Loading page…</div>
  );
}

function ShellLayout() {
  const listingsState = useListings();
  const compare = useCompare(listingsState.listings);

  const outletContext = useMemo<AppOutletContext>(
    () => ({
      ...listingsState,
      compare,
    }),
    [listingsState, compare],
  );

  const navClass = ({ isActive }: { isActive: boolean }) =>
    [
      'rounded-md px-3 py-2 text-sm font-medium transition',
      isActive ? 'bg-gray-800 text-white' : 'text-gray-200 hover:bg-gray-800/60 hover:text-white',
    ].join(' ');

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-800 bg-gray-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <NavLink to="/" className="text-lg font-bold tracking-tight text-white">
            Housing Checker
          </NavLink>
          <nav className="flex flex-wrap items-center gap-1">
            <NavLink to="/" end className={navClass}>
              Dashboard
            </NavLink>
            <NavLink to="/compare" className={navClass}>
              Compare
            </NavLink>
            <NavLink to="/data" className={navClass}>
              Data
            </NavLink>
          </nav>
        </div>
      </header>

      <main>
        <Suspense fallback={<PageFallback />}>
          <Outlet context={outletContext} />
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<ShellLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="/listing/:id" element={<ListingDetail />} />
        <Route path="/compare" element={<CompareView />} />
        <Route path="/data" element={<DataView />} />
      </Route>
    </Routes>
  );
}
