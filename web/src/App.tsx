import { lazy, Suspense } from 'react';
import { createBrowserRouter, Link, type RouteObject } from 'react-router';
import { LoginPage } from './auth/LoginPage';
import { RequireAuth } from './auth/RequireAuth';
import { SignupPage } from './auth/SignupPage';
import { HomePage } from './home/HomePage';
import { SharePage } from './share/SharePage';
import { FullPageLoader, FullPageMessage } from './ui/PageStatus';
import { RouteError } from './ui/RouteError';

// The board (Konva, Yjs, the provider) is the heavy part: load it only when a board is opened.
const BoardRoute = lazy(() => import('./board/BoardPage').then((module) => ({ default: module.BoardRoute })));

const boardElement = (
  <Suspense fallback={<FullPageLoader label="Opening board…" />}>
    <BoardRoute />
  </Suspense>
);

const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  { path: '/signup', element: <SignupPage />, errorElement: <RouteError /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <HomePage />, errorElement: <RouteError /> },
      { path: '/share/:token', element: <SharePage />, errorElement: <RouteError /> },
      // Contract section 10: three spellings of the board route.
      ...['/board/:id', '/boards/:id', '/b/:id'].map((path) => ({ path, element: boardElement, errorElement: <RouteError /> })),
    ],
  },
  {
    path: '*',
    element: (
      <FullPageMessage
        title="Page not found"
        action={
          <Link to="/" className="btn btn-primary">
            Back to home
          </Link>
        }
      />
    ),
  },
];

export const router = createBrowserRouter(routes);
