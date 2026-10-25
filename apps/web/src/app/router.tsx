import { createBrowserRouter } from 'react-router';
import { HomeScreen } from '../features/home/HomeScreen';
import { ProblemsScreen } from '../features/problems/ProblemsScreen';
import { ProjectsScreen } from '../features/projects/ProjectsScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { RootLayout, RouteError } from './RootLayout';

/** The editor route is lazy: CodeMirror never ships in the shell bundle (Blueprint §2). */
const editorRoute = () =>
  import('../features/editor/EditorScreen').then((m) => ({ Component: m.EditorScreen }));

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
      { path: 'settings', element: <SettingsScreen /> },
    ],
  },
]);
