import { useRef, useState, type ReactNode } from 'react';
import { Badge, Banner, Button, ClipboardText, Input, LayerCard, Loader, SensitiveInput, Select, Table, Text } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleIcon,
  CopyIcon,
  PaperPlaneTiltIcon,
  PulseIcon,
  RocketLaunchIcon,
  ShuffleIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { CloudflareService, CloudflareAccount } from './services/cloudflare';
import { generateRandomCredentials, generateWorkerName, hashPassword } from './utils/credentials';

const STEPS = ['Cloudflare', 'Configuration', 'Telegram', 'Deploy', 'Done'];

const PERMISSIONS = [
  ['Account', 'D1', 'Edit'],
  ['Account', 'Workers Scripts', 'Edit'],
  ['Account', 'Account Settings', 'Read'],
];

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2 overflow-x-auto">
      {STEPS.map((label, i) => {
        const num = i + 1;
        const state = num < step ? 'done' : num === step ? 'current' : 'todo';
        return (
          <li key={label} className="flex shrink-0 items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-kumo-line" aria-hidden />}
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                state === 'done' ? 'bg-kumo-success text-white' : state === 'current' ? 'bg-kumo-brand text-white' : 'bg-kumo-fill text-kumo-subtle'
              }`}
            >
              {state === 'done' ? <CheckIcon size={12} weight="bold" /> : num}
            </span>
            <Text size="sm" variant={state === 'todo' ? 'secondary' : 'body'} bold={state === 'current'}>
              {label}
            </Text>
          </li>
        );
      })}
    </ol>
  );
}

function StepCard({ title, description, children, footer }: { title: string; description: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <section className="grid gap-3">
      <div className="grid gap-1">
        <Text variant="heading" size="lg" as="h2">{title}</Text>
        <Text variant="secondary">{description}</Text>
      </div>
      <LayerCard>
        <LayerCard.Primary className="grid gap-5 px-5 py-4">{children}</LayerCard.Primary>
        <LayerCard.Secondary className="flex flex-wrap justify-between gap-2 px-5 py-3">{footer}</LayerCard.Secondary>
      </LayerCard>
    </section>
  );
}

export default function App() {
  const [step, setStep] = useState<number>(1);
  const [apiToken, setApiToken] = useState<string>('');
  const [accounts, setAccounts] = useState<CloudflareAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [isVerifyingToken, setIsVerifyingToken] = useState<boolean>(false);
  const [tokenVerified, setTokenVerified] = useState<boolean>(false);

  // Workers Subdomain & Deployment Names
  const [workerName, setWorkerName] = useState<string>(() => generateWorkerName());
  const [workersSubdomain, setWorkersSubdomain] = useState<string>('');
  const [isFetchingSubdomain, setIsFetchingSubdomain] = useState<boolean>(false);
  const [d1DatabaseName, setD1DatabaseName] = useState<string>('monitorflare');

  // Admin Credentials
  const [adminUsername, setAdminUsername] = useState<string>('admin');
  const [adminPassword, setAdminPassword] = useState<string>('');
  const [adminPath, setAdminPath] = useState<string>('/manage-x7k9');

  // Telegram Integration
  const [botToken, setBotToken] = useState<string>('');
  const [chatId, setChatId] = useState<string>('');
  const [testingTelegram, setTestingTelegram] = useState<boolean>(false);
  const [telegramStatus, setTelegramStatus] = useState<{ success?: boolean; message?: string }>({});

  // Site Brand Settings
  const [brandName, setBrandName] = useState<string>('MonitorFlare Status');
  const [brandLogoUrl, setBrandLogoUrl] = useState<string>('');

  // Auto-Deployment Execution Progress
  const [isDeploying, setIsDeploying] = useState<boolean>(false);
  const [deployLogs, setDeployLogs] = useState<Array<{ msg: string; status: 'pending' | 'success' | 'error' }>>([]);
  const [deploymentResult, setDeploymentResult] = useState<{
    databaseId?: string;
    adminUrl?: string;
    secretPath?: string;
    workerBaseUrl?: string;
    wranglerToml?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  // D1 created by an earlier failed attempt in this session; reused on retry instead of making another one.
  const createdDbRef = useRef<{ accountId: string; uuid: string; name: string } | null>(null);

  // Fetch Workers Subdomain from Cloudflare API when Account changes
  const fetchSubdomainForAccount = async (accId: string, token: string) => {
    if (!accId || !token) return;
    setIsFetchingSubdomain(true);
    try {
      const sub = await CloudflareService.getWorkersSubdomain(token.trim(), accId);
      if (sub) {
        setWorkersSubdomain(sub);
      }
    } catch (err: any) {
      setWorkersSubdomain('');
      setErrorMsg(err.message || 'Could not get workers.dev subdomain');
    } finally {
      setIsFetchingSubdomain(false);
    }
  };

  // Handle Account Dropdown Selection Change
  const handleAccountChange = (accId: string) => {
    setSelectedAccountId(accId);
    if (apiToken) {
      fetchSubdomainForAccount(accId, apiToken);
    }
  };

  // Handle Cloudflare Token Verification
  const handleVerifyToken = async () => {
    if (!apiToken.trim()) return;
    setIsVerifyingToken(true);
    setErrorMsg('');
    try {
      const isValid = await CloudflareService.verifyToken(apiToken.trim());
      if (isValid) {
        setTokenVerified(true);
        const accList = await CloudflareService.getAccounts(apiToken.trim());
        setAccounts(accList);
        if (accList.length > 0) {
          const firstAccId = accList[0].id;
          setSelectedAccountId(firstAccId);
          await fetchSubdomainForAccount(firstAccId, apiToken.trim());
        }
      } else {
        setTokenVerified(false);
        setErrorMsg('Invalid Cloudflare API Token. Please check your token permissions.');
      }
    } catch (err: any) {
      setTokenVerified(false);
      setErrorMsg(err.message || 'Connection error to Cloudflare API');
    } finally {
      setIsVerifyingToken(false);
    }
  };

  // Generate Random Credentials
  const handleGenerateRandom = () => {
    const creds = generateRandomCredentials();
    setAdminUsername(creds.adminUsername);
    setAdminPassword(creds.adminPassword);
    setAdminPath(creds.adminPath);
    setWorkerName(creds.workerName);
  };

  // Calculate live Worker Base URL
  const activeSubdomain = workersSubdomain.trim() || 'subdomain';
  const activeWorkerName = workerName.trim() || 'monitorflare';
  const computedWorkerBaseUrl = `https://${activeWorkerName}.${activeSubdomain}.workers.dev`;
  const computedAdminUrl = `${computedWorkerBaseUrl}${adminPath.startsWith('/') ? adminPath : '/' + adminPath}`;

  // Test Telegram Bot
  const handleTestTelegram = async () => {
    if (!botToken || !chatId) return;
    setTestingTelegram(true);
    setTelegramStatus({});
    try {
      const ok = await CloudflareService.testTelegramBot(botToken.trim(), chatId.trim());
      if (ok) {
        setTelegramStatus({ success: true, message: '✓ Test message sent to Telegram successfully!' });
      } else {
        setTelegramStatus({ success: false, message: '✗ Failed to send message. Verify Bot Token & Chat ID.' });
      }
    } catch {
      setTelegramStatus({ success: false, message: '✗ Error connecting to Telegram API.' });
    } finally {
      setTestingTelegram(false);
    }
  };

  // Direct Token URL
  const cloudflareTokenUrl = 'https://dash.cloudflare.com/profile/api-tokens?template=edit_workers';

  // Run 100% Client-Side Automated Provisioning & Deployment
  const handleRunAutoDeploy = async () => {
    if (!selectedAccountId || !apiToken) {
      setErrorMsg('Cloudflare API Token and Account are required.');
      return;
    }
    if (!workersSubdomain.trim()) {
      setErrorMsg('workers.dev subdomain is unknown. Re-select the account or check token permissions.');
      return;
    }
    if (!adminPassword || adminPassword.length < 6) {
      setErrorMsg('Admin password must be at least 6 characters.');
      return;
    }

    setIsDeploying(true);
    setErrorMsg('');
    setDeployLogs([]);

    const addLog = (msg: string, status: 'pending' | 'success' | 'error') => {
      setDeployLogs(prev => [...prev.filter(l => l.msg !== msg), { msg, status }]);
    };

    try {
      // 1. Provision Cloudflare D1 Database
      const dbName = d1DatabaseName.trim() || 'monitorflare';
      addLog(`Provisioning Cloudflare D1 Database ("${dbName}")...`, 'pending');
      const prevDb = createdDbRef.current?.accountId === selectedAccountId ? createdDbRef.current : null;
      const { uuid: dbUuid, name: createdDbName } = prevDb ?? await CloudflareService.createD1Database(apiToken.trim(), selectedAccountId, dbName);
      createdDbRef.current = { accountId: selectedAccountId, uuid: dbUuid, name: createdDbName };
      addLog(`✓ Cloudflare D1 Database Provisioned ("${createdDbName}", ID: ${dbUuid.slice(0, 8)}...)`, 'success');

      // 2. Apply All D1 Migrations
      addLog('Applying D1 Table Schemas (0000 - 0004)...', 'pending');
      await CloudflareService.applyAllMigrations(apiToken.trim(), selectedAccountId, dbUuid);
      addLog('✓ D1 Database Schemas & Migrations Created Successfully', 'success');

      // 3. Hash Admin Password & Seed Initial Settings
      addLog('Hashing Admin Password with Web Crypto SHA-256...', 'pending');
      const pwdHash = await hashPassword(adminPassword);

      addLog('Seeding Master Admin & System Settings into D1...', 'pending');
      const settingsMap: Record<string, string> = {
        admin_username: adminUsername,
        admin_password_hash: pwdHash,
        admin_panel_path: adminPath,
        base_url: computedWorkerBaseUrl,
        brand_name: brandName,
        brand_logo_url: brandLogoUrl,
        // The update token is a Worker secret. Only the target IDs go into D1.
        cf_account_id: selectedAccountId,
        cf_worker_name: activeWorkerName,
      };

      if (botToken && chatId) {
        await CloudflareService.executeD1Query(
          apiToken.trim(),
          selectedAccountId,
          dbUuid,
          `INSERT INTO notifications (id, type, enabled, config, created_at) VALUES ('notif_telegram', 'telegram', 1, ?, ?) ON CONFLICT(id) DO UPDATE SET config = excluded.config;`,
          [JSON.stringify({ botToken, chatId }), Date.now()]
        );
      }

      await CloudflareService.seedSettings(apiToken.trim(), selectedAccountId, dbUuid, settingsMap);
      addLog('✓ Admin Security Credentials & Settings Saved to D1', 'success');

      // 4. Fetch Pre-compiled Worker Code & Upload to Cloudflare Workers API
      addLog(`Fetching pre-compiled MonitorFlare Worker code...`, 'pending');
      const bundleRes = await fetch('/worker-bundle.js', { cache: 'no-store' });
      if (!bundleRes.ok) {
        throw new Error('Failed to load pre-compiled MonitorFlare Worker code from installer.');
      }
      const workerCode = await bundleRes.text();

      addLog(`Deploying Worker script "${activeWorkerName}" to Cloudflare Workers...`, 'pending');
      await CloudflareService.deployWorkerScript(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName,
        dbUuid,
        workerCode
      );
      addLog(`✓ Cloudflare Worker "${activeWorkerName}" Uploaded & Deployed!`, 'success');

      // 5. Enable workers.dev Subdomain Route
      addLog(`Enabling workers.dev subdomain route (${computedWorkerBaseUrl})...`, 'pending');
      await CloudflareService.enableWorkerSubdomain(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName
      );
      addLog(`✓ Route Enabled: ${computedWorkerBaseUrl}`, 'success');

      // 6. Enable 1-Minute Cron Trigger Monitoring
      addLog('Configuring 1-minute Cron Trigger monitoring (* * * * *)...', 'pending');
      await CloudflareService.enableWorkerCronTriggers(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName
      );
      addLog('✓ 1-Minute Health Check Cron Trigger Activated', 'success');

      // 7. Wait for Cloudflare Edge Network Propagation (30s Polling)
      addLog('Waiting for Cloudflare Edge network route to propagate (usually ~15-30s)...', 'pending');
      const isReady = await CloudflareService.waitForWorkerEdgePropagation(
        computedWorkerBaseUrl,
        (progressMsg) => addLog(progressMsg, 'pending'),
        12,
        3000
      );

      if (isReady) {
        addLog('✓ Cloudflare Worker is 100% LIVE and active on Edge network!', 'success');
      } else {
        addLog('✓ Provisioning complete! Route is propagating on Cloudflare Edge.', 'success');
      }

      // 7. Generate wrangler.toml Config Snippet
      const wranglerToml = `name = "${activeWorkerName}"
main = "src/index.ts"
compatibility_date = "2024-09-23"
compatibility_flags = ["nodejs_compat_v2"]

[[d1_databases]]
binding = "DB"
database_name = "${createdDbName}"
database_id = "${dbUuid}"

[triggers]
crons = ["* * * * *"]`;

      // 8. Set Deployment Result Summary
      setDeploymentResult({
        databaseId: dbUuid,
        workerBaseUrl: computedWorkerBaseUrl,
        adminUrl: computedAdminUrl,
        secretPath: adminPath,
        wranglerToml,
      });

      addLog('🚀 100% Automated Deployment & Launch Complete!', 'success');
      setApiToken('');
      setTokenVerified(false);
      setStep(5);
    } catch (err: any) {
      setErrorMsg(err.message || 'Auto-deployment encountered an error');
      addLog('✗ Deployment Failed: ' + (err.message || 'Error'), 'error');
    } finally {
      setIsDeploying(false);
    }
  };


  const [copiedAll, setCopiedAll] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);

  const copyAll = async () => {
    if (!deploymentResult) return;
    await navigator.clipboard.writeText(
      [
        'MonitorFlare installation',
        `Status Page: ${deploymentResult.workerBaseUrl}`,
        `Admin Panel: ${deploymentResult.adminUrl}`,
        `Admin Username: ${adminUsername}`,
        `Admin Password: ${adminPassword}`,
        `Worker Name: ${activeWorkerName}`,
        `D1 Database ID: ${deploymentResult.databaseId}`,
      ].join('\n'),
    );
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const back = (to: number) => (
    <Button variant="ghost" icon={<ArrowLeftIcon />} onClick={() => setStep(to)} disabled={isDeploying}>
      Back
    </Button>
  );

  return (
    <div className="min-h-screen bg-kumo-canvas">
      <header className="border-b border-kumo-line bg-kumo-base">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <PulseIcon size={22} className="text-kumo-brand" />
            <div className="grid">
              <Text variant="heading" as="h1">MonitorFlare installer</Text>
              <Text variant="secondary" size="sm">Deploys to your Cloudflare account from this browser.</Text>
            </div>
          </div>
          <Stepper step={step} />
        </div>
      </header>

      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8">
        {errorMsg && <Banner variant="error" icon={<WarningCircleIcon weight="fill" />} title="Something went wrong" description={errorMsg} />}

        {step === 1 && (
          <StepCard
            title="Connect Cloudflare"
            description="Create an API token, paste it here, and pick the account to deploy to."
            footer={
              <>
                <span />
                <Button variant="primary" icon={<ArrowRightIcon />} disabled={!tokenVerified || !selectedAccountId || !workersSubdomain} onClick={() => setStep(2)}>
                  Continue
                </Button>
              </>
            }
          >
            <div className="grid gap-3">
              <Text bold>1. Create a custom token with these permissions</Text>
              <LayerCard className="p-0">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>Scope</Table.Head>
                      <Table.Head>Permission</Table.Head>
                      <Table.Head>Access</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {PERMISSIONS.map(([scope, perm, access]) => (
                      <Table.Row key={perm}>
                        <Table.Cell>{scope}</Table.Cell>
                        <Table.Cell>{perm}</Table.Cell>
                        <Table.Cell><Badge variant={access === 'Edit' ? 'orange' : 'neutral'}>{access}</Badge></Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </LayerCard>
              <Text variant="secondary" size="sm">
                In Cloudflare: Create token, then Custom token. Under Account resources choose the account to deploy to.
              </Text>
              <div>
                <Button icon={<ArrowSquareOutIcon />} onClick={() => window.open(cloudflareTokenUrl, '_blank', 'noreferrer')}>
                  Open Cloudflare API tokens
                </Button>
              </div>
            </div>

            <div className="grid gap-3">
              <Text bold>2. Paste the token</Text>
              <Text variant="secondary" size="sm">
                The installer sends the token through its Cloudflare API proxy and saves it as a Worker secret for future updates.
              </Text>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-64 flex-1">
                  <SensitiveInput
                    label="API token"
                    value={apiToken}
                    onChange={(e) => {
                      setApiToken(e.target.value);
                      setTokenVerified(false);
                    }}
                    placeholder="Paste the token"
                  />
                </div>
                <Button variant={tokenVerified ? 'secondary' : 'primary'} loading={isVerifyingToken} disabled={!apiToken.trim()} onClick={handleVerifyToken}>
                  {tokenVerified ? 'Verified' : 'Verify token'}
                </Button>
              </div>
            </div>

            {tokenVerified && accounts.length > 0 && (
              <div className="grid items-start gap-4 md:grid-cols-2">
                <Select
                  label="Account"
                  value={selectedAccountId}
                  onValueChange={(v) => v && handleAccountChange(v as string)}
                  items={Object.fromEntries(accounts.map((a) => [a.id, a.name]))}
                />
                <div className="grid gap-1.5">
                  <Text bold size="sm">workers.dev subdomain</Text>
                  {isFetchingSubdomain ? (
                    <div className="flex h-9 items-center gap-2"><Loader size="sm" /><Text variant="secondary">Detecting…</Text></div>
                  ) : workersSubdomain ? (
                    <div className="flex h-9 items-center"><Text variant="mono">{workersSubdomain}.workers.dev</Text></div>
                  ) : (
                    <div className="flex h-9 items-center"><Text variant="error" size="sm">Not available for this account</Text></div>
                  )}
                </div>
              </div>
            )}
          </StepCard>
        )}

        {step === 2 && (
          <StepCard
            title="Configure your instance"
            description="Admin sign-in and where the Worker lives. Save the password: it is not shown again after setup."
            footer={
              <>
                {back(1)}
                <Button
                  variant="primary"
                  icon={<ArrowRightIcon />}
                  disabled={!adminUsername.trim() || adminPassword.length < 6 || !workerName.trim() || !adminPath.trim()}
                  onClick={() => setStep(3)}
                >
                  Continue
                </Button>
              </>
            }
          >
            <div>
              <Button icon={<ShuffleIcon />} onClick={handleGenerateRandom}>Generate secure values</Button>
            </div>
            <div className="grid items-start gap-4 md:grid-cols-2">
              <Input label="Admin username" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} />
              <SensitiveInput
                label="Admin password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                description="At least 6 characters."
                error={adminPassword && adminPassword.length < 6 ? { message: 'Too short', match: true } : undefined}
              />
              <Input
                label="Worker name"
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                description="Lowercase letters, numbers and dashes."
              />
              <Input
                label="Admin panel path"
                value={adminPath}
                onChange={(e) => setAdminPath(e.target.value)}
                description="A hard-to-guess path keeps the panel hidden."
              />
            </div>
            <div className="grid gap-1.5">
              <Text bold size="sm">Admin panel URL</Text>
              <Text variant="mono">{computedAdminUrl}</Text>
            </div>
          </StepCard>
        )}

        {step === 3 && (
          <StepCard
            title="Telegram alerts"
            description="Optional. Get a message when a service goes down or recovers. You can also add this later in the admin panel."
            footer={
              <>
                {back(2)}
                <Button variant="primary" icon={<ArrowRightIcon />} onClick={() => setStep(4)}>
                  {botToken && chatId ? 'Continue' : 'Skip for now'}
                </Button>
              </>
            }
          >
            <div className="grid items-start gap-4 md:grid-cols-2">
              <SensitiveInput label="Bot token" required={false} value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder="123456789:ABCdef…" />
              <Input label="Chat ID" required={false} value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="-100123456789" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button icon={<PaperPlaneTiltIcon />} loading={testingTelegram} disabled={!botToken || !chatId} onClick={handleTestTelegram}>
                Send test message
              </Button>
              {telegramStatus.message && (
                <Text variant={telegramStatus.success ? 'success' : 'error'} size="sm">
                  {telegramStatus.message.replace(/^[✓✗]\s*/, '')}
                </Text>
              )}
            </div>
          </StepCard>
        )}

        {step === 4 && (
          <StepCard
            title="Deploy"
            description="Creates a D1 database, uploads the Worker and turns on the 1-minute check schedule."
            footer={
              <>
                {back(3)}
                <Button variant="primary" icon={<RocketLaunchIcon />} loading={isDeploying} onClick={handleRunAutoDeploy}>
                  {deployLogs.some((l) => l.status === 'error') ? 'Try again' : 'Deploy MonitorFlare'}
                </Button>
              </>
            }
          >
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              <Text as="dt" variant="secondary">Account</Text>
              <Text as="dd">{accounts.find((a) => a.id === selectedAccountId)?.name}</Text>
              <Text as="dt" variant="secondary">Worker</Text>
              <Text as="dd" variant="mono">{computedWorkerBaseUrl}</Text>
              <Text as="dt" variant="secondary">Admin user</Text>
              <Text as="dd">{adminUsername}</Text>
              <Text as="dt" variant="secondary">Telegram</Text>
              <Text as="dd">{botToken && chatId ? 'Configured' : 'Not configured'}</Text>
            </dl>
            {deployLogs.length > 0 && (
              <div className="grid gap-2 rounded-lg bg-kumo-recessed px-4 py-3" aria-live="polite">
                {deployLogs.map((log) => (
                  <div key={log.msg} className="flex items-start gap-2">
                    <span className="flex h-lh items-center">
                      {log.status === 'success' ? (
                        <CheckCircleIcon size={16} weight="fill" className="text-kumo-success" />
                      ) : log.status === 'error' ? (
                        <XCircleIcon size={16} weight="fill" className="text-kumo-danger" />
                      ) : (
                        <CircleIcon size={16} className="animate-pulse text-kumo-subtle" />
                      )}
                    </span>
                    <Text size="sm" variant={log.status === 'error' ? 'error' : 'body'}>
                      {log.msg.replace(/^[✓✗🚀]\s*/u, '')}
                    </Text>
                  </div>
                ))}
                <div ref={logEnd} />
              </div>
            )}
          </StepCard>
        )}

        {step === 5 && deploymentResult && (
          <section className="grid gap-6">
            <div className="grid justify-items-center gap-1.5 text-center">
              <CheckCircleIcon size={40} weight="fill" className="text-kumo-success" />
              <Text variant="heading" size="lg" as="h2">MonitorFlare is live</Text>
              <Text variant="secondary">Save these details now. The password is not stored anywhere you can read it back.</Text>
            </div>

            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <Text variant="heading" as="h3">Your installation</Text>
                <Button size="sm" icon={copiedAll ? <CheckIcon /> : <CopyIcon />} onClick={copyAll}>
                  {copiedAll ? 'Copied' : 'Copy all details'}
                </Button>
              </div>
              <LayerCard>
                <LayerCard.Primary className="grid gap-4 px-5 py-4">
                  {[
                    ['Status page', deploymentResult.workerBaseUrl!],
                    ['Admin panel', deploymentResult.adminUrl!],
                    ['Admin username', adminUsername],
                  ].map(([label, value]) => (
                    <div key={label} className="grid gap-1.5">
                      <Text bold size="sm">{label}</Text>
                      <ClipboardText text={value} />
                    </div>
                  ))}
                  <div className="grid gap-1.5">
                    <Text bold size="sm">Admin password</Text>
                    <ClipboardText text={adminPassword} masked />
                  </div>
                </LayerCard.Primary>
              </LayerCard>
            </div>

            {deploymentResult.wranglerToml && (
              <div className="grid gap-3">
                <div className="grid gap-1">
                  <Text variant="heading" as="h3">
                    <span className="font-mono text-[0.9em]">wrangler.toml</span> for manual deploys
                  </Text>
                  <Text variant="secondary">Only needed if you later deploy from the repository with Wrangler.</Text>
                </div>
                <div className="relative">
                  <pre className="overflow-x-auto rounded-lg bg-kumo-recessed px-4 py-3 font-mono text-[13px]">{deploymentResult.wranglerToml}</pre>
                  <div className="absolute top-2 right-2">
                    <ClipboardText text="Copy" textToCopy={deploymentResult.wranglerToml} size="sm" />
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-center">
              <Button variant="primary" icon={<ArrowSquareOutIcon />} onClick={() => window.open(deploymentResult.adminUrl, '_blank', 'noreferrer')}>
                Open admin panel
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
