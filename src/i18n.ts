// Persian by default, like the app it installs; English is one click away.
export type Lang = 'fa' | 'en';
export const lang: Lang = localStorage.getItem('mf-installer-lang') === 'en' ? 'en' : 'fa';
export const isFa = lang === 'fa';
export const setLang = (next: Lang) => { localStorage.setItem('mf-installer-lang', next); location.reload(); };

document.documentElement.lang = lang;
document.documentElement.dir = isFa ? 'rtl' : 'ltr';

const FA: Record<string, string> = {
  'MonitorFlare installer': 'نصب‌کننده MonitorFlare',
  'Cloudflare': 'Cloudflare', 'Configuration': 'پیکربندی', 'Telegram': 'تلگرام', 'Deploy': 'نصب', 'Done': 'پایان',
  'Something went wrong': 'مشکلی پیش آمد',
  'Connect Cloudflare': 'اتصال به Cloudflare',
  'Create an API token, paste it here, and pick the account to deploy to.': 'یک توکن API بسازید، اینجا بگذارید و حسابی را که روی آن نصب می‌شود انتخاب کنید.',
  'Continue': 'ادامه', 'Back': 'بازگشت',
  'A custom token with exactly these permissions.': 'یک توکن سفارشی دقیقاً با همین دسترسی‌ها.',
  'In Cloudflare: Create token, then Custom token. Under Account resources choose the account to deploy to.':
    'در Cloudflare: Create token و سپس Custom token. در Account resources حسابی را که می‌خواهید انتخاب کنید.',
  'Open Cloudflare API tokens': 'باز کردن توکن‌های API در Cloudflare',
  'Sent through the installer\'s Cloudflare API proxy, then kept as a Worker secret for future updates.':
    'از طریق پراکسی API نصب‌کننده فرستاده می‌شود و برای به‌روزرسانی‌های بعدی به‌صورت secret در Worker می‌ماند.',
  'API token': 'توکن API', 'Verify token': 'بررسی توکن',
  'Account': 'حساب', 'workers.dev subdomain': 'زیردامنه workers.dev', 'Detecting…': 'در حال تشخیص…',
  'Not available for this account': 'برای این حساب در دسترس نیست',
  'Configure your instance': 'پیکربندی نصب',
  'Admin sign-in and where the Worker lives. Save the password: it is not shown again after setup.':
    'ورود مدیر و محل Worker. رمز را ذخیره کنید؛ بعد از نصب دوباره نشان داده نمی‌شود.',
  'Generate secure values': 'ساخت مقادیر امن',
  'Admin username': 'نام کاربری مدیر', 'Admin password': 'رمز مدیر',
  'At least 10 characters': 'حداقل ۱۰ کاراکتر',
  'Lowercase and uppercase English letters': 'حرف کوچک و بزرگ انگلیسی',
  'A digit': 'عدد',
  'A symbol, such as ! or #': 'نماد، مثل ! یا #',
  'Not the username, and not a few characters repeated': 'بدون نام کاربری و بدون تکرار چند کاراکتر',
  'Not yet': 'هنوز نه',
  'Worker name': 'نام Worker', 'Lowercase letters, numbers and dashes.': 'حروف کوچک انگلیسی، عدد و خط تیره.',
  'Admin panel path': 'مسیر پنل مدیریت', 'A hard-to-guess path keeps the panel hidden.': 'مسیری که حدس زدنش سخت باشد پنل را پنهان نگه می‌دارد.',
  'Admin panel URL': 'نشانی پنل مدیریت',
  'Telegram alerts': 'هشدار تلگرام',
  'Optional. Get a message when a service goes down or recovers. You can also add this later in the admin panel.':
    'اختیاری. وقتی سرویسی قطع یا وصل شد پیام بگیرید. بعداً هم از پنل مدیریت می‌شود اضافه‌اش کرد.',
  'Skip for now': 'فعلاً رد شو',
  'Bot token': 'توکن ربات', 'Chat ID': 'شناسه گفت‌وگو', 'Send test message': 'ارسال پیام آزمایشی',
  'Creates a D1 database, uploads the Worker and turns on the 1-minute check schedule.':
    'یک پایگاه داده D1 می‌سازد، Worker را بارگذاری می‌کند و چک هر دقیقه را روشن می‌کند.',
  'Try again': 'تلاش دوباره', 'Deploy MonitorFlare': 'نصب MonitorFlare',
  'Admin user': 'کاربر مدیر', 'Configured': 'تنظیم شده', 'Not configured': 'تنظیم نشده',
  'MonitorFlare is live': 'MonitorFlare راه افتاد',
  'Save these details now. The password is not stored anywhere you can read it back.':
    'این اطلاعات را همین حالا ذخیره کنید. رمز جایی نگه داشته نمی‌شود که بعداً بتوانید ببینید.',
  'Copied': 'کپی شد', 'Copy all details': 'کپی همه اطلاعات',
  'Status page': 'صفحه وضعیت', 'Admin panel': 'پنل مدیریت',
  'for manual deploys': 'برای نصب دستی',
  'Only needed if you later deploy from the repository with Wrangler.': 'فقط اگر بعداً از مخزن با Wrangler نصب کنید لازم است.',
  'Copy': 'کپی', 'Open admin panel': 'باز کردن پنل مدیریت',
  'Invalid Cloudflare API Token. Please check your token permissions.': 'توکن API نامعتبر است. دسترسی‌های توکن را بررسی کنید.',
  'Connection error to Cloudflare API': 'اتصال به API کلادفلر برقرار نشد',
  'Could not get workers.dev subdomain': 'زیردامنه workers.dev دریافت نشد',
  'Cloudflare API Token and Account are required.': 'توکن API و حساب Cloudflare لازم است.',
  'workers.dev subdomain is unknown. Re-select the account or check token permissions.': 'زیردامنه workers.dev معلوم نیست. حساب را دوباره انتخاب کنید یا دسترسی‌های توکن را بررسی کنید.',
  'The admin password does not meet the rules.': 'رمز مدیر همه‌ی قانون‌ها را ندارد.',
  'Auto-deployment encountered an error': 'نصب با خطا روبه‌رو شد',
  'Your status page address': 'آدرس صفحه وضعیت شما',
  'Ready to deploy': 'آماده نصب',
  'Address': 'آدرس',
  'Test message sent.': 'پیام آزمایشی فرستاده شد.',
  'The message was not sent. Check the bot token and chat ID.': 'پیام فرستاده نشد. توکن ربات و شناسه گفت‌وگو را بررسی کنید.',
  'Could not reach Telegram.': 'اتصال به تلگرام برقرار نشد.',
};

export function t(text: string): string {
  return isFa ? FA[text] || text : text;
}

if (isFa) {
  // The same Persian face as the app; it has Latin glyphs too.
  const font = document.createElement('style');
  font.textContent = `@font-face { font-family: Estedad; font-weight: 100 900; font-display: swap;
    src: url('https://cdn.jsdelivr.net/gh/aminabedi68/Estedad@8.5/fonts/Estedad%5Bwght%5D.woff2') format('woff2'); }
    body { font-family: Estedad, ui-sans-serif, system-ui, sans-serif; }`;
  document.head.appendChild(font);
}
