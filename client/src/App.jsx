import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';
import LoginPage from './pages/LoginPage.jsx';
import PaperViewerPage from './pages/PaperViewerPage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import AdminLayout from './pages/AdminLayout.jsx';
import AdminOverviewPage from './pages/AdminOverviewPage.jsx';
import AdminOcrPage from './pages/AdminOcrPage.jsx';
import AdminManagePage from './pages/AdminManagePage.jsx';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Student Portal Routes */}
          <Route path="/" element={<StudentDashboard />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/paper/:paperId" element={<PaperViewerPage />} />

          {/* Separate Admin Portal Routes */}
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminOverviewPage />} />
            <Route path="ocr-upload" element={<AdminOcrPage />} />
            <Route path="manage" element={<AdminManagePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
