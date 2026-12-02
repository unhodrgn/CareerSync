import { RouterProvider } from 'react-router';
import { AuthProvider } from '@/auth/AuthContext';
import { LocaleProvider } from '@/i18n';
import { router } from '@/routes/router';

export default function App() {
  return (
    <LocaleProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </LocaleProvider>
  );
}
