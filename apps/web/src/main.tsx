import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { PrefsProvider } from './app/PrefsProvider';
import { boot } from './app/boot';
import { router } from './app/router';
import { captureInstallPrompt } from './features/pwa/installPrompt';
import { translate } from './i18n';
import { startErrorReporting } from './lib/errorReporting';
import { trackFocusSource } from './lib/focusSource';
import { trackVisualViewport } from './lib/visualViewport';
import './styles.css';

startErrorReporting();
trackFocusSource();
trackVisualViewport();
captureInstallPrompt();

const root = createRoot(document.getElementById('root')!);

boot()
  .then(({ prefs }) =>
    root.render(
      <StrictMode>
        <PrefsProvider initial={prefs}>
          <RouterProvider router={router} />
        </PrefsProvider>
      </StrictMode>,
    ),
  )
  .catch((err: unknown) =>
    root.render(
      <p role="alert" style={{ padding: 16 }}>
        {translate('en', 'error.storage', {
          message: err instanceof Error ? err.message : String(err),
        })}
      </p>,
    ),
  );
