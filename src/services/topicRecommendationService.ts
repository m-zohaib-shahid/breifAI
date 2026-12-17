import { SupportedRegion, WeatherSnapshot } from '../types/briefing';

export interface TopicCatalogEntry {
  id: string;
  label: string;
  categoryTag: string;
  aliases: string[];
  regionAffinity: SupportedRegion[];
  related: string[];
  content: {
    en: {
      summary: (region: SupportedRegion, city: string) => string;
      narrative: (region: SupportedRegion, city: string) => string;
      takeaway: (region: SupportedRegion) => string;
    };
    ur: {
      summary: (region: SupportedRegion, city: string) => string;
      narrative: (region: SupportedRegion, city: string) => string;
      takeaway: (region: SupportedRegion) => string;
    };
  };
}

export interface TopicSuggestion {
  label: string;
  categoryTag: string;
  hint: string;
  isCustomOption: boolean;
  matchScore: number;
}

export interface SynthesizedTopicBrief {
  topicLabel: string;
  summary: string;
  narrative: string;
  coHostReply: string;
  takeaway: string;
}

const TOPIC_CATALOG: TopicCatalogEntry[] = [
  {
    id: 'ai-tech',
    label: 'AI & Technology',
    categoryTag: 'Technology',
    aliases: [
      'ai',
      'artificial intelligence',
      'llm',
      'machine learning',
      'gpt',
      'automation',
      'tech',
      'deep learning',
      'agents',
    ],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Software & Cloud', 'Startups & Venture Capital', 'Cybersecurity', 'Semiconductors & Chips'],
    content: {
      en: {
        summary: () => 'Faster on-device models and lower-latency developer tools reshape enterprise software.',
        narrative: (region) =>
          region === 'pk'
            ? 'In AI & Technology, regional engineering teams and IT exporters are rolling out lightweight multilingual assistants that trim cloud compute costs while speeding up customer operations.'
            : 'In AI & Technology, new open-weight reasoning models are cutting server latency by more than a third, helping product teams run responsive workflows directly on edge devices.',
        takeaway: () => 'AI & Technology: Compact models reduce cloud latency and accelerate team workflows.',
      },
      ur: {
        summary: () => 'تیز رفتار AI ماڈلز اور کلاؤڈ ٹولز سافٹ ویئر کی دنیا میں نمایاں تبدیلی لا رہے ہیں۔',
        narrative: () =>
          'AI and Technology کے شعبے میں نئے اور ہلکے AI ماڈلز سرور کے اخراجات کم کر رہے ہیں، جبکہ ڈویلپرز اب تیز تر اور محفوظ آٹومیشن سسٹمز متعارف کرا رہے ہیں۔',
        takeaway: () => 'AI & Technology: جدید ماڈلز سے سافٹ ویئر کی رفتار اور کارکردگی میں اضافہ۔',
      },
    },
  },
  {
    id: 'global-markets',
    label: 'Global Markets',
    categoryTag: 'Finance',
    aliases: ['stocks', 'equities', 'sp500', 'nasdaq', 'wall street', 'investing', 'shares', 'psx', 'market'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Crypto & Web3', 'Pakistan Economy', 'Gold & Commodities', 'Startups & Venture Capital'],
    content: {
      en: {
        summary: (region) =>
          region === 'pk'
            ? 'Regional equities hold steady while global investors weigh central bank guidance.'
            : 'S&P 500 and Nasdaq edge higher as investors digest steady corporate earnings.',
        narrative: (region) =>
          region === 'pk'
            ? 'Across Global Markets, major indices are trading calmly ahead of key rate decisions, while the PSX 100 sees selective buying in banking, energy, and technology shares.'
            : 'In Global Markets, equity benchmarks are opening with cautious optimism—S&P 500 futures are up 0.3 percent and the Nasdaq gains 0.5 percent on resilient cloud demand.',
        takeaway: (region) =>
          region === 'pk'
            ? 'Global Markets: PSX & international indices stay steady with focus on banking and tech.'
            : 'Global Markets: S&P 500 up 0.3% and Nasdaq up 0.5% on steady earnings.',
      },
      ur: {
        summary: () => 'عالمی اسٹاک مارکیٹس اور PSX میں متوازن اور مثبت رجحان برقرار ہے۔',
        narrative: (region) =>
          region === 'pk'
            ? 'Global Markets میں آج سرمایہ کاروں کا اعتماد بحال ہے؛ بین الاقوامی منڈیوں کے ساتھ ساتھ PSX میں توانائی اور بینکنگ سیکٹر کے شیئرز میں بہتر سرگرمی دیکھی جا رہی ہے۔'
            : 'Global Markets میں آج S&P 500 اور Nasdaq میں مثبت آغاز ہوا ہے اور سرمایہ کار مرکزی بینکوں کی پالیسیوں پر نظر رکھے ہوئے ہیں۔',
        takeaway: () => 'Global Markets: عالمی منڈیوں میں استحکام اور سرمایہ کاروں کی محتاط دلچسپی۔',
      },
    },
  },
  {
    id: 'cricket-sports',
    label: 'Cricket & International Sports',
    categoryTag: 'Sports',
    aliases: ['cricket', 'psl', 'ipl', 'icc', 't20', 'odi', 'test match', 'babar', 'sports', 'match'],
    regionAffinity: ['pk', 'global'],
    related: ['Football & Premier League', 'Pakistan Headlines', 'Fitness & Wellness'],
    content: {
      en: {
        summary: () => 'International cricket calendars heat up with squad rotations and white-ball series.',
        narrative: (region) =>
          region === 'pk'
            ? 'In Cricket, selectors and franchise coaches are closely evaluating pace bowling depth and middle-order power hitters ahead of upcoming white-ball fixtures and domestic league drafts.'
            : 'In Cricket & International Sports, top Test and T20 sides are fine-tuning aggressive batting lineups ahead of packed multi-nation white-ball tours.',
        takeaway: () => 'Cricket: Teams prioritize pace depth and aggressive white-ball combinations.',
      },
      ur: {
        summary: () => 'انٹرنیشنل کرکٹ سیزن، ٹیم اسکواڈز اور آنے والی سیریز کی تازہ صورتحال۔',
        narrative: () =>
          'Cricket کی خبروں میں سلیکٹرز اور کوچنگ اسٹاف آنے والی T20 اور ODI سیریز کے لیے فاسٹ بولنگ اور مڈل آرڈر بیٹنگ کو مضبوط بنانے پر خصوصی توجہ دے رہے ہیں۔',
        takeaway: () => 'Cricket: آنے والی سیریز کے لیے ٹیم کمبینیشن اور فاسٹ بولنگ پر خاص توجہ۔',
      },
    },
  },
  {
    id: 'pakistan-economy',
    label: 'Pakistan Economy & Business',
    categoryTag: 'Regional',
    aliases: ['pakistan', 'pk', 'economy', 'rupee', 'remittances', 'imf', 'sbp', 'exports', 'karachi', 'lahore', 'islamabad'],
    regionAffinity: ['pk', 'global'],
    related: ['Global Markets', 'Startups & Venture Capital', 'Clean Energy & Climate', 'Real Estate & Housing'],
    content: {
      en: {
        summary: () => 'IT exports, digital banking, and remittance inflows anchor economic momentum.',
        narrative: () =>
          'On the Pakistan Economy front, steady overseas remittance inflows and rising freelance and software export receipts continue to support currency stability and domestic fintech expansion.',
        takeaway: () => 'Pakistan Economy: Remittances and IT software exports provide steady support.',
      },
      ur: {
        summary: () => 'ترسیلاتِ زر اور IT برآمدات میں اضافے سے معیشت کو مثبت سہارا ملا ہے۔',
        narrative: () =>
          'Pakistan Economy کی اہم خبروں میں IT سافٹ ویئر برآمدات اور بیرونِ ملک سے آنے والی ترسیلاتِ زر میں تسلسل ملکی معیشت اور ڈیجیٹل بینکنگ کے لیے حوصلہ افزا ہے۔',
        takeaway: () => 'Pakistan Economy: IT برآمدات اور ترسیلاتِ زر سے معاشی استحکام کو تقویت۔',
      },
    },
  },
  {
    id: 'software-cloud',
    label: 'Software & Cloud',
    categoryTag: 'Technology',
    aliases: ['programming', 'coding', 'python', 'javascript', 'react', 'flutter', 'fastapi', 'devops', 'cloud', 'web', 'backend', 'mobile'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['AI & Technology', 'Cybersecurity', 'Startups & Venture Capital', 'Semiconductors & Chips'],
    content: {
      en: {
        summary: () => 'Async APIs, typed frontend frameworks, and edge runtimes speed up shipping.',
        narrative: () =>
          'In Software & Cloud engineering, teams are leaning into typed end-to-end stacks, lightweight containers, and background job queues to eliminate timeouts and ship mobile and web updates faster.',
        takeaway: () => 'Software & Cloud: Typed stacks and background task queues cut API timeouts.',
      },
      ur: {
        summary: () => 'جدید Python، React اور Flutter فریم ورکس سافٹ ویئر ڈیولپمنٹ کو تیز تر بنا رہے ہیں۔',
        narrative: () =>
          'Software & Cloud کی دنیا میں ڈویلپرز FastAPI، React اور Flutter جیسے جدید ٹولز کے ذریعے تیز، محفوظ اور بہتر موبائل و ویب ایپس تیار کر رہے ہیں۔',
        takeaway: () => 'Software & Cloud: جدید ٹائپڈ فریم ورکس اور کلاؤڈ ٹولز سے بہتر کارکردگی۔',
      },
    },
  },
  {
    id: 'startups-vc',
    label: 'Startups & Venture Capital',
    categoryTag: 'Business',
    aliases: ['startups', 'vc', 'venture capital', 'funding', 'founders', 'saas', 'fintech', 'unicorn'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['AI & Technology', 'Software & Cloud', 'Global Markets', 'Pakistan Economy & Business'],
    content: {
      en: {
        summary: () => 'Profitable B2B automation and fintech founders attract disciplined early-stage capital.',
        narrative: (region) =>
          region === 'pk'
            ? 'In Startups & Venture Capital, early-stage investors are backing lean B2B SaaS, logistics, and digital payments founders building for both domestic scale and Gulf export markets.'
            : 'In Startups & Venture Capital, seed and Series A funding continues favoring lean, revenue-first AI workflow startups over high-burn consumer plays.',
        takeaway: () => 'Startups: Investors reward capital-efficient B2B software and fintech teams.',
      },
      ur: {
        summary: () => 'منافع بخش B2B سافٹ ویئر اور Fintech اسٹارٹ اپس سرمایہ کاروں کی توجہ کا مرکز ہیں۔',
        narrative: () =>
          'Startups & Venture Capital میں سرمایہ کار اب ایسے مضبوط B2B SaaS اور Fintech بانیوں کو ترجیح دے رہے ہیں جو کم لاگت میں پائیدار آمدنی پیدا کر رہے ہیں۔',
        takeaway: () => 'Startups: پائیدار آمدنی والے ٹیک اور Fintech اسٹارٹ اپس میں سرمایہ کاری کا رجحان۔',
      },
    },
  },
  {
    id: 'crypto-web3',
    label: 'Crypto & Web3',
    categoryTag: 'Finance',
    aliases: ['crypto', 'bitcoin', 'btc', 'ethereum', 'eth', 'blockchain', 'web3', 'solana', 'defi'],
    regionAffinity: ['global', 'us'],
    related: ['Global Markets', 'Cybersecurity', 'Gold & Commodities'],
    content: {
      en: {
        summary: () => 'Bitcoin consolidates near $94k as institutional custody demand holds firm.',
        narrative: () =>
          'In Crypto & Web3, Bitcoin is holding steady near ninety-four thousand dollars with spot fund inflows and Layer-2 payment networks drawing renewed institutional interest.',
        takeaway: () => 'Crypto & Web3: Bitcoin steady around $94k alongside Layer-2 adoption.',
      },
      ur: {
        summary: () => 'Bitcoin چورانوے ہزار ڈالر کے قریب مستحکم جبکہ Blockchain نیٹ ورکس میں بہتری۔',
        narrative: () =>
          'Crypto & Web3 کی تازہ صورتحال میں Bitcoin تقریباً چورانوے ہزار ڈالر کے آس پاس مستحکم ہے اور تیز تر Layer-2 پیمنٹ نیٹ ورکس میں دلچسپی بڑھ رہی ہے۔',
        takeaway: () => 'Crypto & Web3: Bitcoin میں استحکام اور ڈیجیٹل پیمنٹ نیٹ ورکس میں ترقی۔',
      },
    },
  },
  {
    id: 'cybersecurity',
    label: 'Cybersecurity & Privacy',
    categoryTag: 'Technology',
    aliases: ['security', 'cyber', 'hacking', 'infosec', 'privacy', 'ransomware', 'zero trust', 'data protection'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['AI & Technology', 'Software & Cloud', 'US Policy & Regulation'],
    content: {
      en: {
        summary: () => 'Passkey rollouts and automated threat detection strengthen cloud security.',
        narrative: () =>
          'In Cybersecurity & Privacy, major platforms are accelerating passkey-first logins and automated credential monitoring to stop phishing attacks before they reach enterprise networks.',
        takeaway: () => 'Cybersecurity: Passkey authentication reduces credential-phishing risk.',
      },
      ur: {
        summary: () => 'Passkeys اور جدید سیکیورٹی سسٹمز آن لائن ڈیٹا کے تحفظ کو مضبوط بنا رہے ہیں۔',
        narrative: () =>
          'Cybersecurity میں بڑی ٹیک کمپنیاں اب پاس ورڈ کے بجائے محفوظ Passkeys اور خودکار تھریٹ مانیٹرنگ نظام اپنا رہی ہیں تاکہ صارفین کا ڈیٹا محفوظ رہے۔',
        takeaway: () => 'Cybersecurity: Passkeys کے استعمال سے اکاؤنٹس اور ڈیٹا کا تحفظ مزید بہتر۔',
      },
    },
  },
  {
    id: 'clean-energy',
    label: 'Clean Energy & Climate',
    categoryTag: 'Environment',
    aliases: ['solar', 'climate', 'renewable', 'battery', 'energy', 'green', 'wind', 'sustainability'],
    regionAffinity: ['global', 'pk', 'us'],
    related: ['Electric Vehicles & Mobility', 'Global Markets', 'Space & Science'],
    content: {
      en: {
        summary: () => 'Utility battery storage and rooftop solar deployments hit fresh seasonal highs.',
        narrative: (region) =>
          region === 'pk'
            ? 'In Clean Energy, rapid residential and commercial solar adoption paired with falling battery storage prices continues reshaping daytime power reliability.'
            : 'In Clean Energy & Climate, grid-scale lithium and sodium-ion storage installations hit record quarterly highs, smoothing peak evening electricity demand.',
        takeaway: () => 'Clean Energy: Solar and battery storage costs keep falling across grids.',
      },
      ur: {
        summary: () => 'سولر پینلز اور بیٹری اسٹوریج کی تنصیب میں ریکارڈ اضافہ جاری ہے۔',
        narrative: () =>
          'Clean Energy کے شعبے میں سولر سسٹمز اور کم لاگت بیٹری اسٹوریج کی تنصیبات تیزی سے بڑھ رہی ہیں، جس سے توانائی کے اخراجات میں کمی آ رہی ہے۔',
        takeaway: () => 'Clean Energy: سولر توانائی اور بیٹری اسٹوریج کے استعمال میں نمایاں اضافہ۔',
      },
    },
  },
  {
    id: 'electric-vehicles',
    label: 'Electric Vehicles & Mobility',
    categoryTag: 'Automotive',
    aliases: ['ev', 'evs', 'tesla', 'byd', 'cars', 'automotive', 'autonomous', 'self driving', 'mobility'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Clean Energy & Climate', 'AI & Technology', 'Semiconductors & Chips'],
    content: {
      en: {
        summary: () => 'Longer-range LFP batteries and faster charging corridors expand EV adoption.',
        narrative: () =>
          'In Electric Vehicles & Mobility, automakers are pairing durable LFP battery packs with ultra-fast urban charging hubs to bring entry-level EVs closer to petrol price parity.',
        takeaway: () => 'EVs & Mobility: Faster charging and LFP batteries broaden daily adoption.',
      },
      ur: {
        summary: () => 'الیکٹرک گاڑیوں کی بیٹری رینج اور فاسٹ چارجنگ نیٹ ورک میں تیزی سے توسیع۔',
        narrative: () =>
          'Electric Vehicles کے شعبے میں نئی LFP بیٹریاں اور تیز رفتار چارجنگ اسٹیشنز الیکٹرک گاڑیوں کو عام صارفین کے لیے زیادہ قابلِ اعتماد اور کم خرچ بنا رہے ہیں۔',
        takeaway: () => 'Electric Vehicles: بہتر بیٹریاں اور تیز چارجنگ شہری سفر کو آسان بنا رہی ہیں۔',
      },
    },
  },
  {
    id: 'space-science',
    label: 'Space & Science',
    categoryTag: 'Science',
    aliases: ['space', 'nasa', 'spacex', 'rocket', 'astronomy', 'science', 'satellite', 'mars', 'physics'],
    regionAffinity: ['global', 'us'],
    related: ['AI & Technology', 'Clean Energy & Climate', 'Health & Biotech'],
    content: {
      en: {
        summary: () => 'Reusable launch schedules and deep-space telescope data unlock new discoveries.',
        narrative: () =>
          'In Space & Science, commercial reusable boosters maintain a brisk orbital cadence while space-based infrared observatories reveal fresh atmospheric data on distant exoplanets.',
        takeaway: () => 'Space & Science: Rapid orbital launches and telescope imaging advance research.',
      },
      ur: {
        summary: () => 'خلائی تحقیق، سیٹلائٹ لانچز اور نئی سائنسی دریافتوں میں نمایاں پیش رفت۔',
        narrative: () =>
          'Space & Science میں جدید راکٹ سسٹمز اور خلائی دوربینوں کے ذریعے سائنسدان نئے سیاروں اور کائنات کے رازوں کے بارے میں قیمتی معلومات حاصل کر رہے ہیں۔',
        takeaway: () => 'Space & Science: خلائی مشنز اور سائنسی تحقیق کے نئے سنگِ میل۔',
      },
    },
  },
  {
    id: 'football-soccer',
    label: 'Football & Premier League',
    categoryTag: 'Sports',
    aliases: ['football', 'soccer', 'premier league', 'champions league', 'uefa', 'fifa', 'laliga', 'goal'],
    regionAffinity: ['global'],
    related: ['Cricket & International Sports', 'Formula 1 & Motorsport'],
    content: {
      en: {
        summary: () => 'Title-race contenders prepare for pivotal weekend fixtures and tactical rotation.',
        narrative: () =>
          'In Football, top European clubs are managing tight fixture congestion across domestic league races and continental knockout rounds with heavy squad rotation.',
        takeaway: () => 'Football: Title contenders balance squad freshness ahead of key fixtures.',
      },
      ur: {
        summary: () => 'یورپی فٹبال لیگز اور چیمپئنز لیگ کے اہم میچز کا جائزہ۔',
        narrative: () =>
          'Football کی خبروں میں بڑی یورپی ٹیمیں مصروف شیڈول کے دوران لیگ اور ناک آؤٹ مقابلوں میں برتری برقرار رکھنے کے لیے حکمت عملی ترتیب دے رہی ہیں۔',
        takeaway: () => 'Football: اہم لیگ میچز سے قبل ٹیموں کی تیاری اور اسٹریٹجی۔',
      },
    },
  },
  {
    id: 'health-biotech',
    label: 'Health & Biotech',
    categoryTag: 'Health',
    aliases: ['health', 'biotech', 'medicine', 'wellness', 'longevity', 'sleep', 'nutrition', 'medical'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Space & Science', 'AI & Technology', 'Fitness & Wellness'],
    content: {
      en: {
        summary: () => 'Preventive diagnostics and targeted protein therapies enter clinical focus.',
        narrative: () =>
          'In Health & Biotech, researchers highlight promising early-detection blood biomarkers and AI-assisted protein folding designs that shorten drug discovery timelines.',
        takeaway: () => 'Health & Biotech: Preventive screening and precision therapies gain momentum.',
      },
      ur: {
        summary: () => 'طبی تحقیق، جدید تشخیصی ٹیسٹ اور صحت کے شعبے میں اہم پیش رفت۔',
        narrative: () =>
          'Health & Biotech کے میدان میں بیماریوں کی بروقت تشخیص اور جدید ادویات کی تیاری میں سائنسی تحقیق نے علاج کے نئے دروازے کھولے ہیں۔',
        takeaway: () => 'Health & Biotech: بروقت تشخیص اور جدید طبی تحقیق سے بہتر علاج ممکن۔',
      },
    },
  },
  {
    id: 'semiconductors',
    label: 'Semiconductors & Chips',
    categoryTag: 'Hardware',
    aliases: ['chips', 'semiconductors', 'nvidia', 'amd', 'intel', 'tsmc', 'gpu', 'hardware', 'silicon'],
    regionAffinity: ['global', 'us'],
    related: ['AI & Technology', 'Software & Cloud', 'Electric Vehicles & Mobility'],
    content: {
      en: {
        summary: () => 'Next-generation 2nm foundry nodes and energy-saving NPUs boost device speeds.',
        narrative: () =>
          'In Semiconductors, chipmakers are ramping up high-bandwidth memory packaging and low-wattage neural processors built for laptops, phones, and edge servers.',
        takeaway: () => 'Semiconductors: High-efficiency neural chips power faster edge devices.',
      },
      ur: {
        summary: () => 'جدید کمپیوٹر چپس اور کم بجلی خرچ کرنے والے پروسیسرز کی تیاری میں تیزی۔',
        narrative: () =>
          'Semiconductors کی صنعت میں نئے اور کم توانائی استعمال کرنے والے AI چپس لیپ ٹاپس اور اسمارٹ فونز کی کارکردگی کو کئی گنا بہتر بنا رہے ہیں۔',
        takeaway: () => 'Semiconductors: تیز اور کم بجلی والے جدید چپس کی پیداوار میں اضافہ۔',
      },
    },
  },
  {
    id: 'us-policy',
    label: 'US Policy & Regulation',
    categoryTag: 'Policy',
    aliases: ['us', 'america', 'washington', 'fed', 'federal reserve', 'congress', 'politics', 'policy', 'trade'],
    regionAffinity: ['us', 'global'],
    related: ['Global Markets', 'Cybersecurity & Privacy', 'Clean Energy & Climate'],
    content: {
      en: {
        summary: () => 'Trade rules, infrastructure grants, and central bank guidance steer policy.',
        narrative: () =>
          'In US Policy, lawmakers and regulators are reviewing data privacy standards, semiconductor supply incentives, and upcoming Federal Reserve commentary on inflation.',
        takeaway: () => 'US Policy: Data privacy, tech trade, and inflation outlook lead agendas.',
      },
      ur: {
        summary: () => 'امریکی معاشی پالیسی، فیڈرل ریزرو اور ٹیکنالوجی قوانین پر تازہ نظر۔',
        narrative: () =>
          'US Policy میں پالیسی ساز ڈیٹا پرائیویسی، تجارتی ضوابط اور مہنگائی پر قابو پانے کے لیے مرکزی بینک کے آئندہ اقدامات کا جائزہ لے رہے ہیں۔',
        takeaway: () => 'US Policy: معاشی پالیسی اور ٹیک ریگولیشن پر اہم مشاورت جاری۔',
      },
    },
  },
  {
    id: 'gold-commodities',
    label: 'Gold & Commodities',
    categoryTag: 'Finance',
    aliases: ['gold', 'silver', 'oil', 'brent', 'commodities', 'forex', 'dollar', 'usd'],
    regionAffinity: ['global', 'pk', 'us'],
    related: ['Global Markets', 'Pakistan Economy & Business', 'Crypto & Web3'],
    content: {
      en: {
        summary: () => 'Gold holds firm near recent highs while energy benchmarks trade within range.',
        narrative: () =>
          'In Commodities, gold prices remain well supported by steady central-bank reserves demand, while crude oil trades in a tight band on balanced supply forecasts.',
        takeaway: () => 'Commodities: Gold holds steady on reserve demand; oil stays range-bound.',
      },
      ur: {
        summary: () => 'سونے کی عالمی و مقامی قیمتوں اور تیل کی منڈی میں متوازن رجحان۔',
        narrative: () =>
          'Gold & Commodities کی منڈی میں سونے کی قیمت مستحکم سطح پر برقرار ہے جبکہ عالمی سطح پر خام تیل کی قیمتیں متوازن دائرے میں کاروبار کر رہی ہیں۔',
        takeaway: () => 'Gold & Commodities: سونے کی قدر مستحکم اور توانائی کی منڈی میں توازن۔',
      },
    },
  },
  {
    id: 'real-estate',
    label: 'Real Estate & Housing',
    categoryTag: 'Economy',
    aliases: ['real estate', 'property', 'housing', 'mortgage', 'rent', 'construction', 'urban'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Pakistan Economy & Business', 'Global Markets', 'Clean Energy & Climate'],
    content: {
      en: {
        summary: () => 'Mixed-use urban developments and energy-efficient homes lead buyer demand.',
        narrative: () =>
          'In Real Estate, urban buyers are prioritizing transit-friendly, solar-ready housing and modern commercial spaces while developers manage construction financing cautiously.',
        takeaway: () => 'Real Estate: Transit-access and solar-ready properties lead buyer interest.',
      },
      ur: {
        summary: () => 'شہری ہاؤسنگ منصوبوں اور سولر سہولت والے گھروں میں دلچسپی بڑھ رہی ہے۔',
        narrative: () =>
          'Real Estate کے شعبے میں خریدار اب بہتر سفری سہولتوں اور جدید توانائی نظام رکھنے والے رہائشی و کمرشل منصوبوں کو ترجیح دے رہے ہیں۔',
        takeaway: () => 'Real Estate: جدید شہری سہولتوں والے منصوبوں میں سرمایہ کاری کا رجحان۔',
      },
    },
  },
  {
    id: 'formula-1',
    label: 'Formula 1 & Motorsport',
    categoryTag: 'Sports',
    aliases: ['f1', 'formula 1', 'motorsport', 'racing', 'grand prix', 'verstappen', 'ferrari', 'hamilton'],
    regionAffinity: ['global'],
    related: ['Electric Vehicles & Mobility', 'Football & Premier League', 'Cricket & International Sports'],
    content: {
      en: {
        summary: () => 'Aerodynamic upgrades and tyre strategy define tight qualifying margins.',
        narrative: () =>
          'In Formula 1, constructor teams are bringing floor and cooling updates ahead of the next Grand Prix weekend, where tenths of a second separate top grid contenders.',
        takeaway: () => 'Formula 1: Mid-season aero updates tighten qualifying battles.',
      },
      ur: {
        summary: () => 'فارمولا ون ریسنگ، نئی گاڑیوں کی اپ گریڈز اور کوالیفائنگ کی تازہ خبریں۔',
        narrative: () =>
          'Formula 1 میں ریسنگ ٹیمیں اگلے Grand Prix سے قبل گاڑیوں کی رفتار اور ایروڈائنامکس کو مزید بہتر بنانے میں مصروف ہیں۔',
        takeaway: () => 'Formula 1: نئی تکنیکی اپ گریڈز سے ریس کے مقابلے مزید دلچسپ۔',
      },
    },
  },
  {
    id: 'gaming-esports',
    label: 'Gaming & Esports',
    categoryTag: 'Culture',
    aliases: ['gaming', 'games', 'esports', 'playstation', 'xbox', 'nintendo', 'pc gaming', 'steam'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['AI & Technology', 'Semiconductors & Chips', 'Cinema & Streaming'],
    content: {
      en: {
        summary: () => 'Indie breakout hits and cross-platform multiplayer updates top player charts.',
        narrative: () =>
          'In Gaming & Esports, compact creative studios continue surprising industry charts with responsive co-op hits while competitive tournaments expand prize pools across Asia and Europe.',
        takeaway: () => 'Gaming: Indie studios and cross-play titles lead active player engagement.',
      },
      ur: {
        summary: () => 'گیمنگ انڈسٹری، نئے انڈی گیمز اور عالمی ای اسپورٹس مقابلوں کی خبریں۔',
        narrative: () =>
          'Gaming & Esports کی دنیا میں نئے ملٹی پلیئر گیمز اور بین الاقوامی ٹورنامنٹس نوجوان کھلاڑیوں اور ناظرین کی بھرپور توجہ حاصل کر رہے ہیں۔',
        takeaway: () => 'Gaming & Esports: نئے گیمز اور عالمی ٹورنامنٹس میں ریکارڈ دلچسپی۔',
      },
    },
  },
  {
    id: 'cinema-streaming',
    label: 'Cinema & Streaming',
    categoryTag: 'Culture',
    aliases: ['movies', 'cinema', 'film', 'netflix', 'streaming', 'entertainment', 'music', 'books'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Gaming & Esports', 'Startups & Venture Capital'],
    content: {
      en: {
        summary: () => 'Regional storytelling and theatrical event releases boost streaming engagement.',
        narrative: () =>
          'In Cinema & Streaming, studios are leaning into theatrical releases paired with high-craft regional dramas that travel effortlessly across international streaming charts.',
        takeaway: () => 'Cinema & Streaming: Original regional dramas drive global watchlists.',
      },
      ur: {
        summary: () => 'فلم، ڈرامہ اور اسٹریمنگ پلیٹ فارمز پر نئی ریلیز ہونے والی کہانیوں کا جائزہ۔',
        narrative: () =>
          'Cinema & Streaming میں معیاری علاقائی کہانیاں اور نئی سنیما ریلیزز عالمی ناظرین میں تیزی سے مقبولیت حاصل کر رہی ہیں۔',
        takeaway: () => 'Cinema & Streaming: معیاری تخلیقی مواد اور نئی ریلیزز کی مقبولیت میں اضافہ۔',
      },
    },
  },
  {
    id: 'careers-education',
    label: 'Careers & Remote Work',
    categoryTag: 'Work',
    aliases: ['career', 'jobs', 'remote work', 'freelancing', 'education', 'skills', 'productivity', 'learning'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['AI & Technology', 'Software & Cloud', 'Startups & Venture Capital'],
    content: {
      en: {
        summary: () => 'Hybrid flexibility and AI fluency remain top differentiators in global hiring.',
        narrative: () =>
          'In Careers & Remote Work, employers value builders who combine domain judgment with practical workflow automation, while global freelance marketplaces see strong demand for product design and cloud engineering.',
        takeaway: () => 'Careers: Domain expertise paired with practical AI literacy leads hiring.',
      },
      ur: {
        summary: () => 'ریموٹ ورک، فری لانسنگ اور جدید ڈیجیٹل مہارتوں کی عالمی مانگ میں اضافہ۔',
        narrative: () =>
          'Careers & Remote Work کے مطابق عالمی مارکیٹ میں فری لانسرز اور ریموٹ پروفیشنلز کے لیے سافٹ ویئر، ڈیزائن اور AI اسکلز کے مواقع تیزی سے بڑھ رہے ہیں۔',
        takeaway: () => 'Careers: جدید ڈیجیٹل مہارتیں اور فری لانسنگ بہتر روزگار کا ذریعہ ہیں۔',
      },
    },
  },
  {
    id: 'fitness-wellness',
    label: 'Fitness & Daily Habits',
    categoryTag: 'Lifestyle',
    aliases: ['fitness', 'gym', 'running', 'workout', 'mindfulness', 'habits', 'sleep'],
    regionAffinity: ['global', 'us', 'pk'],
    related: ['Health & Biotech', 'Careers & Remote Work'],
    content: {
      en: {
        summary: () => 'Morning sunlight, brisk zone-2 walks, and consistent sleep anchors boost energy.',
        narrative: () =>
          'In Fitness & Daily Habits, sports scientists reinforce a simple formula: twenty minutes of morning daylight movement and steady hydration outperform complicated weekend routines.',
        takeaway: () => 'Fitness: Short daily morning movement beats irregular intense sessions.',
      },
      ur: {
        summary: () => 'صبح کی چہل قدمی اور متوازن نیند دن بھر کی توانائی کے لیے بہترین عادتیں ہیں۔',
        narrative: () =>
          'Fitness & Daily Habits کے ماہرین کے مطابق صبح بیس منٹ کی تیز واک اور وقت پر نیند پورے دن کی ذہنی تازگی اور صحت کے لیے نہایت مفید ہے۔',
        takeaway: () => 'Fitness: روزانہ ہلکی ورزش اور بہتر نیند صحت مند زندگی کی ضمانت ہیں۔',
      },
    },
  },
];

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findCatalogEntry(topicLabel: string): TopicCatalogEntry | undefined {
  const norm = normalizeText(topicLabel);
  if (!norm) return undefined;

  // 1. Exact label match
  const exact = TOPIC_CATALOG.find((entry) => normalizeText(entry.label) === norm);
  if (exact) return exact;

  // 2. Exact alias match
  const aliasExact = TOPIC_CATALOG.find((entry) =>
    entry.aliases.some((alias) => normalizeText(alias) === norm)
  );
  if (aliasExact) return aliasExact;

  // 3. Substring / word inclusion against label or aliases
  return TOPIC_CATALOG.find(
    (entry) =>
      normalizeText(entry.label).includes(norm) ||
      norm.includes(normalizeText(entry.label)) ||
      entry.aliases.some((alias) => {
        const a = normalizeText(alias);
        return a.includes(norm) || (norm.length >= 3 && norm.includes(a));
      })
  );
}

/**
 * Computes contextual recommendations when search input is empty OR ranks intelligent
 * autocomplete matches like a search engine as the user types.
 */
export function searchTopicRecommendations(
  query: string,
  selectedTopics: string[],
  region: SupportedRegion,
  limit = 7
): TopicSuggestion[] {
  const normSelected = new Set(selectedTopics.map(normalizeText));
  const cleanedQuery = query.trim().replace(/\s+/g, ' ');
  const normQuery = normalizeText(cleanedQuery);

  // Build set of topics strongly related to already-selected topics
  const relatedBoostMap = new Map<string, string>();
  for (const selected of selectedTopics) {
    const entry = findCatalogEntry(selected);
    if (entry) {
      for (const rel of entry.related) {
        if (!relatedBoostMap.has(normalizeText(rel))) {
          relatedBoostMap.set(normalizeText(rel), entry.label);
        }
      }
    }
  }

  // Filter out already selected topics
  const unselected = TOPIC_CATALOG.filter(
    (entry) => !normSelected.has(normalizeText(entry.label))
  );

  if (!normQuery) {
    // Contextual recommendations mode (based on selected topics + region)
    const scored = unselected.map((entry) => {
      let score = 0;
      const relatedSource = relatedBoostMap.get(normalizeText(entry.label));
      if (relatedSource) score += 50;
      if (entry.regionAffinity[0] === region) score += 25;
      else if (entry.regionAffinity.includes(region)) score += 12;

      const hint = relatedSource
        ? `Related to ${relatedSource}`
        : entry.regionAffinity[0] === region && region !== 'global'
          ? `Popular in ${region === 'pk' ? 'Pakistan' : 'United States'}`
          : entry.categoryTag;

      return {
        label: entry.label,
        categoryTag: entry.categoryTag,
        hint,
        isCustomOption: false,
        matchScore: score,
      };
    });

    scored.sort((a, b) => b.matchScore - a.matchScore || a.label.localeCompare(b.label));
    return scored.slice(0, limit);
  }

  // Active search query mode (fuzzy + prefix + alias ranking)
  const queryTokens = normQuery.split(' ').filter(Boolean);
  const results: TopicSuggestion[] = [];

  for (const entry of unselected) {
    const labelNorm = normalizeText(entry.label);
    let score = 0;
    let matchedAlias = '';

    if (labelNorm === normQuery) {
      score = 120;
    } else if (labelNorm.startsWith(normQuery)) {
      score = 100;
    } else if (labelNorm.includes(normQuery)) {
      score = 85;
    } else {
      // Check aliases
      for (const alias of entry.aliases) {
        const a = normalizeText(alias);
        if (a === normQuery) {
          score = Math.max(score, 95);
          matchedAlias = alias;
        } else if (a.startsWith(normQuery)) {
          score = Math.max(score, 80);
          matchedAlias = alias;
        } else if (a.includes(normQuery) || (normQuery.length >= 3 && normQuery.includes(a))) {
          score = Math.max(score, 68);
          matchedAlias = alias;
        }
      }

      // Multi-token partial match
      if (score === 0 && queryTokens.length > 0) {
        const searchable = `${labelNorm} ${entry.categoryTag.toLowerCase()} ${entry.aliases.join(' ')}`;
        const matchedTokens = queryTokens.filter((tok) => searchable.includes(tok));
        if (matchedTokens.length > 0) {
          score = 45 + (matchedTokens.length / queryTokens.length) * 30;
        }
      }
    }

    if (score > 0) {
      if (entry.regionAffinity[0] === region) score += 6;
      const relatedSource = relatedBoostMap.get(labelNorm);
      const hint = matchedAlias
        ? `${entry.categoryTag} · matches "${matchedAlias}"`
        : relatedSource
          ? `Related to ${relatedSource}`
          : entry.categoryTag;

      results.push({
        label: entry.label,
        categoryTag: entry.categoryTag,
        hint,
        isCustomOption: false,
        matchScore: score,
      });
    }
  }

  results.sort((a, b) => b.matchScore - a.matchScore || a.label.localeCompare(b.label));
  const topMatches = results.slice(0, limit - 1);

  // Offer explicit custom-typed topic creation whenever query doesn't match an existing label verbatim
  const exactAlreadySelected = normSelected.has(normQuery);
  const exactInResults = topMatches.some((r) => normalizeText(r.label) === normQuery);

  if (cleanedQuery.length >= 2 && !exactAlreadySelected && !exactInResults) {
    const formattedCustom = cleanedQuery
      .split(' ')
      .map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1) : w.toUpperCase()))
      .join(' ');

    topMatches.unshift({
      label: formattedCustom,
      categoryTag: 'Custom Topic',
      hint: `Add "${formattedCustom}" to your news feed`,
      isCustomOption: true,
      matchScore: 90,
    });
  }

  return topMatches.slice(0, limit);
}

function buildCategoryCoHostReply(
  categoryTag: string,
  topicLabel: string,
  region: SupportedRegion,
  isUrdu: boolean
): string {
  if (isUrdu) {
    switch (categoryTag) {
      case 'Technology':
      case 'Hardware':
        return `جی ہاں، اور دلچسپ بات یہ ہے کہ ${topicLabel} اب صرف بڑی کمپنیوں تک محدود نہیں رہا — عام صارفین اور ڈویلپرز بھی روزمرہ کاموں میں اس کا فائدہ اٹھا رہے ہیں۔`;
      case 'Finance':
      case 'Economy':
      case 'Business':
        return `بالکل درست! سننے والوں کے لیے اہم نکتہ یہ ہے کہ جلد بازی کے بجائے مارکیٹ کے بنیادی رجحانات اور لانگ ٹرم اسٹریٹجی پر نظر رکھی جائے۔`;
      case 'Sports':
        return `اور واقعی شائقین کے لیے یہی اصل مزہ ہے — آنے والے میچز میں کھلاڑیوں کی فارم اور ٹیم حکمتِ عملی سب کی توجہ کا مرکز رہے گی۔`;
      case 'Regional':
        return `یہ پیش رفت واقعی حوصلہ افزا ہے، کیونکہ مقامی کاروبار اور نوجوان پروفیشنلز دونوں کے لیے اس سے نئے مواقع پیدا ہو رہے ہیں۔`;
      default:
        return `جی بالکل، اور ${topicLabel} کے حوالے سے یہ تبدیلی آنے والے دنوں میں مزید واضح ہو جائے گی — ہم اس پر نظر رکھے ہوئے ہیں۔`;
    }
  }

  switch (categoryTag) {
    case 'Technology':
    case 'Hardware':
      return `Right, and what makes this exciting for everyday listeners is how quickly ${topicLabel} is moving out of research labs and straight into fast, practical tools on our phones and laptops.`;
    case 'Finance':
    case 'Economy':
    case 'Business':
      return `Exactly — and the smart takeaway here isn't chasing overnight headlines, it's watching where steady institutional demand and real productivity are actually compounding.`;
    case 'Sports':
      return `Honestly, that's what keeps fans hooked! Form, squad rotation, and tactical decisions right now are setting up some thrilling matchups ahead.`;
    case 'Regional':
      return `That's a huge signal for the ${region === 'pk' ? 'local tech and business community' : 'broader economy'} — steady momentum like this creates real opportunities on the ground.`;
    default:
      return `And that's why keeping ${topicLabel} on your radar pays off — small shifts early in the week often turn into the biggest talking points by the weekend.`;
  }
}

/**
 * Generates tailored editorial & podcast dialogue copy for any topic
 * (matched catalog entry OR completely custom user input) in either English or Urdu.
 */
export function synthesizeCustomTopicBrief(
  topicLabel: string,
  region: SupportedRegion,
  city: string,
  isUrdu: boolean
): SynthesizedTopicBrief {
  const cleanLabel = topicLabel.trim();
  const matched = findCatalogEntry(cleanLabel);

  if (matched) {
    const langBlock = isUrdu ? matched.content.ur : matched.content.en;
    return {
      topicLabel: cleanLabel,
      summary: langBlock.summary(region, city),
      narrative: langBlock.narrative(region, city),
      coHostReply: buildCategoryCoHostReply(matched.categoryTag, cleanLabel, region, isUrdu),
      takeaway: langBlock.takeaway(region),
    };
  }

  const regionNameEn =
    region === 'pk' ? 'Pakistan and South Asia' : region === 'us' ? 'United States' : 'global';
  const regionNameUr =
    region === 'pk' ? 'پاکستان اور خطے' : region === 'us' ? 'امریکہ' : 'عالمی سطح';

  if (isUrdu) {
    return {
      topicLabel: cleanLabel,
      summary: `${cleanLabel} کے حوالے سے ${regionNameUr} کی تازہ پیش رفت اور اہم نکات۔`,
      narrative: `${cleanLabel} پر آپ کی خصوصی اپڈیٹ: ${regionNameUr} میں ${cleanLabel} سے جڑے تازہ معاملات اور ماہرین کے تجزیوں کے مطابق آج اس شعبے میں نئی سرگرمی اور اہم رجحانات سامنے آ رہے ہیں۔`,
      coHostReply: `جی ہاں، اور خاص بات یہ ہے کہ ${cleanLabel} جیسے موضوعات پر بروقت نظر رکھنے سے آپ کو پورے ہفتے کی اہم تبدیلیوں کا اندازہ پہلے ہی ہو جاتا ہے۔`,
      takeaway: `${cleanLabel}: ${regionNameUr} میں تازہ پیش رفت اور اہم رجحانات شامل ہیں۔`,
    };
  }

  return {
    topicLabel: cleanLabel,
    summary: `Latest ${regionNameEn} developments and key signals in ${cleanLabel}.`,
    narrative: `Let's dive into your custom topic, ${cleanLabel}: across ${regionNameEn} headlines right now, observers are tracking fresh momentum, practical breakthroughs, and shifting conversations shaping ${cleanLabel} this week.`,
    coHostReply: `For sure — and that's the beauty of tracking ${cleanLabel} directly in your morning feed: you catch the signal early without having to scroll through ten different outlets.`,
    takeaway: `${cleanLabel}: Curated ${regionNameEn} update included in today's briefing.`,
  };
}

interface CityClimateProfile {
  temp: number;
  high: number;
  low: number;
  conditionEn: string;
  conditionUr: string;
  rain: number;
}

const KNOWN_CITY_WEATHER: Array<{ keys: string[]; climate: CityClimateProfile }> = [
  {
    keys: ['karachi'],
    climate: { temp: 84, high: 90, low: 74, conditionEn: 'Warm & Coastal Breeze', conditionUr: 'گرم اور سمندری ہوا', rain: 5 },
  },
  {
    keys: ['lahore'],
    climate: { temp: 79, high: 88, low: 66, conditionEn: 'Sunny & Clear', conditionUr: 'دھوپ اور صاف مطلع', rain: 5 },
  },
  {
    keys: ['islamabad', 'rawalpindi'],
    climate: { temp: 71, high: 79, low: 57, conditionEn: 'Mild & Partly Cloudy', conditionUr: 'خوشگوار اور ہلکے بادل', rain: 15 },
  },
  {
    keys: ['peshawar'],
    climate: { temp: 74, high: 83, low: 60, conditionEn: 'Clear & Pleasant', conditionUr: 'صاف اور خوشگوار موسم', rain: 10 },
  },
  {
    keys: ['quetta'],
    climate: { temp: 58, high: 69, low: 43, conditionEn: 'Crisp & Breezy', conditionUr: 'خنک اور تیز ہوا', rain: 10 },
  },
  {
    keys: ['dubai', 'abu dhabi', 'doha', 'riyadh'],
    climate: { temp: 88, high: 95, low: 76, conditionEn: 'Bright & Dry Sunshine', conditionUr: 'تیز دھوپ اور خشک موسم', rain: 0 },
  },
  {
    keys: ['london', 'manchester', 'edinburgh'],
    climate: { temp: 53, high: 59, low: 46, conditionEn: 'Cool & Overcast', conditionUr: 'سرد اور ابر آلود', rain: 35 },
  },
  {
    keys: ['new york', 'nyc', 'boston', 'chicago'],
    climate: { temp: 57, high: 64, low: 48, conditionEn: 'Crisp & Mostly Clear', conditionUr: 'خوشگوار اور صاف آسمان', rain: 10 },
  },
  {
    keys: ['san francisco', 'oakland', 'san jose'],
    climate: { temp: 61, high: 68, low: 53, conditionEn: 'Sunny & Mild', conditionUr: 'روشن دھوپ اور معتدل', rain: 10 },
  },
  {
    keys: ['seattle', 'vancouver'],
    climate: { temp: 52, high: 58, low: 45, conditionEn: 'Cool & Light Mist', conditionUr: 'سرد اور ہلکی دھند', rain: 40 },
  },
  {
    keys: ['austin', 'dallas', 'miami', 'los angeles'],
    climate: { temp: 77, high: 84, low: 65, conditionEn: 'Warm & Mostly Sunny', conditionUr: 'گرم اور خوشگوار دھوپ', rain: 10 },
  },
  {
    keys: ['toronto', 'montreal'],
    climate: { temp: 49, high: 56, low: 41, conditionEn: 'Brisk & Partly Sunny', conditionUr: 'خنک اور ہلکی دھوپ', rain: 15 },
  },
  {
    keys: ['tokyo', 'seoul', 'singapore'],
    climate: { temp: 68, high: 75, low: 59, conditionEn: 'Mild & Clear Skies', conditionUr: 'معتدل اور صاف موسم', rain: 15 },
  },
];

export function getCityWeatherSnapshot(
  city: string,
  region: SupportedRegion,
  isUrdu: boolean
): WeatherSnapshot {
  const norm = normalizeText(city);
  const matched = KNOWN_CITY_WEATHER.find((entry) =>
    entry.keys.some((k) => norm.includes(k))
  );

  if (matched) {
    const c = matched.climate;
    return {
      location: city,
      temp: c.temp,
      high: c.high,
      low: c.low,
      condition: isUrdu ? c.conditionUr : c.conditionEn,
      precipitationChance: c.rain,
    };
  }

  // Deterministic climate baseline derived from city characters + region
  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) % 1000;
  }

  const baseTemp = region === 'pk' ? 72 + (hash % 15) : region === 'us' ? 56 + (hash % 20) : 58 + (hash % 18);
  const rain = (hash % 4) * 10;
  const conditionPair =
    rain >= 30
      ? { en: 'Scattered Clouds', ur: 'جزوی ابر آلود' }
      : baseTemp >= 78
        ? { en: 'Warm & Bright', ur: 'گرم اور روشن' }
        : { en: 'Clear & Pleasant', ur: 'صاف اور خوشگوار' };

  return {
    location: city,
    temp: baseTemp,
    high: baseTemp + 8,
    low: baseTemp - 11,
    condition: isUrdu ? conditionPair.ur : conditionPair.en,
    precipitationChance: rain,
  };
}
