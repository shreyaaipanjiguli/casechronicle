import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ExpertModeProvider } from "./hooks/useExpertMode";
import { AppLayout } from "./layouts/AppLayout";
import { CaseWorkspacePage } from "./pages/CaseWorkspacePage";
import { CasesPage } from "./pages/CasesPage";
import { DashboardPage } from "./pages/DashboardPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { LandingPage } from "./pages/LandingPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export function App() {
  return (
    <ExpertModeProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<LandingPage />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="cases" element={<CasesPage />} />
            <Route path="cases/:caseId" element={<CaseWorkspacePage />} />
            <Route path="how-it-works" element={<HowItWorksPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ExpertModeProvider>
  );
}

export default App;
