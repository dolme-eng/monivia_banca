/**
 * Shared credential loader for audit / diagnostic scripts.
 *
 * Credentials are NEVER hardcoded in this repository. Provide them via the
 * environment before running a script, e.g.:
 *
 *   AUDIT_ADMIN_EMAIL=admin@monivia.it \
 *   AUDIT_ADMIN_PASSWORD='...' \
 *   AUDIT_CLIENT_EMAIL=client@example.com \
 *   AUDIT_CLIENT_PASSWORD='...' \
 *   node scripts/audit/api-probe.mjs
 *
 * Both roles are required only by scripts that need them; single-role
 * callers use the individual helpers.
 */

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`[audit] Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

export function adminCreds() {
  return {
    email: required('AUDIT_ADMIN_EMAIL'),
    password: required('AUDIT_ADMIN_PASSWORD'),
  };
}

export function clientCreds() {
  return {
    email: required('AUDIT_CLIENT_EMAIL'),
    password: required('AUDIT_CLIENT_PASSWORD'),
  };
}
