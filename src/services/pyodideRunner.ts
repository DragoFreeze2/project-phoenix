export type PyodideStatus = 'idle' | 'loading-runtime' | 'loading-numpy' | 'ready' | 'error';

export interface PyTensorInfo {
  name: string;
  shape: string;
  dtype: string;
  bytes: number;
  preview: string;
}

export interface PyRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
  tensors: PyTensorInfo[];
  extractedWeights?: {
    w1?: number[][];
    b1?: number[];
    w2?: number[];
    b2?: number;
    loss?: number;
    yHat?: number[];
  };
}

export const PYODIDE_VERSION = 'v0.27.7';
export const PYODIDE_CDN_BASE = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;
export const PYODIDE_SCRIPT_URL = `${PYODIDE_CDN_BASE}pyodide.js`;

interface PyodideInstance {
  loadPackage: (packages: string | string[]) => Promise<void>;
  runPython: (code: string) => unknown;
  globals: {
    get: (name: string) => unknown;
  };
}

type LoadPyodideFn = (options?: { indexURL?: string }) => Promise<PyodideInstance>;

interface PyodideGlobalScope {
  loadPyodide?: LoadPyodideFn;
}

type PyExecFn = (sourceCode: string) => string;

let currentStatus: PyodideStatus = 'idle';
let initPromise: Promise<void> | null = null;
let pyodideInstance: PyodideInstance | null = null;
let pyExecRunner: PyExecFn | null = null;
const statusListeners = new Set<(s: PyodideStatus) => void>();

const PYTHON_EXEC_HELPER = `
import io
import json
import math
import sys
import traceback
import numpy as np

def _phoenix_format_preview(arr):
    try:
        text = np.array2string(
            arr,
            precision=3,
            threshold=10,
            edgeitems=2,
            suppress_small=True,
            max_line_width=120,
        )
        compact = " ".join(text.split())
        if len(compact) > 90:
            return compact[:87] + "..."
        return compact
    except Exception:
        return "<ndarray>"

def _phoenix_finite_float(val):
    try:
        f = float(val)
        return f if math.isfinite(f) else None
    except Exception:
        return None

def _phoenix_extract_weights(ns):
    out = {}

    for name in ("layer1_weights", "W1"):
        W1 = ns.get(name)
        if isinstance(W1, np.ndarray) and W1.shape == (2, 4):
            rows = []
            valid = True
            for i in range(2):
                row = []
                for j in range(4):
                    v = _phoenix_finite_float(W1[i, j])
                    if v is None:
                        valid = False
                        break
                    row.append(v)
                if not valid:
                    break
                rows.append(row)
            if valid:
                out["w1"] = rows
                break

    for name in ("layer1_bias", "b1"):
        b1 = ns.get(name)
        if isinstance(b1, np.ndarray) and b1.shape in ((1, 4), (4,)):
            flat = b1.reshape(-1)
            vals = [_phoenix_finite_float(flat[j]) for j in range(4)]
            if all(v is not None for v in vals):
                out["b1"] = vals
                break

    for name in ("output_weights", "W2"):
        W2 = ns.get(name)
        if isinstance(W2, np.ndarray) and W2.shape in ((4, 1), (4,)):
            flat = W2.reshape(-1)
            vals = [_phoenix_finite_float(flat[j]) for j in range(4)]
            if all(v is not None for v in vals):
                out["w2"] = vals
                break

    for name in ("output_bias", "b2"):
        b2 = ns.get(name)
        if isinstance(b2, np.ndarray) and b2.size == 1:
            v = _phoenix_finite_float(b2.reshape(-1)[0])
            if v is not None:
                out["b2"] = v
                break
        elif not isinstance(b2, bool) and isinstance(b2, (int, float, np.integer, np.floating)):
            v = _phoenix_finite_float(b2)
            if v is not None:
                out["b2"] = v
                break

    for name in ("error", "loss"):
        loss = ns.get(name)
        if isinstance(loss, np.ndarray) and loss.size == 1:
            v = _phoenix_finite_float(loss.reshape(-1)[0])
            if v is not None:
                out["loss"] = v
                break
        elif not isinstance(loss, bool) and isinstance(loss, (int, float, np.integer, np.floating)):
            v = _phoenix_finite_float(loss)
            if v is not None:
                out["loss"] = v
                break

    for name in ("guess", "y_hat"):
        y_hat = ns.get(name)
        if isinstance(y_hat, np.ndarray) and y_hat.shape in ((4, 1), (4,)):
            flat = y_hat.reshape(-1)
            vals = [_phoenix_finite_float(flat[i]) for i in range(4)]
            if all(v is not None for v in vals):
                out["yHat"] = vals
                break

    return out if out else None

def __phoenix_exec__(source_code):
    ns = {"__name__": "__main__"}
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = out_buf
    sys.stderr = err_buf
    ok = True
    try:
        compiled = compile(source_code, "<neural_lab.py>", "exec")
        exec(compiled, ns, ns)
    except BaseException:
        ok = False
        traceback.print_exc(file=err_buf)
    finally:
        sys.stdout = old_out
        sys.stderr = old_err

    tensors = []
    for key, val in list(ns.items()):
        if isinstance(key, str) and not key.startswith("_") and isinstance(val, np.ndarray):
            shape_str = str(tuple(int(d) for d in val.shape))
            tensors.append({
                "name": key,
                "shape": shape_str,
                "dtype": str(val.dtype),
                "bytes": int(val.nbytes),
                "preview": _phoenix_format_preview(val),
            })

    extracted = _phoenix_extract_weights(ns)
    return json.dumps({
        "ok": ok,
        "stdout": out_buf.getvalue(),
        "stderr": err_buf.getvalue(),
        "tensors": tensors,
        "extractedWeights": extracted,
    }, allow_nan=False)
`;

function notifyStatus(status: PyodideStatus, onStatus?: (s: PyodideStatus) => void): void {
  currentStatus = status;
  onStatus?.(status);
  for (const listener of statusListeners) {
    if (listener !== onStatus) {
      listener(status);
    }
  }
}

function loadPyodideScript(): Promise<LoadPyodideFn> {
  const scope = globalThis as unknown as PyodideGlobalScope;
  if (typeof scope.loadPyodide === 'function') {
    return Promise.resolve(scope.loadPyodide);
  }
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Pyodide WebAssembly requires a browser environment.'));
  }

  return new Promise<LoadPyodideFn>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-phoenix-pyodide="${PYODIDE_VERSION}"]`
    );

    const resolveIfReady = () => {
      if (typeof scope.loadPyodide === 'function') {
        resolve(scope.loadPyodide);
      } else {
        reject(new Error('Pyodide loader script loaded, but loadPyodide was not registered.'));
      }
    };

    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolveIfReady();
        return;
      }
      existing.addEventListener('load', resolveIfReady, { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Pyodide WebAssembly script from CDN.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PYODIDE_SCRIPT_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.phoenixPyodide = PYODIDE_VERSION;
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = 'true';
        resolveIfReady();
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        script.remove();
        reject(new Error('Failed to fetch Pyodide runtime from jsDelivr CDN (check network).'));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });
}

export function getPyodideStatus(): PyodideStatus {
  return currentStatus;
}

export function ensurePyodideNumpy(onStatus?: (s: PyodideStatus) => void): Promise<void> {
  if (pyodideInstance && pyExecRunner) {
    notifyStatus('ready', onStatus);
    return Promise.resolve();
  }

  if (initPromise) {
    if (onStatus) {
      statusListeners.add(onStatus);
      onStatus(currentStatus);
    }
    return initPromise.finally(() => {
      if (onStatus) {
        statusListeners.delete(onStatus);
      }
    });
  }

  if (onStatus) {
    statusListeners.add(onStatus);
  }

  initPromise = (async () => {
    try {
      notifyStatus('loading-runtime');
      const loadPyodideFn = await loadPyodideScript();
      const instance = await loadPyodideFn({ indexURL: PYODIDE_CDN_BASE });

      notifyStatus('loading-numpy');
      await instance.loadPackage('numpy');
      instance.runPython(PYTHON_EXEC_HELPER);

      const runner = instance.globals.get('__phoenix_exec__');
      if (typeof runner !== 'function') {
        throw new Error('Failed to initialize Python execution harness.');
      }

      pyodideInstance = instance;
      pyExecRunner = runner as PyExecFn;
      notifyStatus('ready');
    } catch (err) {
      initPromise = null;
      pyodideInstance = null;
      pyExecRunner = null;
      notifyStatus('error');
      throw err;
    } finally {
      if (onStatus) {
        statusListeners.delete(onStatus);
      }
    }
  })();

  return initPromise;
}

export async function runPythonNumpy(
  code: string,
  onStatus?: (s: PyodideStatus) => void
): Promise<PyRunResult> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await ensurePyodideNumpy(onStatus);
    if (!pyExecRunner) {
      throw new Error('Pyodide Python runtime is not initialized.');
    }

    const execStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawJson = pyExecRunner(code);
    const execEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const parsed = JSON.parse(rawJson) as {
      ok: boolean;
      stdout: string;
      stderr: string;
      tensors: PyTensorInfo[];
      extractedWeights?: PyRunResult['extractedWeights'] | null;
    };

    return {
      ok: Boolean(parsed.ok),
      stdout: parsed.stdout ?? '',
      stderr: parsed.stderr ?? '',
      durationMs: Math.max(0, Math.round((execEnd - execStart) * 10) / 10),
      tensors: Array.isArray(parsed.tensors) ? parsed.tensors : [],
      extractedWeights: parsed.extractedWeights ?? undefined,
    };
  } catch (err) {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      stdout: '',
      stderr: message,
      durationMs: Math.max(0, Math.round((end - start) * 10) / 10),
      tensors: [],
    };
  }
}
