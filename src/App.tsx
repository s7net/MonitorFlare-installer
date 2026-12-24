import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Banner, Button, ClipboardText, Input, Loader, SensitiveInput, Select } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleIcon,
  CopyIcon,
  PaperPlaneTiltIcon,
  PulseIcon,
  ShuffleIcon,
  TranslateIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { CloudflareService, CloudflareAccount } from './services/cloudflare';
import { isFa, setLang, t } from './i18n';
import { generateRandomCredentials, generateWorkerName, hashPassword } from './utils/credentials';
import { isStrongPassword, passwordRules } from './utils/password-rules';

const STEPS = ['Cloudflare', 'Configuration', 'Telegram', 'Deploy', 'Done'];
// Successful log lines of a whole deployment; they fill the Deploy row of the wall.
const DEPLOY_STEPS = 8;

const PERMISSIONS = [
  ['D1', 'Edit'],
  ['Workers Scripts', 'Edit'],
  ['Account Settings', 'Read'],
];

/** The install as the panel's uptime wall: a row per step, green once done, with what was chosen in it. */
function InstallWall({ step, filled, values, address }: { step: number; filled: number; values: string[]; address: string }) {
  return (
    <div className="flex h-full flex-col gap-8 text-white">
      <ol className="flex min-h-0 flex-1 flex-col gap-5">
        {STEPS.map((label, y) => {
          const n = y + 1;
          const done = n < step || step === STEPS.length;
          const lit = done ? CELLS : n === step ? Math.round(filled * CELLS) : 0;
          return (
            <li key={label} aria-current={n === step ? 'step' : undefined} className="flex min-h-0 flex-1 flex-col gap-2">
              <span className="flex items-baseline justify-between gap-6">
                <span className={`text-sm font-medium transition-colors ${n <= step ? '' : 'text-white/40'}`}>{t(label)}</span>
                <bdi className="truncate text-xs text-white/60">{values[y]}</bdi>
              </span>
              <span aria-hidden className="flex min-h-3 flex-1 gap-1">
                {Array.from({ length: CELLS }, (_, x) => <span key={x} style={{ transitionDelay: `${x * 15}ms` }}
                  className={`flex-1 rounded-[2px] transition-colors duration-500 ${x < lit ? 'bg-[#0a9c63]' : n === step ? 'mf-current bg-white/25' : 'bg-white/10'}`} />)}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="grid gap-1">
        <span className="text-xs text-white/60">{t('Your status page address')}</span>
        <bdi dir="ltr" className="truncate text-xl font-medium rtl:text-right">{address}</bdi>
      </p>
    </div>
  );
}
const CELLS = 24;

/** One step: a large title, what it is for, its fields, and one main button. */
function StepForm({ title, description, onBack, onSubmit, children }: { title: string; description: ReactNode; onBack?: () => void; onSubmit?: () => void; children: ReactNode }) {
  return (
    <form className="mf-fade grid w-full max-w-lg gap-8" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit?.(); }}>
      <div className="grid gap-2">
        {onBack && (
          <button type="button" onClick={onBack}
            className="mb-4 flex w-fit cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-sm text-kumo-subtle hover:text-kumo-default focus-visible:outline-2 focus-visible:outline-offset-4">
            <ArrowLeftIcon size={16} className="rtl:rotate-180" />{t('Back')}
          </button>
        )}
        <h1 className="text-3xl">{title}</h1>
        <p className="text-sm text-kumo-subtle">{description}</p>
      </div>
      {children}
    </form>
  );
}

const MAIN_BUTTON = 'w-full justify-center';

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
        setTelegramStatus({ success: true, message: t('Test message sent.') });
      } else {
        setTelegramStatus({ success: false, message: t('The message was not sent. Check the bot token and chat ID.') });
      }
    } catch {
      setTelegramStatus({ success: false, message: t('Could not reach Telegram.') });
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
    if (!isStrongPassword(adminPassword, adminUsername.trim())) {
      setErrorMsg(t('The admin password does not meet the rules.'));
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

  // Each step starts at its top, also on a phone.
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const go = (to: number) => { setErrorMsg(''); setStep(to); };
  const accountName = accounts.find((a) => a.id === selectedAccountId)?.name ?? '';
  const telegramReady = Boolean(botToken && chatId);
  const configured = Boolean(adminUsername.trim() && isStrongPassword(adminPassword, adminUsername.trim()) && workerName.trim() && adminPath.trim());
  const deployed = Math.min(1, deployLogs.filter((l) => l.status === 'success').length / DEPLOY_STEPS);
  // The rest of the address is known once an account is chosen.
  const address = workersSubdomain.trim() ? `${activeWorkerName}.${workersSubdomain.trim()}.workers.dev` : activeWorkerName;
  const values = [
    accountName,
    step > 2 ? adminUsername : '',
    step > 3 ? (telegramReady ? t('Configured') : t('Not configured')) : '',
    step === 4 && isDeploying ? (isFa ? `${num(Math.round(deployed * 100))}٪` : `${Math.round(deployed * 100)}%`) : '',
    '',
  ];

  return (
    <div className="grid min-h-screen bg-kumo-base lg:grid-cols-[minmax(32rem,1fr)_1fr]">
      <div className="flex min-w-0 flex-col px-5 sm:px-10">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2.5">
            <PulseIcon size={22} className="shrink-0" />
            <span className="text-base font-semibold" dir="ltr">MonitorFlare</span>
            <span className="text-sm text-kumo-subtle">{isFa ? 'نصب‌کننده' : 'installer'}</span>
          </span>
          <Button variant="ghost" size="sm" icon={<TranslateIcon />} onClick={() => setLang(isFa ? 'en' : 'fa')}>
            {isFa ? 'English' : 'فارسی'}
          </Button>
        </header>

        {/* The wall has no room on a phone, so its rows become one line. */}
        <div className="grid gap-2 pt-2 lg:hidden">
          <div aria-hidden className="flex gap-1">
            {STEPS.map((label, i) => <span key={label} className={`h-1.5 flex-1 rounded-[2px] ${i + 1 < step || step === STEPS.length ? 'bg-[#0a9c63]' : i + 1 === step ? 'bg-kumo-contrast' : 'bg-kumo-fill'}`} />)}
          </div>
          <p className="text-xs text-kumo-subtle">{isFa ? `مرحله ${num(step)} از ${num(STEPS.length)}` : `Step ${step} of ${STEPS.length}`} · {t(STEPS[step - 1])}</p>
        </div>

        <main className="flex flex-1 flex-col items-center justify-center gap-6 pt-8 pb-16">
          {errorMsg && <div className="w-full max-w-lg"><Banner variant="error" icon={<WarningCircleIcon weight="fill" />} title={t('Something went wrong')} description={<bdi>{t(errorMsg)}</bdi>} /></div>}

          {step === 1 && (
            <StepForm key={1} title={t('Connect Cloudflare')} description={t('Create an API token, paste it here, and pick the account to deploy to.')}
              onSubmit={() => { if (!tokenVerified) handleVerifyToken(); else if (selectedAccountId && workersSubdomain) go(2); }}>
              {!tokenVerified && (
                <section className="grid gap-4 rounded-xl border border-kumo-line p-5">
                  <div className="grid gap-1">
                    <h2 className="text-sm font-medium">{t('A custom token with exactly these permissions.')}</h2>
                    <p className="text-[13px] text-kumo-subtle">{t('In Cloudflare: Create token, then Custom token. Under Account resources choose the account to deploy to.')}</p>
                  </div>
                  {/* In Cloudflare's own words and order, as they are picked there. */}
                  <ul dir="ltr" className="grid divide-y divide-kumo-line border-y border-kumo-line text-sm">
                    {PERMISSIONS.map(([name, access]) => (
                      <li key={name} className="grid grid-cols-[5rem_1fr_auto] gap-3 py-2.5">
                        <span className="text-kumo-subtle">Account</span><span className="font-medium">{name}</span><span>{access}</span>
                      </li>
                    ))}
                  </ul>
                  <Button type="button" className={MAIN_BUTTON} icon={<ArrowSquareOutIcon />} onClick={() => window.open(cloudflareTokenUrl, '_blank', 'noreferrer')}>
                    {t('Open Cloudflare API tokens')}
                  </Button>
                </section>
              )}
              <div className="grid gap-5">
                <div className="ltr-field">
                  <SensitiveInput
                    label={t('API token')}
                    size="lg"
                    value={apiToken}
                    onChange={(e) => {
                      setApiToken(e.target.value);
                      setTokenVerified(false);
                    }}
                    placeholder="cfut_…"
                    description={t('Sent through the installer\'s Cloudflare API proxy, then kept as a Worker secret for future updates.')}
                  />
                </div>
                {tokenVerified && accounts.length > 0 && (
                  <>
                    <Select
                      label={t('Account')}
                      size="lg"
                      value={selectedAccountId}
                      onValueChange={(v) => v && handleAccountChange(v as string)}
                      items={Object.fromEntries(accounts.map((a) => [a.id, a.name]))}
                    />
                    <p role="status" className="flex items-center gap-2 text-sm">
                      {isFetchingSubdomain ? <><Loader size="sm" />{t('Detecting…')}</>
                        : workersSubdomain ? <><CheckCircleIcon size={18} weight="fill" className="shrink-0 text-[#0a9c63]" /><bdi dir="ltr">{workersSubdomain}.workers.dev</bdi></>
                        : <><XCircleIcon size={18} weight="fill" className="shrink-0 text-kumo-danger" />{t('workers.dev subdomain')}: {t('Not available for this account')}</>}
                    </p>
                  </>
                )}
                <Button type="submit" size="lg" variant="primary" className={MAIN_BUTTON} loading={isVerifyingToken}
                  disabled={tokenVerified ? !selectedAccountId || !workersSubdomain || isFetchingSubdomain : !apiToken.trim()}>
                  {tokenVerified ? t('Continue') : t('Verify token')}
                </Button>
              </div>
            </StepForm>
          )}

          {step === 2 && (
            <StepForm key={2} title={t('Configure your instance')} onBack={() => go(1)}
              description={t('Admin sign-in and where the Worker lives. Save the password: it is not shown again after setup.')}
              onSubmit={() => { if (configured) go(3); }}>
              <div className="grid gap-5">
                <Button type="button" className="w-fit" icon={<ShuffleIcon />} onClick={handleGenerateRandom}>{t('Generate secure values')}</Button>
                <div className="grid items-start gap-5 sm:grid-cols-2">
                  <div className="ltr-field"><Input label={t('Admin username')} size="lg" autoComplete="username" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} /></div>
                  <div className="ltr-field">
                    <SensitiveInput
                      label={t('Admin password')}
                      size="lg"
                      autoComplete="new-password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      maxLength={200}
                      aria-describedby="password-rules"
                    />
                  </div>
                  <ul id="password-rules" className="grid gap-1.5 text-[13px] sm:col-span-2">
                    {passwordRules(adminPassword, adminUsername.trim()).map((r) => {
                      const ok = r.ok && adminPassword;
                      return (
                        <li key={r.text} className={`flex items-center gap-2 ${ok ? 'text-kumo-success' : 'text-kumo-subtle'}`}>
                          {ok ? <CheckCircleIcon size={16} weight="fill" className="shrink-0" /> : <CircleIcon size={16} className="shrink-0" />}
                          {t(r.text)}<span className="sr-only">{ok ? t('Done') : t('Not yet')}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="ltr-field"><Input
                    label={t('Worker name')}
                    size="lg"
                    value={workerName}
                    onChange={(e) => setWorkerName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    description={t('Lowercase letters, numbers and dashes.')}
                  /></div>
                  <div className="ltr-field"><Input
                    label={t('Admin panel path')}
                    size="lg"
                    value={adminPath}
                    onChange={(e) => setAdminPath(e.target.value)}
                    description={t('A hard-to-guess path keeps the panel hidden.')}
                  /></div>
                </div>
                <div className="grid gap-1 border-t border-kumo-line pt-5">
                  <span className="text-[13px] text-kumo-subtle">{t('Admin panel URL')}</span>
                  <bdi dir="ltr" className="text-sm break-all rtl:text-right">{computedAdminUrl}</bdi>
                </div>
                <Button type="submit" size="lg" variant="primary" className={MAIN_BUTTON} disabled={!configured}>{t('Continue')}</Button>
              </div>
            </StepForm>
          )}

          {step === 3 && (
            <StepForm key={3} title={t('Telegram alerts')} onBack={() => go(2)} onSubmit={() => go(4)}
              description={t('Optional. Get a message when a service goes down or recovers. You can also add this later in the admin panel.')}>
              <div className="grid gap-5">
                <div className="ltr-field"><SensitiveInput label={t('Bot token')} size="lg" required={false} value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder="123456789:ABCdef…" /></div>
                <div className="ltr-field"><Input label={t('Chat ID')} size="lg" required={false} value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="-100123456789" /></div>
                {telegramReady && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" icon={<PaperPlaneTiltIcon />} loading={testingTelegram} onClick={handleTestTelegram}>{t('Send test message')}</Button>
                    <p role="status" className={`text-sm ${telegramStatus.success ? 'text-kumo-success' : 'text-kumo-danger'}`}>{telegramStatus.message}</p>
                  </div>
                )}
                <Button type="submit" size="lg" variant={telegramReady ? 'primary' : 'secondary'} className={MAIN_BUTTON}>
                  {telegramReady ? t('Continue') : t('Skip for now')}
                </Button>
              </div>
            </StepForm>
          )}

          {step === 4 && (
            <StepForm key={4} title={t('Ready to deploy')} onBack={isDeploying ? undefined : () => go(3)} onSubmit={() => { if (!isDeploying) handleRunAutoDeploy(); }}
              description={t('Creates a D1 database, uploads the Worker and turns on the 1-minute check schedule.')}>
              <dl className="grid divide-y divide-kumo-line border-y border-kumo-line text-sm">
                {[[t('Account'), accountName], [t('Address'), address], [t('Admin user'), adminUsername], [t('Telegram'), telegramReady ? t('Configured') : t('Not configured')]].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-6 py-3">
                    <dt className="shrink-0 text-kumo-subtle">{label}</dt>
                    <dd className="min-w-0 break-words"><bdi>{value}</bdi></dd>
                  </div>
                ))}
              </dl>
              {deployLogs.length > 0 && (
                <ul className="grid gap-2.5 text-sm" aria-live="polite">
                  {deployLogs.map((log) => (
                    <li key={log.msg} className={`flex items-start gap-2.5 ${log.status === 'error' ? 'text-kumo-danger' : log.status === 'success' ? 'text-kumo-subtle' : 'font-medium'}`}>
                      <span className="flex h-lh shrink-0 items-center">
                        {log.status === 'success' ? <CheckCircleIcon size={18} weight="fill" className="text-[#0a9c63]" />
                          : log.status === 'error' ? <XCircleIcon size={18} weight="fill" />
                          : <Loader size="sm" />}
                      </span>
                      <bdi className="min-w-0 break-words">{log.msg.replace(/^[✓✗🚀]\s*/u, '')}</bdi>
                    </li>
                  ))}
                </ul>
              )}
              <Button type="submit" size="lg" variant="primary" className={MAIN_BUTTON} loading={isDeploying}>
                {deployLogs.some((l) => l.status === 'error') ? t('Try again') : t('Deploy MonitorFlare')}
              </Button>
            </StepForm>
          )}

          {step === 5 && deploymentResult && (
            <StepForm key={5} title={t('MonitorFlare is live')} description={t('Save these details now. The password is not stored anywhere you can read it back.')}
              onSubmit={() => window.open(deploymentResult.adminUrl, '_blank', 'noreferrer')}>
              <div className="grid gap-5">
                {[
                  ['Status page', deploymentResult.workerBaseUrl!],
                  ['Admin panel', deploymentResult.adminUrl!],
                  ['Admin username', adminUsername],
                  ['Admin password', adminPassword],
                ].map(([label, value]) => (
                  // contain: a long address must not widen the page.
                  <div key={label} className="grid min-w-0 gap-1.5 [contain:inline-size]">
                    <span className="text-sm font-medium">{t(label)}</span>
                    <div dir="ltr" className="grid min-w-0 grid-cols-[minmax(0,1fr)] [&_*]:min-w-0"><ClipboardText text={value} masked={label === 'Admin password'} /></div>
                  </div>
                ))}
              </div>
              <div className="grid gap-3">
                <Button type="submit" size="lg" variant="primary" className={MAIN_BUTTON} icon={<ArrowSquareOutIcon />}>{t('Open admin panel')}</Button>
                <Button type="button" size="lg" className={MAIN_BUTTON} icon={copiedAll ? <CheckIcon /> : <CopyIcon />} onClick={copyAll}>
                  {copiedAll ? t('Copied') : t('Copy all details')}
                </Button>
              </div>
              {deploymentResult.wranglerToml && (
                <details className="border-t border-kumo-line pt-5">
                  <summary className="cursor-pointer text-sm font-medium"><bdi dir="ltr">wrangler.toml</bdi> {t('for manual deploys')}</summary>
                  <div className="mt-3 grid min-w-0 gap-3 [contain:inline-size]">
                    <p className="text-[13px] text-kumo-subtle">{t('Only needed if you later deploy from the repository with Wrangler.')}</p>
                    <pre dir="ltr" className="overflow-x-auto rounded-lg border border-kumo-line bg-kumo-fill/40 p-4 font-mono text-[13px]">{deploymentResult.wranglerToml}</pre>
                    <div dir="ltr"><ClipboardText text={t('Copy')} textToCopy={deploymentResult.wranglerToml} size="sm" /></div>
                  </div>
                </details>
              )}
            </StepForm>
          )}
        </main>
      </div>
      <aside className="sticky top-0 h-screen bg-[#0a0a0a] p-10 max-lg:hidden">
        <InstallWall step={step} filled={step === 4 ? deployed : 0} values={values} address={address} />
      </aside>
    </div>
  );
}
