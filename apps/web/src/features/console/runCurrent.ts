import { useUiStore } from '../../app/uiStore';
import { MAX_SOURCE_BYTES, MAX_STDIN_BYTES } from '@pocketcode/shared';
import { api } from '../../data/api';
import type { Translate } from '../../i18n';
import { editorSession } from '../editor/editorSession';
import { errorMessage } from '../../lib/errorMessage';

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
  // Size limits checked here, so the user gets a clear message without a round trip.
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  if (bytes(view.state.doc.toString()) > MAX_SOURCE_BYTES) {
    ui.toast({ message: t('err.sourceTooLarge') });
    return;
  }
  if (bytes(ui.stdin) > MAX_STDIN_BYTES) {
    ui.toast({ message: t('err.stdinTooLarge') });
    return;
  }
  void editorSession.autosaver.flush();
  const consoleWasOpen = ui.consoleOpen;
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
    // Nothing ran: don't leave an empty console over the editor; the toast says why.
    if (!consoleWasOpen) useUiStore.getState().setConsoleOpen(false);
    useUiStore.getState().toast({ message: errorMessage(err, t, 'run') });
  }
}
