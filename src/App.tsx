import { useRef, useState, type ReactNode } from 'react';
import { Badge, Banner, Button, ClipboardText, Input, Loader, SensitiveInput, Select, Table, Text } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleIcon,
  CopyIcon,
  PaperPlaneTiltIcon,
  RocketLaunchIcon,
  ShuffleIcon,
  TranslateIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { CloudflareService, CloudflareAccount } from './services/cloudflare';
import { isFa, setLang, t } from './i18n';
import { generateRandomCredentials, generateWorkerName, hashPassword } from './utils/credentials';

const STEPS = ['Cloudflare', 'Configuration', 'Telegram', 'Deploy', 'Done'];

const PERMISSIONS = [
  ['Account', 'D1', 'Edit'],
  ['Account', 'Workers Scripts', 'Edit'],
  ['Account', 'Account Settings', 'Read'],
];

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-1 overflow-x-auto">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        return (
          <li key={label} className="flex shrink-0 items-center gap-1">
            {i > 0 && <span className="h-px w-4 bg-kumo-line sm:w-6" aria-hidden />}
            <span aria-current={state === 'current' ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-full px-2.5 py-1 text-[13px] ${state === 'current' ? 'bg-kumo-fill font-medium text-kumo-default' : 'text-kumo-subtle'}`}>
              <span className={`grid size-5 place-items-center rounded-full text-[11px] tabular-nums ${
                state === 'done' ? 'bg-kumo-success/15 text-kumo-success' : state === 'current' ? 'bg-kumo-contrast text-kumo-base' : 'border border-kumo-line'}`}>
                {state === 'done' ? <CheckIcon size={11} weight="bold" /> : num(n)}
              </span>
              {t(label)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// A Vercel-style settings card: heading, settings rows, and a footer bar for the actions.
function StepCard({ title, description, children, footer }: { title: string; description: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-kumo-line bg-kumo-base">
      <div className="grid gap-1 px-6 pt-6">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-kumo-subtle">{description}</p>
      </div>
      <div className="grid px-6 pb-2 pt-2">{children}</div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-kumo-line bg-kumo-elevated px-6 py-3">{footer}</div>
    </section>
  );
}

// One settings row: what it is on one side, its fields on the other.
function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-4 border-t border-kumo-line py-6 first:border-t-0 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-8">
      <div className="grid content-start gap-1">
        <h3 className="text-sm font-medium">{title}</h3>
        {hint && <p className="text-[13px] leading-5 text-kumo-subtle">{hint}</p>}
      </div>
      <div className="grid min-w-0 content-start gap-4">{children}</div>
    </div>
  );
}

const num = (n: number) => isFa ? n.toLocaleString('fa-IR') : String(n);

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
      setErrorMsg(err.message || t('Could not get workers.dev subdomain'));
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
        setErrorMsg(t('Invalid Cloudflare API Token. Please check your token permissions.'));
      }
    } catch (err: any) {
      setTokenVerified(false);
      setErrorMsg(err.message || t('Connection error to Cloudflare API'));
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
      setErrorMsg(t('Cloudflare API Token and Account are required.'));
      return;
    }
    if (!workersSubdomain.trim()) {
      setErrorMsg(t('workers.dev subdomain is unknown. Re-select the account or check token permissions.'));
      return;
    }
    if (!adminPassword || adminPassword.length < 6) {
      setErrorMsg(t('Admin password must be at least 6 characters.'));
      return;
    }

    setIsDeploying(true);
    setErrorMsg('');
    setDeployLogs([]);

    const addLog = (msg: string, status: 'pending' | 'success' | 'error') => {
      // A new line ends whatever step was still running, so only the current step spins.
      setDeployLogs(prev => [...prev.filter(l => l.msg !== msg && l.status !== 'pending'), { msg, status }]);
    };

    try {
      // 1. Provision Cloudflare D1 Database
      const dbName = d1DatabaseName.trim() || 'monitorflare';
      addLog(isFa ? `ساخت پایگاه داده D1 (${dbName})…` : `Provisioning Cloudflare D1 Database ("${dbName}")...`, 'pending');
      const prevDb = createdDbRef.current?.accountId === selectedAccountId ? createdDbRef.current : null;
      const { uuid: dbUuid, name: createdDbName } = prevDb ?? await CloudflareService.createD1Database(apiToken.trim(), selectedAccountId, dbName);
      createdDbRef.current = { accountId: selectedAccountId, uuid: dbUuid, name: createdDbName };
      addLog(isFa ? `پایگاه داده D1 ساخته شد (${createdDbName})` : `✓ Cloudflare D1 Database Provisioned ("${createdDbName}", ID: ${dbUuid.slice(0, 8)}...)`, 'success');

      // 2. Apply All D1 Migrations
      addLog(isFa ? 'ساخت جدول‌های پایگاه داده…' : 'Applying D1 Table Schemas (0000 - 0004)...', 'pending');
      await CloudflareService.applyAllMigrations(apiToken.trim(), selectedAccountId, dbUuid);
      addLog(isFa ? 'جدول‌های پایگاه داده ساخته شدند' : '✓ D1 Database Schemas & Migrations Created Successfully', 'success');

      // 3. Hash Admin Password & Seed Initial Settings
      addLog(isFa ? 'رمزنگاری رمز مدیر…' : 'Hashing Admin Password with Web Crypto SHA-256...', 'pending');
      const pwdHash = await hashPassword(adminPassword);

      addLog(isFa ? 'ذخیره حساب مدیر و تنظیمات…' : 'Seeding Master Admin & System Settings into D1...', 'pending');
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
      addLog(isFa ? 'حساب مدیر و تنظیمات ذخیره شد' : '✓ Admin Security Credentials & Settings Saved to D1', 'success');

      // 4. Fetch Pre-compiled Worker Code & Upload to Cloudflare Workers API
      addLog(isFa ? 'دریافت کد Worker…' : `Fetching pre-compiled MonitorFlare Worker code...`, 'pending');
      const bundleRes = await fetch('/worker-bundle.js', { cache: 'no-store' });
      if (!bundleRes.ok) {
        throw new Error('Failed to load pre-compiled MonitorFlare Worker code from installer.');
      }
      const workerCode = await bundleRes.text();

      addLog(isFa ? `بارگذاری Worker ‏${activeWorkerName}…` : `Deploying Worker script "${activeWorkerName}" to Cloudflare Workers...`, 'pending');
      await CloudflareService.deployWorkerScript(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName,
        dbUuid,
        workerCode
      );
      addLog(isFa ? `Worker ‏${activeWorkerName} بارگذاری شد` : `✓ Cloudflare Worker "${activeWorkerName}" Uploaded & Deployed!`, 'success');

      // 5. Enable workers.dev Subdomain Route
      addLog(isFa ? 'روشن کردن نشانی workers.dev…' : `Enabling workers.dev subdomain route (${computedWorkerBaseUrl})...`, 'pending');
      await CloudflareService.enableWorkerSubdomain(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName
      );
      addLog(isFa ? 'نشانی workers.dev روشن شد' : `✓ Route Enabled: ${computedWorkerBaseUrl}`, 'success');

      // 6. Enable 1-Minute Cron Trigger Monitoring
      addLog(isFa ? 'تنظیم چک هر دقیقه…' : 'Configuring 1-minute Cron Trigger monitoring (* * * * *)...', 'pending');
      await CloudflareService.enableWorkerCronTriggers(
        apiToken.trim(),
        selectedAccountId,
        activeWorkerName
      );
      addLog(isFa ? 'چک هر دقیقه روشن شد' : '✓ 1-Minute Health Check Cron Trigger Activated', 'success');

      // 7. Wait for Cloudflare Edge Network Propagation (30s Polling)
      addLog(isFa ? 'منتظر در دسترس شدن نشانی در شبکه Cloudflare (معمولاً ۱۵ تا ۳۰ ثانیه)…' : 'Waiting for Cloudflare Edge network route to propagate (usually ~15-30s)...', 'pending');
      const isReady = await CloudflareService.waitForWorkerEdgePropagation(
        computedWorkerBaseUrl,
        (progressMsg) => addLog(isFa ? `منتظر در دسترس شدن نشانی در شبکه Cloudflare… (${progressMsg.match(/\d+\/\d+/)?.[0] ?? ''})` : progressMsg, 'pending'),
        12,
        3000
      );

      if (isReady) {
        addLog(isFa ? 'Worker در دسترس است' : '✓ Cloudflare Worker is 100% LIVE and active on Edge network!', 'success');
      } else {
        addLog(isFa ? 'نصب تمام شد؛ نشانی چند لحظه دیگر در دسترس می‌شود' : '✓ Provisioning complete! Route is propagating on Cloudflare Edge.', 'success');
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

      addLog(isFa ? 'نصب کامل شد' : '🚀 100% Automated Deployment & Launch Complete!', 'success');
      setApiToken('');
      setTokenVerified(false);
      setStep(5);
    } catch (err: any) {
      setErrorMsg(err.message || t('Auto-deployment encountered an error'));
      addLog((isFa ? 'نصب ناموفق بود: ' : '✗ Deployment Failed: ') + (err.message || 'Error'), 'error');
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
    <Button variant="ghost" icon={<ArrowLeftIcon className="rtl:-scale-x-100" />} onClick={() => setStep(to)} disabled={isDeploying}>
      {t('Back')}
    </Button>
  );
  const next = <ArrowRightIcon className="rtl:-scale-x-100" />;
  const ltr = 'font-mono text-[13px]';

  return (
    <div className="min-h-screen bg-kumo-canvas">
      <header className="border-b border-kumo-line bg-kumo-base">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="mf-beat size-2.5 rounded-full bg-kumo-success" aria-hidden />
            <span className="font-semibold" dir="ltr">MonitorFlare</span>
            <span className="text-sm text-kumo-subtle">{isFa ? 'نصب‌کننده' : 'installer'}</span>
          </div>
          <Button variant="ghost" size="sm" icon={<TranslateIcon />} onClick={() => setLang(isFa ? 'en' : 'fa')}>
            {isFa ? 'English' : 'فارسی'}
          </Button>
        </div>
        <div className="mx-auto max-w-4xl px-4 pb-3"><Stepper step={step} /></div>
      </header>

      <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
        {errorMsg && <Banner variant="error" icon={<WarningCircleIcon weight="fill" />} title={t('Something went wrong')} description={errorMsg} />}

        {step === 1 && (
          <StepCard
            title={t('Connect Cloudflare')}
            description={t('Create an API token, paste it here, and pick the account to deploy to.')}
            footer={
              <>
                <span className="text-[13px] text-kumo-subtle">{t('Deploys to your Cloudflare account from this browser.')}</span>
                <Button variant="primary" icon={next} disabled={!tokenVerified || !selectedAccountId || !workersSubdomain} onClick={() => setStep(2)}>
                  {t('Continue')}
                </Button>
              </>
            }
          >
            <Row title={t('Create a token')} hint={t('A custom token with exactly these permissions.')}>
              <div className="overflow-hidden rounded-lg border border-kumo-line">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>{t('Scope')}</Table.Head>
                      <Table.Head>{t('Permission')}</Table.Head>
                      <Table.Head>{t('Access')}</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {PERMISSIONS.map(([scope, perm, access]) => (
                      <Table.Row key={perm}>
                        <Table.Cell>{scope}</Table.Cell>
                        <Table.Cell>{perm}</Table.Cell>
                        <Table.Cell><Badge variant={access === 'Edit' ? 'orange' : 'neutral'}>{t(access)}</Badge></Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </div>
              <Text variant="secondary" size="sm">
                {t('In Cloudflare: Create token, then Custom token. Under Account resources choose the account to deploy to.')}
              </Text>
              <div>
                <Button icon={<ArrowSquareOutIcon />} onClick={() => window.open(cloudflareTokenUrl, '_blank', 'noreferrer')}>
                  {t('Open Cloudflare API tokens')}
                </Button>
              </div>
            </Row>

            <Row title={t('Paste the token')} hint={t('Sent through the installer\'s Cloudflare API proxy, then kept as a Worker secret for future updates.')}>
              <div className="flex flex-wrap items-end gap-2">
                <div className="ltr-field min-w-56 flex-1">
                  <SensitiveInput
                    label={t('API token')}
                    value={apiToken}
                    onChange={(e) => {
                      setApiToken(e.target.value);
                      setTokenVerified(false);
                    }}
                    placeholder="cfut_…"
                  />
                </div>
                <Button variant={tokenVerified ? 'secondary' : 'primary'} icon={tokenVerified ? <CheckIcon /> : undefined} loading={isVerifyingToken} disabled={!apiToken.trim()} onClick={handleVerifyToken}>
                  {tokenVerified ? t('Verified') : t('Verify token')}
                </Button>
              </div>
              {tokenVerified && accounts.length > 0 && (
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <Select
                    label={t('Account')}
                    value={selectedAccountId}
                    onValueChange={(v) => v && handleAccountChange(v as string)}
                    items={Object.fromEntries(accounts.map((a) => [a.id, a.name]))}
                  />
                  <div className="grid gap-1.5">
                    <Text bold size="sm">{t('workers.dev subdomain')}</Text>
                    {isFetchingSubdomain ? (
                      <div className="flex h-9 items-center gap-2"><Loader size="sm" /><Text variant="secondary">{t('Detecting…')}</Text></div>
                    ) : workersSubdomain ? (
                      <div className="flex h-9 items-center" dir="ltr"><span className={ltr}>{workersSubdomain}.workers.dev</span></div>
                    ) : (
                      <div className="flex h-9 items-center"><Text variant="error" size="sm">{t('Not available for this account')}</Text></div>
                    )}
                  </div>
                </div>
              )}
            </Row>
          </StepCard>
        )}

        {step === 2 && (
          <StepCard
            title={t('Configure your instance')}
            description={t('Admin sign-in and where the Worker lives. Save the password: it is not shown again after setup.')}
            footer={
              <>
                {back(1)}
                <div className="flex flex-wrap gap-2">
                  <Button icon={<ShuffleIcon />} onClick={handleGenerateRandom}>{t('Generate secure values')}</Button>
                  <Button
                    variant="primary"
                    icon={next}
                    disabled={!adminUsername.trim() || adminPassword.length < 6 || !workerName.trim() || !adminPath.trim()}
                    onClick={() => setStep(3)}
                  >
                    {t('Continue')}
                  </Button>
                </div>
              </>
            }
          >
            <Row title={t('Admin sign-in')} hint={t('Used to sign in to the admin panel.')}>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="ltr-field"><Input label={t('Admin username')} value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} /></div>
                <div className="ltr-field">
                  <SensitiveInput
                    label={t('Admin password')}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    description={t('At least 6 characters.')}
                    error={adminPassword && adminPassword.length < 6 ? { message: t('Too short'), match: true } : undefined}
                  />
                </div>
              </div>
            </Row>
            <Row title={t('Location')} hint={t('Where the Worker and its panel live.')}>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="ltr-field"><Input
                  label={t('Worker name')}
                 
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  description={t('Lowercase letters, numbers and dashes.')}
                /></div>
                <div className="ltr-field"><Input
                  label={t('Admin panel path')}
                 
                  value={adminPath}
                  onChange={(e) => setAdminPath(e.target.value)}
                  description={t('A hard-to-guess path keeps the panel hidden.')}
                /></div>
              </div>
              <div className="grid gap-1.5 rounded-lg bg-kumo-recessed px-3 py-2.5">
                <Text variant="secondary" size="xs">{t('Admin panel URL')}</Text>
                <bdi className={`${ltr} break-all`}>{computedAdminUrl}</bdi>
              </div>
            </Row>
          </StepCard>
        )}

        {step === 3 && (
          <StepCard
            title={t('Telegram alerts')}
            description={t('Optional. Get a message when a service goes down or recovers. You can also add this later in the admin panel.')}
            footer={
              <>
                {back(2)}
                <Button variant="primary" icon={next} onClick={() => setStep(4)}>
                  {botToken && chatId ? t('Continue') : t('Skip for now')}
                </Button>
              </>
            }
          >
            <Row title={t('Bot')} hint={t('The bot that sends alerts, and the chat it sends them to.')}>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="ltr-field"><SensitiveInput label={t('Bot token')} required={false} value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder="123456789:ABCdef…" /></div>
                <div className="ltr-field"><Input label={t('Chat ID')} required={false} value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="-100123456789" /></div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button icon={<PaperPlaneTiltIcon />} loading={testingTelegram} disabled={!botToken || !chatId} onClick={handleTestTelegram}>
                  {t('Send test message')}
                </Button>
                {telegramStatus.message && (
                  <Text variant={telegramStatus.success ? 'success' : 'error'} size="sm">
                    {telegramStatus.message.replace(/^[✓✗]\s*/, '')}
                  </Text>
                )}
              </div>
            </Row>
          </StepCard>
        )}

        {step === 4 && (
          <StepCard
            title={t('Deploy')}
            description={t('Creates a D1 database, uploads the Worker and turns on the 1-minute check schedule.')}
            footer={
              <>
                {back(3)}
                <Button variant="primary" icon={<RocketLaunchIcon />} loading={isDeploying} onClick={handleRunAutoDeploy}>
                  {deployLogs.some((l) => l.status === 'error') ? t('Try again') : t('Deploy MonitorFlare')}
                </Button>
              </>
            }
          >
            <Row title={t('Summary')} hint={t('What will be created.')}>
              <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="text-kumo-subtle">{t('Account')}</dt>
                <dd>{accounts.find((a) => a.id === selectedAccountId)?.name}</dd>
                <dt className="text-kumo-subtle">{t('Worker')}</dt>
                <dd><bdi className={`${ltr} break-all`}>{computedWorkerBaseUrl}</bdi></dd>
                <dt className="text-kumo-subtle">{t('Admin user')}</dt>
                <dd><bdi>{adminUsername}</bdi></dd>
                <dt className="text-kumo-subtle">{t('Telegram')}</dt>
                <dd>{botToken && chatId ? t('Configured') : t('Not configured')}</dd>
              </dl>
            </Row>
            {deployLogs.length > 0 && (
              <Row title={t('Progress')}>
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
              </Row>
            )}
          </StepCard>
        )}

        {step === 5 && deploymentResult && (
          <section className="grid gap-6">
            <div className="grid justify-items-center gap-2 py-4 text-center">
              <span className="mf-beat size-3 rounded-full bg-kumo-success" aria-hidden />
              <h2 className="text-2xl font-semibold">{t('MonitorFlare is live')}</h2>
              <p className="max-w-md text-sm text-kumo-subtle">{t('Save these details now. The password is not stored anywhere you can read it back.')}</p>
            </div>

            <section className="overflow-hidden rounded-xl border border-kumo-line bg-kumo-base">
              <div className="flex items-center justify-between gap-2 px-6 pt-5">
                <h3 className="font-medium">{t('Your installation')}</h3>
                <Button size="sm" icon={copiedAll ? <CheckIcon /> : <CopyIcon />} onClick={copyAll}>
                  {copiedAll ? t('Copied') : t('Copy all details')}
                </Button>
              </div>
              <div className="grid px-6 pb-2">
                {[
                  ['Status page', deploymentResult.workerBaseUrl!],
                  ['Admin panel', deploymentResult.adminUrl!],
                  ['Admin username', adminUsername],
                ].map(([label, value]) => (
                  <Row key={label} title={t(label)}><div dir="ltr"><ClipboardText text={value} /></div></Row>
                ))}
                <Row title={t('Admin password')}><div dir="ltr"><ClipboardText text={adminPassword} masked /></div></Row>
              </div>
              <div className="flex justify-end border-t border-kumo-line bg-kumo-elevated px-6 py-3">
                <Button variant="primary" icon={<ArrowSquareOutIcon />} onClick={() => window.open(deploymentResult.adminUrl, '_blank', 'noreferrer')}>
                  {t('Open admin panel')}
                </Button>
              </div>
            </section>

            {deploymentResult.wranglerToml && (
              <div className="grid gap-3">
                <div className="grid gap-1">
                  <h3 className="font-medium">
                    <span className="font-mono text-[0.9em]" dir="ltr">wrangler.toml</span> {t('for manual deploys')}
                  </h3>
                  <p className="text-sm text-kumo-subtle">{t('Only needed if you later deploy from the repository with Wrangler.')}</p>
                </div>
                <div className="relative" dir="ltr">
                  <pre className="overflow-x-auto rounded-lg bg-kumo-recessed px-4 py-3 font-mono text-[13px]">{deploymentResult.wranglerToml}</pre>
                  <div className="absolute top-2 right-2">
                    <ClipboardText text={t('Copy')} textToCopy={deploymentResult.wranglerToml} size="sm" />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
