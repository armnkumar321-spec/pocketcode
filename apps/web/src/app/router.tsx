import { createBrowserRouter } from 'react-router';
import { HomeScreen } from '../features/home/HomeScreen';
import { RootLayout, RouteError } from './RootLayout';

/**
 * Lazy routes keep CodeMirror, TanStack Query, React Hook Form and full Zod out of the shell
 * bundle (Blueprint §2: shell < 200 KB gz).
 */
const editorRoute = () =>
  import('../features/editor/EditorScreen').then((m) => ({ Component: m.EditorRoute }));
const problemsRoute = () =>
  import('../features/problems/listRoute').then((m) => ({ Component: m.ProblemsListRoute }));
const problemRoute = () =>
  import('../features/problems/routes').then((m) => ({ Component: m.ProblemRoute }));
const projectsRoute = () =>
  import('../features/projects/ProjectsScreen').then((m) => ({ Component: m.ProjectsScreen }));
const settingsRoute = () =>
  import('../features/settings/SettingsScreen').then((m) => ({ Component: m.SettingsRoute }));
const legal = (name: 'PrivacyRoute' | 'TermsRoute') => () =>
  import('../features/legal/LegalScreen').then((m) => ({ Component: m[name] }));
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
      { path: 'projects', lazy: projectsRoute },
      { path: 'projects/:projectId', lazy: editorRoute },
      { path: 'projects/:projectId/files/:fileId', lazy: editorRoute },
      { path: 'problems', lazy: problemsRoute },
      { path: 'problems/:slug', lazy: problemRoute },
      { path: 'settings', lazy: settingsRoute },
      { path: 'login', lazy: auth('LoginRoute') },
      { path: 'signup', lazy: auth('SignupRoute') },
      { path: 'verify', lazy: auth('VerifyRoute') },
      { path: 'forgot', lazy: auth('ForgotRoute') },
      { path: 'reset', lazy: auth('ResetRoute') },
      { path: 'privacy', lazy: legal('PrivacyRoute') },
      { path: 'terms', lazy: legal('TermsRoute') },
    ],
  },
]);
