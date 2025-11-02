import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import App from './App';
import { SkillMarketplace } from './pages/SkillMarketplace';
import { SkillDetail } from './pages/SkillDetail';
import { SkillSubmit } from './pages/SkillSubmit';
import { AdminPanel } from './pages/AdminPanel';

export function AppRouter() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/skills" element={<SkillMarketplace />} />
        <Route path="/skills/:id" element={<SkillDetail />} />
        <Route path="/skills/submit" element={<SkillSubmit />} />
        <Route path="/admin" element={<AdminPanel />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}
