import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import RegisterPage from "./pages/RegisterPage";
import DoctorRegisterPage from "./pages/DoctorRegisterPage";
import AdminSetupPage from "./pages/AdminSetupPage";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import MedicalRecordsPage from "./pages/MedicalRecordsPage";
import DevicesPage from "./pages/DevicesPage";
import DoctorDashboardPage from "./pages/DoctorDashboardPage";
import AdminDoctorRegistrationsPage from "./pages/AdminDoctorRegistrationsPage";
import Layout from "./components/Layout";
import { useAuthStore } from "./store/auth";

function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  if (!token) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/register/doctor" element={<DoctorRegisterPage />} />
        <Route path="/admin/setup" element={<AdminSetupPage />} />
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedLayout>
              <DashboardPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/records"
          element={
            <ProtectedLayout>
              <MedicalRecordsPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/devices"
          element={
            <ProtectedLayout>
              <DevicesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/doctor-dashboard"
          element={
            <ProtectedLayout>
              <DoctorDashboardPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/admin/doctor-registrations"
          element={
            <ProtectedLayout>
              <AdminDoctorRegistrationsPage />
            </ProtectedLayout>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
