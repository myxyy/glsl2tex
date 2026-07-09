import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { cpp } from '@codemirror/lang-cpp';
import { oneDark } from '@codemirror/theme-one-dark';
import { setDiagnostics, lintGutter, type Diagnostic } from '@codemirror/lint';
import type { ShaderError } from '../shader/compile';

const DEBOUNCE_MS = 300;

export interface Editor {
  getSource(): string;
  setSource(src: string): void;
  setShaderErrors(errors: ShaderError[]): void;
}

export function createEditor(
  parent: HTMLElement,
  initialDoc: string,
  onChange: (src: string) => void,
): Editor {
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let silent = false;

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: initialDoc,
      extensions: [
        basicSetup,
        cpp(),
        oneDark,
        lintGutter(),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || silent) return;
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => onChange(view.state.doc.toString()), DEBOUNCE_MS);
        }),
      ],
    }),
  });

  return {
    getSource: () => view.state.doc.toString(),
    setSource(src: string) {
      silent = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
      silent = false;
    },
    setShaderErrors(errors: ShaderError[]) {
      const diagnostics: Diagnostic[] = errors.map((e) => {
        const lineNo = Math.min(Math.max(e.line, 1), view.state.doc.lines);
        const line = view.state.doc.line(lineNo);
        return { from: line.from, to: line.to, severity: 'error', message: e.message };
      });
      view.dispatch(setDiagnostics(view.state, diagnostics));
    },
  };
}
