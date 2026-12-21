export interface CloudflareAccount {
  id: string;
  name: string;
}

/**
 * CORS Proxy Worker URL — routes all Cloudflare API calls through this Worker
 * to bypass browser CORS restrictions.
 *
 * Set VITE_CORS_PROXY_URL in the .env file to configure this address.
 * After changing .env, run "npm run build" to apply.
 */
// .env is not in git, so hosted builds (Cloudflare Pages) fall back to the public proxy.
const DEFAULT_CORS_PROXY_URL = 'https://monitorflare-cors-proxy.glynet-org-bc5.workers.dev';
const PROXY_BASE = `${import.meta.env.VITE_CORS_PROXY_URL || DEFAULT_CORS_PROXY_URL}/proxy`;

/**
 * Build a proxied URL for a given Cloudflare API path.
 * e.g. cfUrl('/client/v4/accounts') → https://proxy.../proxy/client/v4/accounts
 */
function cfUrl(path: string): string {
  return `${PROXY_BASE}${path}`;
}

/**
 * Wrapper fetch that always includes the Authorization header
 * and routes through the CORS proxy.
 */
async function cfFetch(
  token: string,
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token.trim()}`);
  if (options.body) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(cfUrl(path), {
    ...options,
    headers,
  });
}

// Must match the file names in MonitorFlare/migrations.
const MIGRATION_FILES = [
  '0000_dashing_slapstick.sql',
  '0001_v2_update.sql',
  '0002_globalping_type.sql',
  '0003_v3_features.sql',
  '0004_retries_and_backup_bot.sql',
];

export class CloudflareService {
  /**
   * Verifies if the provided Cloudflare API Token is valid.
   */
  static async verifyToken(apiToken: string): Promise<boolean> {
    const cleanToken = apiToken.trim();
    if (!cleanToken) return false;

    // Primary: /user/tokens/verify
    try {
      const res = await cfFetch(cleanToken, '/client/v4/user/tokens/verify');
      if (res.ok) {
        const data = (await res.json()) as { success: boolean };
        if (data.success) return true;
      }
    } catch {}

    // Fallback: check accounts list
    try {
      const accs = await this.getAccounts(cleanToken);
      return accs.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Fetches the user's Cloudflare Accounts.
   */
  static async getAccounts(apiToken: string): Promise<CloudflareAccount[]> {
    const cleanToken = apiToken.trim();
    const res = await cfFetch(cleanToken, '/client/v4/accounts');
    const data = (await res.json()) as {
      success: boolean;
      result?: CloudflareAccount[];
      errors?: Array<{ message: string }>;
    };
    if (res.ok && data.success && data.result) {
      return data.result.map((acc) => ({ id: acc.id, name: acc.name }));
    }
    throw new Error(
      data.errors?.[0]?.message ||
        'Failed to retrieve Cloudflare Accounts. Ensure API token has Account Read permissions.'
    );
  }

  /**
   * Fetches the user's Workers subdomain for the specified Cloudflare account.
   * If none exists yet, automatically provisions a random subdomain on Cloudflare.
   */
  static async getWorkersSubdomain(apiToken: string, accountId: string): Promise<string> {
    const cleanToken = apiToken.trim();
    // 1. Fetch existing subdomain
    try {
      const res = await cfFetch(cleanToken, `/client/v4/accounts/${accountId}/workers/subdomain`);
      if (res.ok) {
        const data = (await res.json()) as {
          success: boolean;
          result?: { subdomain?: string };
        };
        if (data.success && data.result?.subdomain) {
          return data.result.subdomain;
        }
      }
    } catch {}

    // 2. Auto-create random Workers subdomain if none exists
    const randChars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const autoSubdomain = 'flare-' + Array.from(crypto.getRandomValues(new Uint8Array(5)), b => randChars[b % randChars.length]).join('');
    try {
      const createRes = await cfFetch(cleanToken, `/client/v4/accounts/${accountId}/workers/subdomain`, {
        method: 'PUT',
        body: JSON.stringify({ subdomain: autoSubdomain }),
      });
      if (createRes.ok) {
        const createData = (await createRes.json()) as {
          success: boolean;
          result?: { subdomain?: string };
        };
        if (createData.success && createData.result?.subdomain) {
          return createData.result.subdomain;
        }
      }
    } catch {}

    throw new Error('Could not read or create a workers.dev subdomain. Ensure the API token has Workers Scripts Edit permission.');
  }

  /**
   * Provisions a new D1 Serverless Database.
   * Auto-increments database name (e.g. monitorflare-1, monitorflare-2) if name already exists.
   */
  static async createD1Database(
    apiToken: string,
    accountId: string,
    baseName: string = 'monitorflare'
  ): Promise<{ uuid: string; name: string }> {
    const cleanToken = apiToken.trim();

    // 1. Check existing databases on account
    let existingNames: string[] = [];
    try {
      const listRes = await cfFetch(
        cleanToken,
        `/client/v4/accounts/${accountId}/d1/database`
      );
      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          success: boolean;
          result?: Array<{ uuid: string; name: string }>;
        };
        if (listData.result) {
          existingNames = listData.result.map((d) => d.name);
        }
      }
    } catch {}

    // 2. Determine target unique name
    let targetName = baseName;
    if (existingNames.includes(targetName)) {
      let counter = 1;
      while (existingNames.includes(`${baseName}-${counter}`)) {
        counter++;
      }
      targetName = `${baseName}-${counter}`;
    }

    // 3. Provision the new unique database
    const res = await cfFetch(
      cleanToken,
      `/client/v4/accounts/${accountId}/d1/database`,
      {
        method: 'POST',
        body: JSON.stringify({ name: targetName }),
      }
    );

    const data = (await res.json()) as {
      success: boolean;
      result?: { uuid: string; name: string };
      errors?: Array<{ message: string }>;
    };

    if (res.ok && data.success && data.result?.uuid) {
      return { uuid: data.result.uuid, name: targetName };
    }

    // 4. Fallback: If database already exists or name collides, reuse existing or append random suffix
    if (data.errors && data.errors.some((e) => e.message.includes('already exists'))) {
      const listRes = await cfFetch(cleanToken, `/client/v4/accounts/${accountId}/d1/database`);
      if (listRes.ok) {
        const listData = (await listRes.json()) as { success: boolean; result?: Array<{ uuid: string; name: string }> };
        const match = listData.result?.find((d) => d.name === targetName || d.name === baseName);
        if (match) {
          return { uuid: match.uuid, name: match.name };
        }
      }

      const randSuffix = Math.floor(1000 + Math.random() * 9000);
      const uniqueName = `${baseName}-${randSuffix}`;
      const retryRes = await cfFetch(cleanToken, `/client/v4/accounts/${accountId}/d1/database`, {
        method: 'POST',
        body: JSON.stringify({ name: uniqueName }),
      });
      const retryData = (await retryRes.json()) as { success: boolean; result?: { uuid: string } };
      if (retryRes.ok && retryData.success && retryData.result?.uuid) {
        return { uuid: retryData.result.uuid, name: uniqueName };
      }
    }

    throw new Error(data.errors?.[0]?.message || 'Failed to create Cloudflare D1 Database');
  }

  /**
   * Executes SQL Statements on Cloudflare D1 via REST API.
   */
  static async executeD1Query(
    apiToken: string,
    accountId: string,
    databaseId: string,
    sql: string,
    params: unknown[] = []
  ): Promise<unknown> {
    const cleanToken = apiToken.trim();
    const res = await cfFetch(
      cleanToken,
      `/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`,
      {
        method: 'POST',
        body: JSON.stringify({ sql, params }),
      }
    );

    const data = (await res.json()) as {
      success: boolean;
      errors?: Array<{ message: string }>;
    };
    if (!res.ok || !data.success) {
      throw new Error(data.errors?.[0]?.message || 'D1 SQL Query execution failed');
    }
    return data;
  }

  /**
   * Executes all D1 Table Migrations (0000 - 0004) directly from browser.
   */
  static async applyAllMigrations(
    apiToken: string,
    accountId: string,
    databaseId: string
  ): Promise<void> {
    const migrations = [
      // 1. Services Table
      `CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        method TEXT DEFAULT 'GET' NOT NULL,
        timeout INTEGER DEFAULT 10000 NOT NULL,
        expected_status INTEGER DEFAULT 200 NOT NULL,
        created_at INTEGER NOT NULL,
        check_type TEXT NOT NULL DEFAULT 'direct',
        check_regions TEXT,
        show_url INTEGER NOT NULL DEFAULT 1,
        last_checked_at INTEGER,
        last_status TEXT,
        globalping_type TEXT NOT NULL DEFAULT 'http',
        headers TEXT,
        keyword TEXT,
        group_name TEXT,
        ssl_check INTEGER NOT NULL DEFAULT 0,
        heartbeat_token TEXT,
        heartbeat_interval INTEGER,
        max_retries INTEGER NOT NULL DEFAULT 1,
        consecutive_fails INTEGER NOT NULL DEFAULT 0
      );`,

      // 2. Health Checks Table
      `CREATE TABLE IF NOT EXISTS health_checks (
        id TEXT PRIMARY KEY NOT NULL,
        service_id TEXT NOT NULL,
        status TEXT NOT NULL,
        response_time INTEGER NOT NULL,
        status_code INTEGER,
        error TEXT,
        timestamp INTEGER NOT NULL,
        region TEXT
      );`,

      // 3. Notifications Table
      `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        enabled INTEGER DEFAULT 1 NOT NULL,
        config TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );`,

      // 4. Settings Table
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,

      // 5. Incidents Table
      `CREATE TABLE IF NOT EXISTS incidents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'warning',
        is_active INTEGER NOT NULL DEFAULT 1,
        start_at INTEGER NOT NULL,
        end_at INTEGER,
        created_at INTEGER NOT NULL
      );`,
    ];

    for (const sql of migrations) {
      await this.executeD1Query(apiToken, accountId, databaseId, sql);
    }

    // Mirror wrangler's d1_migrations table so `wrangler d1 migrations apply` won't re-run ALTERs.
    await this.executeD1Query(apiToken, accountId, databaseId,
      `CREATE TABLE IF NOT EXISTS d1_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );`);
    for (const name of MIGRATION_FILES) {
      await this.executeD1Query(apiToken, accountId, databaseId,
        `INSERT OR IGNORE INTO d1_migrations (name) VALUES (?);`, [name]);
    }
  }

  /**
   * Seeds initial settings into D1.
   */
  static async seedSettings(
    apiToken: string,
    accountId: string,
    databaseId: string,
    settings: Record<string, string>
  ): Promise<void> {
    for (const [key, value] of Object.entries(settings)) {
      await this.executeD1Query(
        apiToken,
        accountId,
        databaseId,
        `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
        [key, value]
      );
    }

    // Mark as installed
    await this.executeD1Query(
      apiToken,
      accountId,
      databaseId,
      `INSERT INTO settings (key, value) VALUES ('installed', '1') ON CONFLICT(key) DO UPDATE SET value = '1';`
    );
  }

  /**
   * Tests Telegram Bot Token & Chat ID directly from client.
   */
  static async testTelegramBot(botToken: string, chatId: string): Promise<boolean> {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: '⚡️ MonitorFlare Auto-Installer Test Message\n\nYour Telegram Alert Bot connection is verified!',
        parse_mode: 'HTML',
      }),
    });
    const data = (await res.json()) as { ok: boolean };
    return res.ok && data.ok;
  }

  /**
   * Uploads and deploys the pre-compiled Worker script with D1 Database binding via REST API.
   */
  static async deployWorkerScript(
    apiToken: string,
    accountId: string,
    scriptName: string,
    databaseId: string,
    scriptContent: string
  ): Promise<boolean> {
    const cleanToken = apiToken.trim();
    const cleanScriptName = scriptName.trim().toLowerCase();

    const metadata = {
      main_module: 'index.js',
      compatibility_date: '2024-09-23',
      compatibility_flags: ['nodejs_compat_v2'],
      bindings: [
        { name: 'CF_API_TOKEN', type: 'secret_text', text: cleanToken },
        {
          name: 'DB',
          type: 'd1',
          id: databaseId,
        },
      ],
    };

    const formData = new FormData();
    formData.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' })
    );
    formData.append(
      'index.js',
      new Blob([scriptContent], { type: 'application/javascript+module' }),
      'index.js'
    );

    const res = await fetch(cfUrl(`/client/v4/accounts/${accountId}/workers/scripts/${cleanScriptName}`), {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cleanToken}`,
      },
      body: formData,
    });

    const data = (await res.json()) as { success: boolean; errors?: Array<{ code?: number; message: string }> };
    if (res.ok && data.success) {
      return true;
    }
    const err = data.errors?.[0];
    const hint = res.status === 403 ? ' The API token needs "Account → Workers Scripts → Edit" on this account.' : '';
    throw new Error(`${err?.message || 'Failed to deploy Worker script to Cloudflare'} (HTTP ${res.status}${err?.code ? `, code ${err.code}` : ''}).${hint}`);
  }

  /**
   * Enables the workers.dev subdomain route for the deployed script.
   */
  static async enableWorkerSubdomain(
    apiToken: string,
    accountId: string,
    scriptName: string
  ): Promise<boolean> {
    const cleanToken = apiToken.trim();
    const cleanScriptName = scriptName.trim().toLowerCase();

    const res = await cfFetch(
      cleanToken,
      `/client/v4/accounts/${accountId}/workers/scripts/${cleanScriptName}/subdomain`,
      {
        method: 'POST',
        body: JSON.stringify({ enabled: true }),
      }
    );

    const data = (await res.json()) as { success: boolean; errors?: Array<{ message: string }> };
    if (res.ok && data.success) return true;
    throw new Error(data.errors?.[0]?.message || 'Failed to enable workers.dev route');
  }

  /**
   * Configures cron triggers (* * * * *) so health checks run automatically every minute.
   */
  static async enableWorkerCronTriggers(
    apiToken: string,
    accountId: string,
    scriptName: string
  ): Promise<boolean> {
    const cleanToken = apiToken.trim();
    const cleanScriptName = scriptName.trim().toLowerCase();

    const res = await cfFetch(
      cleanToken,
      `/client/v4/accounts/${accountId}/workers/scripts/${cleanScriptName}/schedules`,
      {
        method: 'PUT',
        body: JSON.stringify([{ cron: '* * * * *' }]),
      }
    );
    const data = (await res.json()) as { success: boolean; errors?: Array<{ message: string }> };
    if (res.ok && data.success) return true;
    throw new Error(data.errors?.[0]?.message || 'Failed to set cron trigger');
  }

  /**
   * Polls the deployed Worker URL until it is accessible on Cloudflare Edge network.
   */
  static async waitForWorkerEdgePropagation(
    url: string,
    onProgress?: (message: string) => void,
    maxAttempts: number = 10,
    delayMs: number = 3000
  ): Promise<boolean> {
    for (let i = 1; i <= maxAttempts; i++) {
      if (onProgress) {
        onProgress(`Waiting for Cloudflare Edge network route propagation... (attempt ${i}/${maxAttempts})`);
      }
      try {
        // The worker enables CORS, so status is readable; 5xx means deployed but broken.
        const res = await fetch(url);
        if (res.status < 500) return true;
      } catch {
        // Edge route not ready yet
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return false;
  }
}

