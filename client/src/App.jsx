import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import { AppLayout, EmptyState, LoadingState } from "./components/common";
import BrowsePage from "./pages/BrowsePage";
import ClaimsPage from "./pages/ClaimsPage";
import DashboardPage from "./pages/DashboardPage";
import ItemDetailPage from "./pages/ItemDetailPage";
import LandingPage from "./pages/LandingPage";
import MatchesPage from "./pages/MatchesPage";
import MyReportsPage from "./pages/MyReportsPage";
import ReportPage from "./pages/ReportPage";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import "./App.css";

function ProtectedRoutes() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) {
    return <LoadingState label="Restoring your session..." />;
  }
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />;
}

function GuestRoutes() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <LoadingState label="Loading FindIt..." />;
  }
  return user ? <Navigate to="/dashboard" replace /> : <Outlet />;
}

function NotFoundPage() {
  return (
    <section className="page-wrap">
      <EmptyState
        title="Page not found"
        description="The page may have moved, or the address may be incorrect."
        action={{ label: "Back to home", to: "/" }}
      />
    </section>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="items" element={<BrowsePage />} />
        <Route path="items/:id" element={<ItemDetailPage />} />
        <Route element={<GuestRoutes />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>
        <Route element={<ProtectedRoutes />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="items/new" element={<ReportPage />} />
          <Route path="reports" element={<MyReportsPage />} />
          <Route path="items/:id/matches" element={<MatchesPage />} />
          <Route path="claims" element={<ClaimsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
