import { Navigate, Outlet, useLocation } from 'react-router';
import { FullPageLoader, FullPageMessage } from '../ui/PageStatus';
import { useAuth } from './AuthProvider';

/** Gate for signed-in routes; sends everyone else to /login and back here afterwards. */
export function RequireAuth() {
  const { auth } = useAuth();
  const location = useLocation();

  switch (auth.status) {
    case 'loading':
      return <FullPageLoader />;
    case 'unreachable':
      return (
        <FullPageMessage
          title="Cannot reach Mirro"
          description="The server did not answer. Check your connection and try again."
          action={
            <button type="button" className="btn btn-primary" onClick={auth.retry}>
              Try again
            </button>
          }
        />
      );
    case 'signedOut': {
      const next = encodeURIComponent(location.pathname + location.search);
      return <Navigate to={`/login?next=${next}`} replace />;
    }
    case 'signedIn':
      return <Outlet />;
  }
}

/** Only same-site paths are allowed after sign-in, so a crafted link cannot send users elsewhere. */
export function safeNextPath(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}
