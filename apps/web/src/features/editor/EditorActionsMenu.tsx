import { useT } from '../../app/prefs';
import { useUiStore } from '../../app/uiStore';
import { prefsRepo } from '../../data/prefsRepo';
import { downloadText } from '../../lib/download';
import { MoreIcon } from '../../ui/icons';
import { IconButton } from '../../ui/IconButton';
import { Menu } from '../../ui/Menu';
import { editorCommands } from './editorCommands';
import { editorSession } from './editorSession';

/**
 * The editor's ⋯ menu (Blueprint §11: find/replace, select line/all, copy/paste, folding,
 * word wrap, download), shared by the project editor and the problem Code tab.
 */
export function EditorActionsMenu({
  wordWrap,
  disabled = false,
}: {
  wordWrap: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const toast = useUiStore((s) => s.toast);

  const withView = (fn: (v: NonNullable<typeof editorSession.view>) => unknown) => () => {
    const v = editorSession.view;
    if (v) void fn(v);
  };
  const clipboard = (op: 'copy' | 'paste') =>
    withView(async (v) => {
      const res = await editorCommands[op](v);
      if (res === 'unavailable') toast({ message: t('editor.clipboardUnavailable') });
      else if (op === 'copy') toast({ message: t('editor.copied'), durationMs: 1500 });
    });

  return (
    <Menu
      restoreFocus={false}
      trigger={
        <IconButton label={t('common.more')} disabled={disabled}>
          <MoreIcon />
        </IconButton>
      }
      items={[
        { label: t('editor.find'), onSelect: withView(editorCommands.find) },
        { label: t('editor.selectAll'), onSelect: withView(editorCommands.selectAll) },
        { label: t('editor.selectLine'), onSelect: withView(editorCommands.selectLine) },
        { label: t('editor.copy'), onSelect: clipboard('copy') },
        { label: t('editor.paste'), onSelect: clipboard('paste') },
        { label: t('editor.foldAll'), onSelect: withView(editorCommands.foldAll) },
        { label: t('editor.unfoldAll'), onSelect: withView(editorCommands.unfoldAll) },
        {
          label: t('editor.wordWrap'),
          checked: wordWrap,
          onSelect: () => void prefsRepo.update({ editor: { wordWrap: !wordWrap } }),
        },
        {
          label: t('editor.download'),
          onSelect: withView((v) => {
            const name = editorSession.file?.name;
            if (name) downloadText(name, v.state.doc.toString());
          }),
        },
      ]}
    />
  );
}
