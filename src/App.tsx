import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppLayout } from '@/components/layout/AppLayout';
import { queryClient } from '@/lib/queryClient';
import { Toaster } from 'sonner';
import { useAppStore } from '@/store/useAppStore';

// Lazy-loaded pages
import { lazy, Suspense } from 'react';

const Overview    = lazy(() => import('@/pages/Overview'));
const Threats     = lazy(() => import('@/pages/Threats'));
const ZtaPolicies = lazy(() => import('@/pages/ZtaPolicies'));
const Attestation = lazy(() => import('@/pages/Attestation'));
const Sessions    = lazy(() => import('@/pages/Sessions'));
const Workloads   = lazy(() => import('@/pages/Workloads'));
const PqcStatus   = lazy(() => import('@/pages/PqcStatus'));
const Compliance  = lazy(() => import('@/pages/Compliance'));
const Predictions = lazy(() => import('@/pages/Predictions'));
const AuditLog    = lazy(() => import('@/pages/AuditLog'));
const Login       = lazy(() => import('@/pages/Login'));
const Account     = lazy(() => import('@/pages/Account'));

function PageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-muted" />
      <div className="h-4 w-80 rounded-lg bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-muted" />
    </div>
  );
}

// Simple route guard component
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem('cs-token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const theme = useAppStore((s) => s.theme);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={
              <Suspense fallback={<div className="min-h-screen bg-canvas" />}><Login /></Suspense>
            } />
            
            <Route path="/" element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }>
              <Route index element={<Navigate to="/overview" replace />} />
              <Route path="overview" element={
                <Suspense fallback={<PageSkeleton />}><Overview /></Suspense>
              } />
              <Route path="threats" element={
                <Suspense fallback={<PageSkeleton />}><Threats /></Suspense>
              } />
              <Route path="zta-policies" element={
                <Suspense fallback={<PageSkeleton />}><ZtaPolicies /></Suspense>
              } />
              <Route path="attestation" element={
                <Suspense fallback={<PageSkeleton />}><Attestation /></Suspense>
              } />
              <Route path="sessions" element={
                <Suspense fallback={<PageSkeleton />}><Sessions /></Suspense>
              } />
              <Route path="workloads" element={
                <Suspense fallback={<PageSkeleton />}><Workloads /></Suspense>
              } />
              <Route path="pqc-status" element={
                <Suspense fallback={<PageSkeleton />}><PqcStatus /></Suspense>
              } />
              <Route path="compliance" element={
                <Suspense fallback={<PageSkeleton />}><Compliance /></Suspense>
              } />
              <Route path="predictions" element={
                <Suspense fallback={<PageSkeleton />}><Predictions /></Suspense>
              } />
              <Route path="audit-log" element={
                <Suspense fallback={<PageSkeleton />}><AuditLog /></Suspense>
              } />
              <Route path="account" element={
                <Suspense fallback={<PageSkeleton />}><Account /></Suspense>
              } />
            </Route>
            {/* 404 catch-all */}
            <Route path="*" element={<Navigate to="/overview" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="bottom-right" theme={theme} richColors closeButton />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
