import { createBrowserRouter } from 'react-router';
import { HomeScreen } from '../features/home/HomeScreen';
import { ProblemsScreen } from '../features/problems/ProblemsScreen';
import { ProjectsScreen } from '../features/projects/ProjectsScreen';
import { RootLayout, RouteError } from './RootLayout';

/**
 * Lazy routes keep CodeMirror, TanStack Query, React Hook Form and full Zod out of the shell
 * bundle (Blueprint §2: shell < 200 KB gz).
 */
const editorRoute = () =>
  import('../features/editor/EditorScreen').then((m) => ({ Component: m.EditorRoute }));
const settingsRoute = () =>
  import('../features/settings/SettingsScreen').then((m) => ({ Component: m.SettingsRoute }));
const auth =
  (name: 'LoginRoute' | 'SignupRoute' | 'VerifyRoute' | 'ForgotRoute' | 'ResetRoute') => () =>
    import('../features/auth/AuthScreens').then((m) => ({ Component: m[name] }));

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <div className="app-shell bg-bg" />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'projects', element: <ProjectsScreen /> },
      { path: 'projects/:projectId', lazy: editorRoute },
      { path: 'projects/:projectId/files/:fileId', lazy: editorRoute },
      { path: 'problems', element: <ProblemsScreen /> },
      { path: 'settings', lazy: settingsRoute },
      { path: 'login', lazy: auth('LoginRoute') },
      { path: 'signup', lazy: auth('SignupRoute') },
      { path: 'verify', lazy: auth('VerifyRoute') },
      { path: 'forgot', lazy: auth('ForgotRoute') },
      { path: 'reset', lazy: auth('ResetRoute') },
    ],
  },
]);
