import { VERTEX_SRC, buildFragmentSource, PRELUDE_LINE_COUNT } from './prelude';

export interface ShaderError {
  /** 1-based line number in the user's source. */
  line: number;
  message: string;
}

export interface CompileResult {
  program: WebGLProgram | null;
  errors: ShaderError[];
  log: string;
}

export function compileProgram(gl: WebGL2RenderingContext, userSrc: string): CompileResult {
  const userLineCount = userSrc.split('\n').length;

  const versionMatch = /^[ \t]*#[ \t]*version/m.exec(userSrc);
  if (versionMatch) {
    const line = userSrc.slice(0, versionMatch.index).split('\n').length;
    const message = '#version はアプリ側で注入されるため記述しないでください(GLSL ES 3.00 固定)';
    return { program: null, errors: [{ line, message }], log: `ERROR: ${line}: ${message}` };
  }

  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VERTEX_SRC);
  gl.compileShader(vs);

  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, buildFragmentSource(userSrc));
  gl.compileShader(fs);

  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(fs) ?? 'unknown shader compile error';
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { program: null, errors: parseErrors(log, userLineCount), log };
  }

  const program = gl.createProgram()!;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'unknown link error';
    gl.deleteProgram(program);
    return { program: null, errors: [{ line: 1, message: `リンクエラー: ${log.trim()}` }], log };
  }

  return { program, errors: [], log: '' };
}

function parseErrors(log: string, userLineCount: number): ShaderError[] {
  const errors: ShaderError[] = [];
  const re = /ERROR:\s*\d+:(\d+)\s*:?\s*(.*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(log)) !== null) {
    let line = parseInt(m[1], 10);
    // #line 1 makes reported numbers user-relative on ANGLE; if the driver
    // ignored the directive the number includes the prelude — subtract it.
    if (line > userLineCount) line -= PRELUDE_LINE_COUNT;
    line = Math.min(Math.max(line, 1), userLineCount);
    errors.push({ line, message: m[2].trim() });
  }
  if (errors.length === 0) {
    errors.push({ line: 1, message: log.trim() || 'コンパイルエラー' });
  }
  return errors;
}
