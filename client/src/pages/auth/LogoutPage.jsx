import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Navigate } from 'react-router';
import { ErrorState, Skeleton } from '../../components/States.jsx';
import { useAuthActions, useMe } from '../../lib/auth.js';

// Signing out is a page change, so a page with unsaved work can ask first, like for any other link.
export function LogoutPage() {
  const { data: user } = useMe();
  const { logout } = useAuthActions();
  const [error, setError] = useState(null);
  const started = useRef(false);
  const signOut = useEffectEvent(() => logout().catch(setError));
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    signOut();
  }, []);

  if (!user) return <Navigate to="/login" replace />;
  if (error) return <ErrorState error={error} onRetry={() => logout().catch(setError)} />;
  return (
    <div className="mx-auto max-w-2xl p-5">
      <Skeleton rows={3} />
    </div>
  );
}
