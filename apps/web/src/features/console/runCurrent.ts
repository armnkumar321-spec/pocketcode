import { useUiStore } from '../../app/uiStore';
import type { Translate } from '../../i18n';
import { editorSession } from '../editor/editorSession';
import { mockRun, type RunResult } from './mockRun';

/** Runs the file in the editor (mock in Stage 2) and drives the console UI. */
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
  ui.setRun({ status: 'running' });

  let result: RunResult;
  if (!file.languageId) {
    result = {
      outcome: 'compile_error',
      stdout: '',
      stderr: '',
      compileOutput: t('editor.cantRun', { name: file.name }),
      exitCode: 1,
      timeMs: 0,
      mock: true,
    };
  } else {
    result = await mockRun({
      languageId: file.languageId,
      fileName: file.name,
      source: view.state.doc.toString(),
      stdin: ui.stdin,
    });
  }
  const after = useUiStore.getState();
  after.setRun({ status: 'done', result });
  if (result.outcome === 'compile_error') after.setConsoleTab('errors');
}
