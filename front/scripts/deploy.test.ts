// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'deploy.sh');
const FRONT_DIR = resolve(dirname(SCRIPT), '..');
const BASH = '/bin/bash';
const PROJECT_ID = 'turnix-dev-example';
const SITE_ID = 'turnix-dev-web';
const API_BASE_URL = 'https://turnix-dev-back-abc123-no.a.run.app';
const FIREBASE_ENV = {
  VITE_FIREBASE_API_KEY: 'clave-web-ficticia',
  VITE_FIREBASE_AUTH_DOMAIN: 'turnix-dev-example.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: PROJECT_ID,
};
/** Lo que el pnpm simulado registra de la configuración de Firebase cuando el build la recibe. */
const FIREBASE_LOG = `VITE_FIREBASE_API_KEY=clave-web-ficticia|VITE_FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com|VITE_FIREBASE_PROJECT_ID=${PROJECT_ID}`;

type FakeTools = { firebase?: boolean; pnpmExitCode?: number };
type RunOptions = FakeTools & { env?: Record<string, string> };

type RunResult = {
  status: number | null;
  output: string;
  firebaseCalls: string[];
  pnpmCalls: string[];
};

let workDir: string;
let binDir: string;
let firebaseLog: string;
let pnpmLog: string;

function writeExecutable(path: string, content: string): void {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
}

function installFakes({ firebase = true, pnpmExitCode = 0 }: FakeTools): void {
  // Solo builtins de bash: el PATH del script contiene únicamente binDir.
  writeExecutable(
    join(binDir, 'pnpm'),
    `#!${BASH}\nprintf '%s|VITE_APP_ENV=%s|VITE_API_BASE_URL=%s|VITE_FIREBASE_API_KEY=%s|VITE_FIREBASE_AUTH_DOMAIN=%s|VITE_FIREBASE_PROJECT_ID=%s|PWD=%s\\n' "$*" "\${VITE_APP_ENV-<unset>}" "\${VITE_API_BASE_URL-<unset>}" "\${VITE_FIREBASE_API_KEY-<unset>}" "\${VITE_FIREBASE_AUTH_DOMAIN-<unset>}" "\${VITE_FIREBASE_PROJECT_ID-<unset>}" "$PWD" >> '${pnpmLog}'\nexit ${String(pnpmExitCode)}\n`,
  );
  if (firebase) {
    writeExecutable(
      join(binDir, 'firebase'),
      `#!${BASH}\nprintf '%s\\n' "$*" >> '${firebaseLog}'\nexit 0\n`,
    );
  }
}

function readLines(path: string): string[] {
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
}

function runDeploy(
  args: string[],
  { env = { VITE_API_BASE_URL: API_BASE_URL, ...FIREBASE_ENV }, ...fakes }: RunOptions = {},
): RunResult {
  installFakes(fakes);
  const result = spawnSync(BASH, [SCRIPT, ...args], {
    env: { PATH: binDir, HOME: workDir, ...env },
    encoding: 'utf8',
  });
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    firebaseCalls: readLines(firebaseLog),
    pnpmCalls: readLines(pnpmLog),
  };
}

describe('scripts/deploy.sh', () => {
  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'turnix-deploy-test-'));
    binDir = join(workDir, 'bin');
    spawnSync('/bin/mkdir', [binDir]);
    firebaseLog = join(workDir, 'firebase.log');
    pnpmLog = join(workDir, 'pnpm.log');
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('termina con error y muestra el uso cuando no recibe argumentos', () => {
    const result = runDeploy([]);

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/Uso:/);
    expect(result.pnpmCalls).toEqual([]);
    expect(result.firebaseCalls).toEqual([]);
  });

  it('termina con error y muestra el uso cuando falta el site', () => {
    const result = runDeploy([PROJECT_ID]);

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/Uso:/);
    expect(result.pnpmCalls).toEqual([]);
    expect(result.firebaseCalls).toEqual([]);
  });

  it('termina con error indicando la Firebase CLI cuando no está instalada', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID], { firebase: false });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('Firebase CLI');
    expect(result.pnpmCalls).toEqual([]);
  });

  it('termina con error y no despliega cuando el build falla', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID], { pnpmExitCode: 1 });

    expect(result.status).not.toBe(0);
    expect(result.pnpmCalls).toHaveLength(1);
    expect(result.firebaseCalls).toEqual([]);
  });

  it('termina con error nombrando VITE_API_BASE_URL y no construye ni publica cuando no está definida', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID], { env: { ...FIREBASE_ENV } });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('VITE_API_BASE_URL');
    expect(result.pnpmCalls).toEqual([]);
    expect(result.firebaseCalls).toEqual([]);
  });

  it('termina con error nombrando VITE_API_BASE_URL y no construye ni publica cuando está vacía', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID], {
      env: { VITE_API_BASE_URL: '', ...FIREBASE_ENV },
    });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('VITE_API_BASE_URL');
    expect(result.pnpmCalls).toEqual([]);
    expect(result.firebaseCalls).toEqual([]);
  });

  it.each(['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID'])(
    'termina con error nombrando %s y no construye ni publica cuando falta',
    (name) => {
      const env: Record<string, string> = { VITE_API_BASE_URL: API_BASE_URL, ...FIREBASE_ENV };
      env[name] = '';

      const result = runDeploy([PROJECT_ID, SITE_ID], { env });

      expect(result.status).not.toBe(0);
      expect(result.output).toContain(name);
      expect(result.pnpmCalls).toEqual([]);
      expect(result.firebaseCalls).toEqual([]);
    },
  );

  it('termina con error nombrando VITE_FIREBASE_API_KEY cuando no está definida en el entorno', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID], {
      env: {
        VITE_API_BASE_URL: API_BASE_URL,
        VITE_FIREBASE_AUTH_DOMAIN: FIREBASE_ENV.VITE_FIREBASE_AUTH_DOMAIN,
        VITE_FIREBASE_PROJECT_ID: PROJECT_ID,
      },
    });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('VITE_FIREBASE_API_KEY');
    expect(result.pnpmCalls).toEqual([]);
  });

  it('construye con VITE_APP_ENV=dev por defecto y publica en el target web', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID]);

    expect(result.status).toBe(0);
    expect(result.pnpmCalls).toEqual([
      `build|VITE_APP_ENV=dev|VITE_API_BASE_URL=${API_BASE_URL}|${FIREBASE_LOG}|PWD=${FRONT_DIR}`,
    ]);
    expect(result.firebaseCalls).toEqual([
      `target:apply hosting web ${SITE_ID} --project ${PROJECT_ID}`,
      `deploy --only hosting:web --project ${PROJECT_ID} --non-interactive`,
    ]);
  });

  it('construye con el entorno indicado en el tercer argumento', () => {
    const result = runDeploy([PROJECT_ID, SITE_ID, 'prod']);

    expect(result.status).toBe(0);
    expect(result.pnpmCalls).toEqual([
      `build|VITE_APP_ENV=prod|VITE_API_BASE_URL=${API_BASE_URL}|${FIREBASE_LOG}|PWD=${FRONT_DIR}`,
    ]);
  });
});

type HostingHeader = { source: string; headers: { key: string; value: string }[] };
type HostingConfig = {
  target?: string;
  public?: string;
  rewrites?: { source: string; destination: string }[];
  headers?: HostingHeader[];
};

function cacheControlFor(hosting: HostingConfig, source: string): string | undefined {
  return hosting.headers
    ?.find((header) => header.source === source)
    ?.headers.find((header) => header.key === 'Cache-Control')?.value;
}

describe('firebase.json', () => {
  const config = JSON.parse(readFileSync(join(FRONT_DIR, 'firebase.json'), 'utf8')) as {
    hosting: HostingConfig;
  };

  it('publica dist en el target web con fallback de SPA cuando se despliega', () => {
    expect(config.hosting.target).toBe('web');
    expect(config.hosting.public).toBe('dist');
    expect(config.hosting.rewrites).toEqual([{ source: '**', destination: '/index.html' }]);
  });

  it('no cachea index.html y marca los assets como inmutables cuando se sirven', () => {
    expect(cacheControlFor(config.hosting, '/index.html')).toBe('no-cache');
    expect(cacheControlFor(config.hosting, '/assets/**')).toBe(
      'public, max-age=31536000, immutable',
    );
  });
});
