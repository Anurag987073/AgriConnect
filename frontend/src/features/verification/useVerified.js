import { useEffect, useState } from 'react';
import api from '../../services/api.js';
import { useAuth } from '../auth/AuthContext.jsx';

// Whether the signed-in farmer/vendor may list products. The status is refreshed from the server when the page opens,
// so an admin's decision shows up without logging in again. The server enforces this independently on every product call.
export function useVerified() {
  const { user, setUser } = useAuth();
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let live = true;
    api.get('/auth/me').then((r) => live && setUser(r.data.data.user)).catch(() => {}).finally(() => live && setChecking(false));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const status = user?.kycStatus || 'not_submitted';
  return { verified: status === 'verified', status, note: user?.kycNote, checking, verifyPath: user?.role === 'vendor' ? '/seller/verification' : '/verification' };
}
