import { RouterProvider } from 'react-router';
import { AuthProvider } from '@/auth/AuthContext';
import ErrorBoundary from '@/components/common/ErrorBoundary';
import { LocaleProvider } from '@/i18n';
import { router } from '@/routes/router';

export default function App() {
  return (
    <ErrorBoundary>
      <LocaleProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </LocaleProvider>
    </ErrorBoundary>
  );
}
