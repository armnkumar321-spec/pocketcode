/**
 * Language registry shared by web, api and exec-adapter (Blueprint §23).
 * Adding a language = a row here + a CM6 loader on the web side + golden tests.
 */
export type LanguageId = 'c' | 'cpp17' | 'java' | 'python3' | 'javascript' | 'typescript';

/** Which CodeMirror language package highlights this language. */
export type EditorMode = 'cpp' | 'java' | 'python' | 'javascript' | 'typescript';

export interface LanguageInfo {
  id: LanguageId;
  displayName: string;
  fileExt: string;
  editorMode: EditorMode;
  /** Starter code for a new file. */
  template: string;
}

export const LANGUAGES: readonly LanguageInfo[] = [
  {
    id: 'cpp17',
    displayName: 'C++17',
    fileExt: 'cpp',
    editorMode: 'cpp',
    template:
      '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a + b << "\\n";\n    return 0;\n}\n',
  },
  {
    id: 'c',
    displayName: 'C',
    fileExt: 'c',
    editorMode: 'cpp',
    template:
      '#include <stdio.h>\n\nint main(void) {\n    int a, b;\n    scanf("%d %d", &a, &b);\n    printf("%d\\n", a + b);\n    return 0;\n}\n',
  },
  {
    id: 'java',
    displayName: 'Java',
    fileExt: 'java',
    editorMode: 'java',
    template:
      'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int a = sc.nextInt(), b = sc.nextInt();\n        System.out.println(a + b);\n    }\n}\n',
  },
  {
    id: 'python3',
    displayName: 'Python 3',
    fileExt: 'py',
    editorMode: 'python',
    template: 'a, b = map(int, input().split())\nprint(a + b)\n',
  },
  {
    id: 'javascript',
    displayName: 'JavaScript',
    fileExt: 'js',
    editorMode: 'javascript',
    template:
      "const input = require('fs').readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(input[0] + input[1]);\n",
  },
  {
    id: 'typescript',
    displayName: 'TypeScript',
    fileExt: 'ts',
    editorMode: 'typescript',
    template:
      "import { readFileSync } from 'fs';\n\nconst [a, b] = readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(a + b);\n",
  },
];

const byId = new Map(LANGUAGES.map((l) => [l.id, l]));

export function getLanguage(id: LanguageId): LanguageInfo {
  const lang = byId.get(id);
  if (!lang) throw new Error(`Unknown language: ${id}`);
  return lang;
}

export function isLanguageId(value: unknown): value is LanguageId {
  return typeof value === 'string' && byId.has(value as LanguageId);
}

/** Guess a language from a file name's extension (null when unknown). */
export function languageFromFileName(name: string): LanguageInfo | null {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  if (ext === 'cc' || ext === 'cxx' || ext === 'hpp' || ext === 'h') return getLanguage('cpp17');
  return LANGUAGES.find((l) => l.fileExt === ext) ?? null;
}
