import { useUiStore } from '../../app/uiStore';
import { ApiError, api } from '../../data/api';
import type { Translate } from '../../i18n';
import { editorSession } from '../editor/editorSession';

/** Sends the file in the editor to POST /runs; the console then polls the run by id. */
export async function runCurrent(t: Translate): Promise<void> {
  const { view, file } = editorSession;
  if (!view || !file) return;
  const ui = useUiStore.getState();
  // Blueprint §14: runs need the network and are never queued offline.
  if (!navigator.onLine) {
    ui.toast({ message: t('editor.needsConnection') });
    return;
  }
  void editorSession.autosaver.flush();
  ui.setConsoleOpen(true);
  ui.setConsoleTab('output');

  if (!file.languageId) {
    ui.setRun({
      status: 'local',
      fileName: file.name,
      result: {
        outcome: 'compile_error',
        stdout: '',
        stderr: '',
        compileOutput: t('editor.cantRun', { name: file.name }),
        exitCode: null,
        timeMs: null,
        memoryKb: null,
        truncated: false,
      },
    });
    ui.setConsoleTab('errors');
    return;
  }

  ui.setRun({ status: 'starting' });
  try {
    const source = view.state.doc.toString();
    const { id } = await api.createRun({
      languageId: file.languageId,
      files: [{ name: file.name, content: source }],
      entry: file.name,
      stdin: ui.stdin,
    });
    useUiStore.getState().setRun({ status: 'remote', id, fileName: file.name });
  } catch (err) {
    useUiStore.getState().setRun({ status: 'idle' });
    const message =
      err instanceof ApiError
        ? err.code === 'NETWORK'
          ? t('editor.needsConnection')
          : err.message
        : t('console.runFailed');
    useUiStore.getState().toast({ message });
  }
}
