import { useEffect } from 'react';
import { usePrefs, useT } from '../../app/prefs';
import { registerFlush } from '../../lib/flushRegistry';
import { defaultWordWrap } from '../../lib/media';
import { flushOnHide } from './autosave';
import { setSearchLabels } from './cm-extensions/setup';
import { editorSession } from './editorSession';

/**
 * Wiring every screen with an editor needs: editor config from prefs and locale, the find-panel
 * labels, and flushing unsaved text when the page is hidden or about to reload.
 * Returns the effective word-wrap setting.
 */
export function useEditorSetup(): { wordWrap: boolean } {
  const t = useT();
  const prefs = usePrefs();
  const wordWrap = prefs.editor.wordWrap ?? defaultWordWrap();

  useEffect(() => {
    editorSession.configure({
      wordWrap,
      tabSize: prefs.editor.tabSize,
      fontSize: prefs.editor.fontSize,
      lineHeight: prefs.editor.lineHeight,
      label: (name) => t('editor.codeEditor', { name }),
      keysHint: t('editor.keysHint'),
    });
    setSearchLabels({
      find: t('search.find'),
      replace: t('search.replace'),
      next: t('search.next'),
      prev: t('search.prev'),
      replaceOne: t('search.replaceOne'),
      replaceAll: t('search.replaceAll'),
      matchCase: t('search.matchCase'),
      toggleReplace: t('search.toggleReplace'),
      close: t('search.close'),
      count: (n, total) => t('search.count', { n, total }),
      none: t('search.none'),
    });
  }, [wordWrap, prefs.editor.tabSize, prefs.editor.fontSize, prefs.editor.lineHeight, t]);

  useEffect(() => {
    const stopHide = flushOnHide(editorSession.flushForHide);
    const stopRegistry = registerFlush(editorSession.flushForHide);
    return () => {
      stopHide();
      stopRegistry();
    };
  }, []);

  return { wordWrap };
}
