export type Lang = 'en' | 'km';

/** English text is the key; Khmer is looked up here. Missing entries fall back to English. */
const KM: Record<string, string> = {
  'Dashboard': 'ផ្ទាំងគ្រប់គ្រង', 'Point of Sale': 'ការលក់', 'Orders': 'ការបញ្ជាទិញ', 'Menu categories': 'ប្រភេទម៉ឺនុយ',
  'Menu items': 'មុខម្ហូប', 'Tables': 'តុ', 'Ingredient stock': 'ស្តុកគ្រឿងផ្សំ', 'Staff': 'បុគ្គលិក',
  'Staff attendance': 'វត្តមានបុគ្គលិក', 'Expenses': 'ចំណាយ', 'Reports': 'របាយការណ៍', 'Day closing': 'បិទបញ្ជីប្រចាំថ្ងៃ',
  'Mini App': 'កម្មវិធីតូច', 'Settings': 'ការកំណត់', 'Manage': 'គ្រប់គ្រង', 'Sign out': 'ចាកចេញ',
  'Good morning': 'អរុណសួស្តី', 'Good afternoon': 'ទិវាសួស្តី', 'Good evening': 'សាយណ្ហសួស្តី', 'Today is': 'ថ្ងៃនេះ',
  'Open POS': 'បើកការលក់', 'Income today': 'ចំណូលថ្ងៃនេះ', 'Income this month': 'ចំណូលខែនេះ',
  'Expenses this month': 'ចំណាយខែនេះ', 'Profit this month': 'ប្រាក់ចំណេញខែនេះ', 'Last 30 days': '៣០ ថ្ងៃចុងក្រោយ',
  'Income': 'ចំណូល', 'Expense': 'ចំណាយ', 'Profit': 'ប្រាក់ចំណេញ', 'Records': 'កំណត់ត្រា', 'Low stock': 'ស្តុកជិតអស់',
  'Best sellers': 'លក់ដាច់ជាងគេ', 'All': 'ទាំងអស់', 'Search': 'ស្វែងរក', 'Add': 'បន្ថែម', 'Save': 'រក្សាទុក',
  'Cancel': 'បោះបង់', 'Delete': 'លុប', 'Edit': 'កែ', 'Name': 'ឈ្មោះ', 'Name (Khmer)': 'ឈ្មោះ (ខ្មែរ)', 'Price': 'តម្លៃ',
  'Cost': 'ថ្លៃដើម', 'Category': 'ប្រភេទ', 'Photo': 'រូបភាព', 'Available': 'មានលក់', 'Seats': 'កៅអី', 'Zone': 'តំបន់',
  'Unit': 'ឯកតា', 'Quantity': 'បរិមាណ', 'Alert below': 'ជូនដំណឹងពេលតិចជាង', 'Role': 'តួនាទី', 'Phone': 'ទូរស័ព្ទ',
  'Shift': 'វេន', 'Date': 'កាលបរិច្ឆេទ', 'Note': 'កំណត់សម្គាល់', 'Amount': 'ចំនួនទឹកប្រាក់', 'Payment': 'ការទូទាត់',
  'Cart': 'កន្ត្រក', 'Take away': 'ខ្ចប់', 'Dine in': 'ញ៉ាំនៅហាង', 'Table': 'តុ', 'No table': 'គ្មានតុ',
  'Discount': 'បញ្ចុះតម្លៃ', 'Subtotal': 'សរុបរង', 'Total': 'សរុប', 'Pay': 'បង់ប្រាក់', 'Hold': 'រក្សាទុកសិន',
  'Clear': 'សម្អាត', 'Cash': 'សាច់ប្រាក់', 'Received': 'ទទួលបាន', 'Change': 'ប្រាក់អាប់', 'Print receipt': 'បោះពុម្ពវិក្កយបត្រ',
  'New sale': 'ការលក់ថ្មី', 'Paid': 'បានបង់', 'Open': 'កំពុងបើក', 'New': 'ថ្មី', 'Void': 'លុបចោល', 'Status': 'ស្ថានភាព',
  'Receipt': 'វិក្កយបត្រ', 'Thank you!': 'សូមអរគុណ!', 'Cashier': 'អ្នកគិតលុយ', 'Check in': 'ចូលធ្វើការ', 'Check out': 'ចេញពីការងារ',
  'Late': 'យឺត', 'Overtime': 'ថែមម៉ោង', 'Hours': 'ម៉ោង', 'In': 'ចូល', 'Out': 'ចេញ', 'Today': 'ថ្ងៃនេះ', 'This month': 'ខែនេះ',
  'This year': 'ឆ្នាំនេះ', 'Yesterday': 'ម្សិលមិញ', 'From': 'ពី', 'To': 'ដល់', 'By day': 'តាមថ្ងៃ', 'By month': 'តាមខែ', 'By year': 'តាមឆ្នាំ',
  'By payment method': 'តាមវិធីបង់ប្រាក់', 'By item': 'តាមមុខម្ហូប', 'By staff': 'តាមបុគ្គលិក', 'Print': 'បោះពុម្ព',
  'Download Excel': 'ទាញយក Excel', 'Opening float': 'ប្រាក់ដើមក្នុងថត', 'Counted': 'រាប់បាន', 'Expected cash': 'សាច់ប្រាក់ដែលគួរមាន',
  'Over': 'លើស', 'Short': 'ខ្វះ', 'Balanced': 'ត្រឹមត្រូវ', 'Close the day': 'បិទបញ្ជីថ្ងៃនេះ', 'Exchange rate': 'អត្រាប្តូរប្រាក់',
  'Shop name': 'ឈ្មោះហាង', 'Address': 'អាសយដ្ឋាន', 'Live demo': 'សាកល្បង', 'Sign in': 'ចូល', 'Create account': 'បង្កើតគណនី',
  'Email': 'អ៊ីមែល', 'Password': 'ពាក្យសម្ងាត់', 'Your name': 'ឈ្មោះរបស់អ្នក', 'Order': 'បញ្ជាទិញ', 'Send order': 'ផ្ញើការបញ្ជាទិញ',
  'Your order': 'ការបញ្ជាទិញរបស់អ្នក', 'Order sent!': 'បានផ្ញើការបញ្ជាទិញ!', 'Enter your PIN': 'បញ្ចូលលេខ PIN', 'Welcome': 'សូមស្វាគមន៍',
  'Goodbye': 'លាហើយ', 'Accept': 'ទទួល', 'Items': 'មុខ', 'Qty': 'ចំនួន', 'Sales': 'ការលក់', 'Method': 'វិធី', 'Orders count': 'ចំនួនបញ្ជាទិញ',
  'Restock': 'បន្ថែមស្តុក', 'Send report now': 'ផ្ញើរបាយការណ៍ឥឡូវ', 'Scan to order': 'ស្កេនដើម្បីកម្មង់', 'Scan to pay': 'ស្កេនដើម្បីបង់ប្រាក់',
  'Café Management & POS': 'ការគ្រប់គ្រងហាងកាហ្វេ & POS', 'Active': 'សកម្ម', 'Wage / hour': 'ប្រាក់ឈ្នួល / ម៉ោង', 'Close': 'បិទ',
};

export function translate(s: string, lang: Lang) { return lang === 'km' ? KM[s] || s : s; }
