import { Link, useRouteError } from 'react-router';
import { FullPageMessage } from './PageStatus';

/** Error boundary for a route: a render error shows this instead of blanking the app. */
export function RouteError() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : 'The page failed to load.';
  return (
    <FullPageMessage
      title="Something went wrong"
      description={message}
      action={
        <Link to="/" className="btn btn-primary" reloadDocument>
          Back to home
        </Link>
      }
    />
  );
}
