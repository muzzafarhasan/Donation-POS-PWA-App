export const LOCALES = ['en', 'ur'];

const exact = {
  // Navigation
  'Home': 'ہوم',
  'Donate': 'عطیہ',
  'Receipts': 'رسیدیں',
  'Donors': 'عطیہ دہندگان',
  'Till': 'ٹل',
  'Reports': 'رپورٹس',
  'Settings': 'ترتیبات',
  // Home
  "Today's total": 'آج کا کل',
  'New donation': 'نیا عطیہ',
  'Due pledges': 'بقایا وعدے',
  'Campaigns': 'مہمات',
  'Recent donations': 'حالیہ عطیات',
  'No donations yet.': 'ابھی تک کوئی عطیہ نہیں۔',
  'Backup is overdue.': 'بیک اپ زیادہ پرانا ہے۔',
  'Back up now': 'ابھی بیک اپ لیں',
  'Collect': 'وصول کریں',
  // Donate
  'New donation': 'نیا عطیہ',
  'Amount (Rs)': 'رقم (Rs)',
  'Enter a valid amount greater than zero.': 'صفر سے بڑی درست رقم درج کریں۔',
  'Donation type': 'عطیہ کی قسم',
  'Cash / monetary': 'نقد / مالی',
  'In-kind (goods)': 'عيني (سامان)',
  'Item': 'اشیاء',
  'Item description': 'اشیاء کی تفصیل',
  'Quantity': 'مقدار',
  'Donor name (optional)': 'عطیہ دہندہ کا نام (اختیاری)',
  'Purpose': 'مقصد',
  'Branch / location': 'برانچ / مقام',
  'Campaign (optional)': 'مہم (اختیاری)',
  'None': 'کوئی نہیں',
  'Split across multiple campaigns': 'متعدد مہمات میں تقسیم کریں',
  'Allocated': 'مختص',
  'Photo of receipt/slip (optional)': 'رسید/پرچی کی تصویر (اختیاری)',
  'Payment mode': 'ادائیگی کا طریقہ',
  'Cash': 'نقد',
  'EasyPaisa': 'ایزی پیسا',
  'Cheque': 'چیک',
  'Note': 'نوٹ',
  'Save donation': 'عطیہ محفوظ کریں',
  'No campaigns.': 'کوئی مہم نہیں۔',
  // Receipts
  'Receipt': 'رسید',
  'Receipts': 'رسیدیں',
  'Search donor, purpose, note': 'عطیہ دہندہ، مقصد، نوٹ تلاش کریں',
  'No receipts found.': 'کوئی رسید نہیں ملی۔',
  'View': 'دیکھیں',
  'Delete': 'حذف کریں',
  'Donor': 'عطیہ دہندہ',
  'Amount': 'رقم',
  'Mode': 'طریقہ',
  'Type': 'قسم',
  'Receipt #': 'رسید #',
  'Verify code': 'تصدیقی کوڈ',
  'Copy': 'کاپی',
  'Verify': 'تصدیق',
  'Close': 'بند کریں',
  'Refund': 'واپسی',
  'Thermal': 'تھرمل',
  'Print': 'پرنٹ',
  'Scan to verify receipt': 'رسید کی تصدیق کے لیے اسکین کریں',
  // Donors
  'Search donors': 'عطیہ دہندگان تلاش کریں',
  'No donors found.': 'کوئی عطیہ دہندہ نہیں ملا۔',
  'Possible duplicate donors': 'ممکنہ نقلی عطیہ دہندگان',
  'Merge': 'ضم کریں',
  'Total': 'کل',
  'Count': 'تعداد',
  'Tax certificate': 'ٹیکس سرٹیفکیٹ',
  'Donation Certificate': 'عطیہ سرٹیفکیٹ',
  'Total donated': 'کل عطیہ',
  'Date': 'تاریخ',
  // Till
  'Opening float': 'ابتدائی نقد',
  'Save': 'محفوظ کریں',
  'Totals today': 'آج کا کل',
  'Cash': 'نقد',
  'EasyPaisa': 'ایزی پیسا',
  'Cheque': 'چیک',
  'Day close': 'دن کا اختتام',
  'Expected cash': 'متوقع نقد',
  'Counted cash': 'گنی ہوئی نقد',
  'Difference': 'فرق',
  'Denomination count': 'ڈینومینیشن گنتی',
  'Denom total': 'ڈینومینیشن کل',
  'Close day (requires 2nd approval)': 'دن بند کریں (دوسری منظوری درکار)',
  // Reports
  'All campaigns': 'تمام مہمات',
  'Total in range': 'رینج میں کل',
  'By day': 'روزانہ',
  'By month': 'ماہانہ',
  'By purpose': 'مقصد کے اعتبار سے',
  'By payment mode': 'ادائیگی کے طریقے کے اعتبار سے',
  'By campaign': 'مہم کے اعتبار سے',
  'No data': 'کوئی ڈیٹا نہیں',
  'Print': 'پرنٹ',
  // Verify
  'Verify receipt': 'رسید کی تصدیق',
  'Enter verify code': 'تصدیقی کوڈ درج کریں',
  'Check': 'چیک کریں',
  'Verified': 'تصدیق شدہ',
  'No matching receipt found.': 'کوئی مماثل رسید نہیں ملی۔',
  // Settings sections
  'Appearance': 'ظہور',
  'Dark mode': 'ڈارک موڈ',
  'Language': 'زبان',
  'Integrity (tamper-evident chain)': 'سالمیت (ٹیمپر ثبوت چین)',
  'Verify donations chain': 'عطیات چین کی تصدیق',
  'Verify audit chain': 'آڈٹ چین کی تصدیق',
  'Bank/EasyPaisa reconciliation': 'بینک/ایزی پیسا مطابقت',
  'Reconcile': 'مطابقت کریں',
  'Shifts': 'شفٹس',
  'Start shift': 'شفٹ شروع کریں',
  'End last shift': 'آخری شفت ختم کریں',
  'Organization (for receipts)': 'تنظیم (رسیدوں کے لیے)',
  'Name': 'نام',
  'Address': 'پتہ',
  'Save': 'محفوظ کریں',
  'Export and backup': 'برآمد اور بیک اپ',
  'Export backup (JSON)': 'بیک اپ برآمد (JSON)',
  'Export donations (CSV)': 'عطیات برآمد (CSV)',
  'Restore from file (replace)': 'فائل سے بحال (بدلیں)',
  'Merge backup from file': 'فائل سے بیک اپ ضم کریں',
  'Encrypt backup with passphrase': 'پاس فریز سے بیک اپ خفیہ کریں',
  'Campaigns / Funds': 'مہمات / فنڈز',
  'Add': 'شامل کریں',
  'Expenses (outflows)': 'اخراجات (اخراج)',
  'Add expense': 'اخراج شامل کریں',
  'In-kind inventory': 'عيني انوینٹری',
  'Adjust stock': 'اسٹاک ایڈجسٹ کریں',
  'Branches / locations': 'برانچز / مقامات',
  'Receipt template': 'رسید ٹیمپلیٹ',
  'Footer text (e.g. Thank you)': 'فوٹر متن (مثلاً شکریہ)',
  'Save footer': 'فوٹر محفوظ کریں',
  'Notifications': 'اطلاعات',
  'Enable notifications': 'اطلاعات فعال کریں',
  'Test': 'ٹیسٹ',
  'Biometric unlock': 'بائیومیٹرک انلاک',
  'Register credential': 'کریڈنشل رجسٹر کریں',
  'Authenticate': 'تصدیق کریں',
  'Cloud backup (Google Drive)': 'کلاؤڈ بیک اپ (گوگل ڈرائیو)',
  'Connect': 'منسلک کریں',
  'Disconnect': 'منقطع کریں',
  'Back up to cloud now': 'ابھی کلاؤڈ پر بیک اپ لیں',
  'Automatic cloud backup on schedule': 'شیڈول پر خودکار کلاؤڈ بیک اپ',
  'Restore selected backup': 'منتخب بیک اپ بحال کریں',
  'Recurring pledges': 'بار بار آنے والے وعدے',
  'Add pledge': 'وعدہ شامل کریں',
  'Roles & access': 'کردار اور رسائی',
  'Add role': 'کردار شامل کریں',
  'Kiosk / self-service mode': 'کیوسک / خود سروس موڈ',
  'Enable kiosk mode (large buttons, no edit)': 'کیوسک موڈ فعال کریں (بڑے بٹن، کوئی ایڈٹ نہیں)',
  'Audit log': 'آڈٹ لاگ',
  'Verify integrity': 'سالمیت کی تصدیق',
  'Import donations (CSV)': 'عطیات درآمد (CSV)',
  'Import': 'درآمد کریں',
  'Sync & cloud backup': 'سنک اور کلاؤڈ بیک اپ',
  'Install app': 'ایپ انسٹال کریں',
  'Security': 'سیکیورٹی',
  'Danger zone': 'خطرناک زون',
  'Load sample data': 'نمونہ ڈیٹا لوڈ کریں',
  'Clear all data': 'تمام ڈیٹا صاف کریں',
  'Records': 'ریکارڈز',
  'Last backup': 'آخری بیک اپ',
  'Stale': 'پرانا',
  'Never': 'کبھی نہیں',
  'Not connected.': 'منسلک نہیں۔',
  'Connected to Google Drive.': 'گوگل ڈرائیو سے منسلک۔',
  'Select a cloud backup…': 'کلاؤڈ بیک اپ منتخب کریں…',
  // Dynamic leftovers
  'Not checked.': 'چیک نہیں ہوا۔',
  'No shifts.': 'کوئی شفٹ نہیں۔',
  'Date range': 'تاریخ کی حد',
  'Last cloud backup': 'آخری کلاؤڈ بیک اپ',
  'Last cloud backup: Never': 'آخری کلاؤڈ بیک اپ: کبھی نہیں',
  'In-kind inventory': 'عيني انوینٹری',
  'In-kind (goods)': 'عيني (سامان)',
  '🎤 Voice amount Experimental': '🎤 آواز سے رقم تجرباتی',
  'Experimental: uses browser speech recognition; may not be available on all devices.': 'تجرباتی: براؤزر اسپیچ ریکگنیشن استعمال کرتا ہے؛ شاید تمام آلات پر دستیاب نہ ہو۔',
  'OCR amount from photo Experimental': 'تصویر سے OCR رقم تجرباتی',
  'Totals today': 'آج کا کل',
  'Expected cash': 'متوقع نقد',
  'Difference': 'فرق',
  'Denom total': 'ڈینومینیشن کل',
  'Total in range': 'رینج میں کل',
  'target': 'ہدف',
  'due': 'بقایا',
  'Experimental': 'تجرباتی',
  'Request browser notification permission for due-pledge and backup reminders.': ' وعدے اور بیک اپ یاد دہانیوں کے لیے براؤزر نوٹیفیکیشن کی اجازت طلب کریں۔',
  'WebAuthn. Requires HTTPS and a supporting device.': 'WebAuthn۔ HTTPS اور معاون ڈیوائس درکار ہے۔',
  'Multi-device sync requires a backend. Use encrypted backups to move data between devices. Auto-backup downloads a file every 7 days.': 'ملٹی ڈیوائس سنک کے لیے بیک اینڈ درکار ہے۔ ڈیوائسز کے درمیان ڈیٹا منتقل کرنے کے لیے خفیہ بیک اپ استعمال کریں۔ آٹو بیک اپ ہر 7 دن میں فائل ڈاؤن لوڈ کرتا ہے۔',
  'Days': 'دن',
  'Download backup now': 'ابھی بیک اپ ڈاؤن لوڈ کریں',
  'Install not available yet (browse a bit, then reopen settings).': 'انسٹال ابھی دستیاب نہیں (تھوڑا براؤز کریں، پھر ترتیبات دوبارہ کھولیں)۔',
  'Optional 4-8 digit PIN lock on app open.': 'ایپ کھولنے پر اختیاری 4-8 ہندسوں کا PIN لاک۔',
  'No expenses.': 'کوئی اخراج نہیں۔',
  'No stock.': 'کوئی اسٹاک نہیں۔',
  'No roles.': 'کوئی کردار نہیں۔',
  'General': 'عام',
  'Prasad': 'پرساد',
  'Construction': 'تعمیر',
  'Maintenance': 'مرمت',
  'Festival': 'تہوار',
  'Other': 'دیگر',
  'cash': 'نقد',
  'easypaisa': 'ایزی پیسا',
  'cheque': 'چیک',
  'Keep which name?': 'کون سا نام رکھیں؟',
  'Merged': 'ضم کیا',
  'records.': 'ریکارڈز۔',
  'Speech recognition not supported': 'اسپیچ ریکگنیشن معاون نہیں',
  'A similar donation was recorded recently. Save anyway?': 'حال ہی میں ایسا ہی عطیہ ریکارڈ ہوا۔ پھر بھی محفوظ کریں؟',
  'Donation saved': 'عطیہ محفوظ ہوا۔',
  'Saved.': 'محفوظ ہو گیا۔',
  'PIN saved.': 'PIN محفوظ ہوا۔',
  'PIN cleared.': 'PIN صاف ہوا۔',
  'Backing up…': 'بیک اپ ہو رہا ہے…',
  'Backup uploaded.': 'بیک اپ اپ لوڈ ہوا۔',
  'Restoring…': 'بحال ہو رہا ہے…',
  'Restored.': 'بحال ہوا۔',
  'Failed:': 'ناکام:',
  'Done.': 'ہو گیا۔',
  'Connected.': 'منسلک ہو گیا۔',
  'Backup uploaded.': 'بیک اپ اپ لوڈ ہو گیا۔',
  'Restored.': 'بحال ہو گیا۔',
  'Select a photo first.': 'پہلے تصویر منتخب کریں۔',
  'No number found.': 'کوئی نمبر نہیں ملا۔',
  'OCR failed': 'OCR ناکام',
  'Invalid amount.': 'غلط رقم۔',
  'No approver roles configured. Set up roles in Settings first.': 'کوئی منظور کنندہ کردار کنفیگر نہیں۔ پہلے ترتیبات میں کردار سیٹ اپ کریں۔',
  'Invalid approver PIN.': 'غلط منظور کنندہ PIN۔',
  'Day closed. Variance:': 'دن بند ہوا۔ فرق:',
  'Amount to collect (Rs):': 'وصول کرنے کی رقم (Rs):',
  'Payment mode (cash/easypaisa/cheque):': 'ادائیگی کا طریقہ (cash/easypaisa/cheque):',
  'Pledge collected. Next due advanced.': 'وعدہ وصول ہوا۔ اگلی تاریخ بڑھ گئی۔',
  'Pledge collected. Next due advanced.': 'وعدہ وصول ہوا۔ اگلی تاریخ بڑھ گئی۔',
  // Generic
  'Cancel': 'منسوخ',
  'Confirm': 'تصدیق',
  'OK': 'ٹھیک ہے',
  'Failed': 'ناکام',
};

const patterns = [
  [/^Totals today \((.+)\)$/g, (m, d) => 'آج کا کل (' + d + ')'],
  [/^Expected cash: (.+)$/g, (m, v) => 'متوقع نقد: ' + v],
  [/^Difference: (.+)$/g, (m, v) => 'فرق: ' + v],
  [/^Denom total: (.+)$/g, (m, v) => 'ڈینومینیشن کل: ' + v],
  [/\bdue\b/g, 'بقایا'],
  [/\btarget\b/g, 'ہدف'],
  [/\bToday's total\b/g, 'آج کا کل'],
  [/\bNew donation\b/g, 'نیا عطیہ'],
  [/\b(\d+)\s+donation(s)?\b/g, (m, n, s) => n + ' عطیہ' + (s ? 'ات' : '')],
  [/\bDue pledges \((\d+)\)/g, (m, n) => 'بقایا وعدے (' + n + ')'],
  [/\bLast backup:/g, 'آخری بیک اپ:'],
  [/\bRecords:/g, 'ریکارڈز:'],
  [/\bDate range:/g, 'تاریخ کی حد:'],
  [/Auto-backup downloads a file every (\d+) days\./g, (m, n) => 'آٹو بیک اپ ہر ' + n + ' دن میں فائل ڈاؤن لوڈ کرتا ہے۔'],
  [/Last cloud backup: Never/g, 'آخری کلاؤڈ بیک اپ: کبھی نہیں'],
  [/Last backup: Never/g, 'آخری بیک اپ: کبھی نہیں'],
  [/Total in range:/g, 'رینج میں کل:'],
];

let current = 'en';

export function setLocale(l) { current = LOCALES.includes(l) ? l : 'en'; }
export function getLocale() { return current; }
export function t(key) { return (current === 'ur' && exact[key]) ? exact[key] : key; }

export function tr(text) {
  if (current !== 'ur' || !text) return text;
  const s = String(text).trim();
  if (exact[s]) return exact[s];
  let out = String(text);
  for (const [re, rep] of patterns) {
    out = out.replace(re, rep);
  }
  // word-level fallback for common words
  return out;
}

export function applyTranslations(root) {
  if (current !== 'ur' || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const v = node.nodeValue;
    const trimmed = v.trim();
    if (!trimmed) continue;
    const translated = tr(trimmed);
    if (translated !== trimmed) {
      node.nodeValue = v.replace(trimmed, translated);
    }
  }
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of ['placeholder', 'title', 'aria-label']) {
      const v = el.getAttribute(attr);
      if (v) {
        const tv = tr(v.trim());
        if (tv !== v.trim()) el.setAttribute(attr, tv);
      }
    }
  });
}

export function registerTranslations(locale, map) {
  if (!exact) return;
  // allow extending
}
