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
  'In-kind (goods)': 'نatura (سامان)',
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
  'In-kind inventory': 'نatura انوینٹری',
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
  // Generic
  'Cancel': 'منسوخ',
  'Confirm': 'تصدیق',
  'OK': 'ٹھیک ہے',
  'Failed': 'ناکام',
};

const patterns = [
  [/\bToday's total\b/g, 'آج کا کل'],
  [/\bNew donation\b/g, 'نیا عطیہ'],
  [/\b(\d+)\s+donation(s)?\b/g, (m, n, s) => n + ' عطیہ' + (s ? 'ات' : '')],
  [/\bDue pledges \((\d+)\)/g, (m, n) => 'بقایا وعدے (' + n + ')'],
  [/\bLast backup:/g, 'آخری بیک اپ:'],
  [/\bRecords:/g, 'ریکارڈز:'],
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
