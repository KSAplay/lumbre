import { BrowserRouter, Routes, Route } from "react-router";
import { ProtectedRoute } from "./components/ui/ProtectedRoute";
import { ClockFormatSync } from "./components/ui/ClockFormatSync";
import { ToastProvider } from "./components/ui/ToastProvider";
import { CustomerMenuView } from "./views/customer/CustomerMenuView";
import { AdminDashboardView } from "./views/backoffice/AdminDashboardView";
import { WaiterView } from "./views/waiter/WaiterView";
import { ReceptionDashboardView } from "./views/reception/ReceptionDashboardView";
import { KitchenKDSView } from "./views/kitchen/KitchenKDSView";
import { LoginView } from "./views/login/LoginView";
import { NotFoundView } from "./views/NotFoundView";

/** Aplicación principal */
export default function App() {
  return (
    <ToastProvider>
      <ClockFormatSync />
      <BrowserRouter>
        <Routes>
          {/* Rutas públicas */}
          <Route path="/" element={<LoginView />} />
          <Route path="/login" element={<LoginView />} />
          <Route path="/mesa/:tableId" element={<CustomerMenuView />} />

          {/* Rutas del personal: exigen sesión y el rol de cada panel */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute role="backoffice">
                <AdminDashboardView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/camarero"
            element={
              <ProtectedRoute role="camarero">
                <WaiterView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recepcion"
            element={
              <ProtectedRoute role="recepcion">
                <ReceptionDashboardView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cocina"
            element={
              <ProtectedRoute role="cocina">
                <KitchenKDSView />
              </ProtectedRoute>
            }
          />

          {/* Ruta de error 404 */}
          <Route path="*" element={<NotFoundView />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
