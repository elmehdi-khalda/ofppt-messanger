// Localization (English / Arabic) + Canvas2D RTL Arabic text renderer for Messenger

const STORAGE_KEY = "messenger_lang";
const VALID_LANGS = new Set(["en", "ar"]);

function readInitialLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_LANGS.has(saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return "en";
}

let currentLang = typeof window !== "undefined" ? readInitialLang() : "en";
const listeners = new Set();

function syncDocumentLang() {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = currentLang;
    document.documentElement.classList.toggle("is-arabic", currentLang === "ar");
  }
}

syncDocumentLang();

export function getLang() {
  return currentLang;
}

export function isArabic() {
  return currentLang === "ar";
}

export function setLang(lang) {
  if (!VALID_LANGS.has(lang) || lang === currentLang) return;
  currentLang = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
  syncDocumentLang();
  listeners.forEach((cb) => {
    try {
      cb(currentLang);
    } catch (err) {
      console.warn("Language listener error:", err);
    }
  });
}

export function toggleLang() {
  setLang(currentLang === "ar" ? "en" : "ar");
  return currentLang;
}

export function onLanguageChange(cb) {
  if (typeof cb !== "function") return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getCreditText() {
  if (currentLang === "ar") {
    return "أُعيد إنشاؤه بواسطة El Mehdi Khalda باستخدام متصفح Gravity و Google AI Studio (Gemini 4 Hydrogen)";
  }
  return "Re-created by El Mehdi Khalda using Gravity browser and Google AI Studio (Gemini 4 Hydrogen)";
}

export function containsArabic(str) {
  return typeof str === "string" && /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(str);
}

// Complete English -> Arabic translation dictionary covering every menu label,
// intro monologue, zone title, quest, NPC name, NPC dialogue, checklist, and end screen.
const TRANSLATIONS_RAW = {
  // Menu button & intro
  "ENTER": "دخول",
  "ENTER ": "دخول",
  "BEGIN": "ابدأ",
  "MESSENGER": "الرسّال",
  "Looks like I slept in... I better start today's deliveries.":
    "يبدو أنني نمتُ طويلاً... من الأفضل أن أبدأ توصيلات اليوم.",
  "I've got five on the list. Hopefully they're easy to find.":
    "لديّ خمس توصيلات في القائمة. آمل أن يكون العثور عليها سهلاً.",
  "Alright, I better get going.":
    "حسناً، يجدر بي الانطلاق الآن.",

  // Zone titles
  "Main Square": "الساحة الرئيسية",
  "Capital Corp.": "شركة كابيتال",
  "Smelly Falls": "الشلالات الكريهة",
  "Red Cliff House": "بيت الجرف الأحمر",
  "The Forest": "الغابة",
  "Lucero Graveyard": "مقبرة لوسيرو",
  "Man's Cave": "كهف الرجل",
  "Mountain Temple": "معبد الجبل",
  "Scully's Beach": "شاطئ سكالي",

  // Quest UI labels & shared strings
  "CHECKLIST:": "قائمة المهام:",
  "Next Up": "المهمة التالية",
  "next up": "المهمة التالية",
  "Package Received": "تم استلام الطرد",
  "Completed": "مكتمل",
  "CONGRATULATIONS! ANOTHER SUCCESSFUL DELIVERY COMPLETED":
    "تهانينا! اكتملت عملية توصيل ناجحة أخرى",
  "Unnamed NPC": "شخصية غير معروفة",
  "No dialog text provided": "لا يوجد نص حوار",
  "No quest text provided": "لا يوجد نص مهمة",
  "GO BACK TO THE MAN IN THE CAVE AND DELIVER THE CLOTHES":
    "عُد إلى الرجل في الكهف وأوصِل إليه الملابس",

  // Quest 1: Falling off the corporate ladder
  "Falling off the corporate ladder": "السقوط من السلم الوظيفي",
  "Thank god you're here! I sent a letter to my boss earlier, but I need to get it back before he sees it...":
    "الحمد لله أنك هنا! أرسلتُ رسالة إلى مديري قبل قليل، لكن عليّ استعادتها قبل أن يراها...",
  "He lives at the red cliff house. Do you think he's read it yet?":
    "إنه يسكن في بيت الجرف الأحمر. هل تظن أنه قرأها بالفعل؟",
  "Find the red cliff house and get the letter back":
    "ابحث عن بيت الجرف الأحمر واستعد الرسالة",
  "One of my employees wrote this? I can't believe it... this... is...":
    "أحد موظفيّ كتب هذا؟ لا أصدق ذلك... هذا... هذا...",
  "...hilarious. Wow, he's really roasting me. Maybe he's manager material after all...":
    "...مضحك جداً! يا إلهي، إنه يسخر مني بذكاء. ربما يصلح ليكون مديراً بعد كل شيء...",
  "Can you take this note back to him? He works in the main square.":
    "هل يمكنك إعادة هذه الملاحظة إليه؟ إنه يعمل في الساحة الرئيسية.",
  "TAKE THE BOSS'S NOTE TO THE OFFICE WORKER IN THE MAIN SQUARE":
    "أوصِل ملاحظة المدير إلى موظف المكتب في الساحة الرئيسية",
  "I'm getting... promoted?": "هل سأحصل على... ترقية؟",
  "Wow, who would have known that acting on my lowest instincts would help me advance in the corporate world.":
    "يا للعجب! من كان يظن أن التصرف باندفاع سيساعدني على الصعود في عالم الشركات.",

  // Quest 2: A man who's hiding from something
  "A man who's hiding from something": "رجل يختبئ من شيء ما",
  "Hey there! Can you please take this postcard to my wife? She sells flowers in the main square.":
    "مرحباً! هل يمكنك إيصال هذه البطاقة البريدية إلى زوجتي؟ إنها تبيع الزهور في الساحة الرئيسية.",
  "I'd give it to her myself but I... uh... have a bad knee at the moment...":
    "كنتُ سأعطيها إياها بنفسي، لكن... آه... ركبتي تؤلمني هذه الأيام...",
  "TAKE THE CAVE MAN'S POSTCARD TO THE WOMAN IN THE MAIN SQUARE":
    "أوصِل البطاقة البريدية لرجل الكهف إلى المرأة في الساحة الرئيسية",
  "Oh, a postcard from my husband!": "أوه، بطاقة بريدية من زوجي!",
  "He's on an overseas business trip at the moment, visiting all kinds of exotic places!":
    "إنه في رحلة عمل خارج البلاد حالياً، يزور شتى الأماكن الغريبة!",
  "Look, between you and me, I know he's living in a cave in the forest... I hope his midlife crisis passes soon...":
    "اسمع، بيني وبينك، أعلم أنه يعيش في كهف بالغابة... آمل أن تمر أزمة منتصف العمر هذه قريباً...",
  "Would you mind bringing him these clean clothes? Don't say they're from me. Just tell him he won a prize.":
    "هل تمانع في إيصال هذه الملابس النظيفة إليه؟ لا تقل إنها مني، فقط أخبره أنه ربح جائزة.",
  "TAKE THE CLEAN CLOTHES TO THE MAN IN THE CAVE":
    "أوصِل الملابس النظيفة إلى الرجل في الكهف",
  "Wow, another prize?": "واو، جائزة أخرى؟",
  "Just in time, too. I'm down to my last pair of underwear.":
    "في الوقت المناسب تماماً، لم يتبقّ لي سوى قطعة واحدة من الملابس الداخلية.",

  // Quest 3: Scientists and mixed-up deliveries
  "Scientists and mixed-up deliveries": "علماء وطرود مختلطة",
  "Hey, can you help me with something? We're short on staff lately and, well, some of our mail went to the wrong address by mistake...":
    "مرحباً، هل يمكنك مساعدتي في أمر ما؟ نعاني نقصاً في الموظفين مؤخراً، وبعض بريدنا ذهب إلى العنوان الخطأ بالصدفة...",
  "Go find Doctor Frieb and see if he's received any packages lately. He lives at the base of the mountain temple.":
    "اذهب وابحث عن الدكتور فريب وتأكد إن كان قد استلم أي طرود مؤخراً. إنه يسكن عند سفح معبد الجبل.",
  "FIND DOCTOR FRIEB AT THE BASE OF THE MOUNTAIN TEMPLE":
    "ابحث عن الدكتور فريب عند سفح معبد الجبل",
  'Hello! Yes, I opened some mail by mistake earlier. A "planet gravity data analysis", or something...':
    'مرحباً! نعم، فتحتُ بريداً بالخطأ قبل قليل. "تحليل بيانات جاذبية الكوكب"، أو شيء من هذا القبيل...',
  "They probably mixed me up with Doctor Frebi at Capital Corp...":
    "لا بد أنهم خلطوا بيني وبين الدكتورة فريبي في شركة كابيتال...",
  "...wait, does that mean MY ORDER went to Dr Frebi? Oh no!!!":
    "...انتظر، هل يعني ذلك أن طلبي ذهب إلى د. فريبي؟ يا إلهي!!!",
  "I... uh... ordered the wrong thing anyway... Tell her I don't need it anymore...":
    "أنا... آه... طلبتُ الشيء الخطأ على أي حال... أخبرها أنني لم أعد بحاجة إليه...",
  "TAKE THE GRAVITY DATA ANALYSIS TO DOCTOR FREBI, AT CAPITAL CORP":
    "أوصِل تحليل بيانات الجاذبية إلى الدكتورة فريبي في شركة كابيتال",
  "Oh hey, you work for the delivery company? I've been meaning to talk to you guys...":
    "أوه مرحباً، هل تعمل لدى شركة التوصيل؟ كنتُ أرغب في التحدث إليكم...",
  "Do you know why I received 63 packets of instant noodles? Was that meant to go to the grocery store or something?":
    "هل تعلم لماذا استلمتُ 63 عبوة من النودلز الفورية؟ هل كانت مخصصة للبقالة أم ماذا؟",
  "You don't know anything about that? Oh well. Thanks for the package.":
    "لا تعرف شيئاً عن ذلك؟ حسناً لا بأس. شكراً على الطرد.",

  // Quest 4: An offering to the mountain temple
  "An offering to the mountain temple": "قربان إلى معبد الجبل",
  "Excuse me, could you please take this offering up to the mountain temple for me?":
    "عفواً، هل يمكنك صعود هذا القربان إلى معبد الجبل من أجلي؟",
  "I have trouble making it up the slope by myself these days.":
    "أجد صعوبة في تسلق المنحدر وحدي هذه الأيام.",
  "TAKE THE OLD WOMAN'S OFFERING TO THE MOUNTAIN TEMPLE":
    "أوصِل قربان المرأة العجوز إلى معبد الجبل",
  "Oh, pastries and sake?": "أوه، معجنات وشراب الساكي؟",
  "My favourite.": "المفضلان لديّ.",

  // Quest 5: A note lost at sea
  "A note lost at sea": "رسالة ضائعة في البحر",
  "Check this out! I was diving for oysters earlier and found these old lock boxes buried in the sand.":
    "انظر إلى هذا! كنتُ أغوص بحثاً عن المحار قبل قليل ووجدتُ هذه الصناديق القديمة مدفونة في الرمل.",
  "One of them had a letter inside. It's a bit wet, but I can make out the name Dave at the top.":
    "كان في أحدها رسالة. إنها مبللة قليلاً، لكنني أستطيع قراءة اسم ديف في الأعلى.",
  "Pretty crazy huh? I know a guy called Dave. Do you think it could be the same one?":
    "أمر مذهل أليس كذلك؟ أعرف شخصاً يُدعى ديف. هل تظن أنه نفس الشخص؟",
  "He's probably down at smelly falls, if you want to take it to him.":
    "من المحتمل أنه هناك عند الشلالات الكريهة، إذا أردتَ إيصالها إليه.",
  "TAKE THE MYSTERY LETTER TO DAVE AT SMELLY FALLS":
    "أوصِل الرسالة الغامضة إلى ديف عند الشلالات الكريهة",
  "A letter for me? From under the sea? The one who wrote it... is me!":
    "رسالة لي؟ من تحت البحر؟ الشخص الذي كتبها... هو أنا!",
  "Let's see what I wrote to myself all those years ago...":
    "دعني أرى ما كتبتُه لنفسي قبل كل تلك السنوات...",
  '"Dear Future Dave..."': '"عزيزي ديف المستقبلي..."',
  '"Keep practicing every day..."': '"واصل التدرب كل يوم..."',
  '"Get plenty of sunshine..."': '"احصل على الكثير من أشعة الشمس..."',
  '"Take care of your hair. Let it grow wild and free. Your hair is your soul and the most defining feature of your personality."':
    '"اعتنِ بشعرك. اتركه ينمو بحرية وانطلاق. شعرك هو روحك وأكثر ما يميز شخصيتك."',
  "Well...": "حسناً...",
  "...two out of three ain't bad.": "...اثنتان من ثلاث ليستا سيئتين.",

  // NPC Names
  "Walking Man": "الرجل الماشي",
  "Office Worker": "موظف المكتب",
  "Shop Keeper": "صاحب المتجر",
  "Cave Man": "رجل الكهف",
  "Boss": "المدير",
  "Flower Lady": "بائعة الزهور",
  "Young Kid": "الفتى الصغير",
  "Hacker Girl": "فتاة البرمجة",
  "Factory Worker": "عامل المصنع",
  "Tengo": "تينغو",
  "Doctor Frebi": "الدكتورة فريبي",
  "Getave": "غيتاف",
  "Pale Man": "الرجل الشاحب",
  "Doctor Frieb": "الدكتور فريب",
  "Captain Steve": "الكابتن ستيف",
  "Mountain Guy": "رجل الجبل",
  "Old Woman": "المرأة العجوز",
  "Dave the Musician": "ديف الموسيقي",
  "Fox": "الثعلب",
  "Owl": "البومة",

  // NPC Idle & Bubble dialogues
  "Sorry, I'm on my lunch break.": "عذراً، أنا في استراحة الغداء.",
  "Senior associate executive chief vice director...": "نائب المدير التنفيذي المساعد الأول...",
  "It has a nice ring to it, don't you think?": "له وقع رائع، ألا توافقني؟",
  "Have you seen my daughter? I thought she'd be home by now...":
    "هل رأيتَ ابنتي؟ ظننتُ أنها ستكون في المنزل الآن...",
  "Maybe I should just call in sick...": "ربما عليّ الاتصال لأخذ إجازة مرضية...",
  "Oh my...": "يا إلهي...",
  "Tulips can take a while to bloom.": "قد يستغرق تفتح أزهار التوليب بعض الوقت.",
  "I think I hear my dad calling...": "أظن أنني أسمع أبي ينادي...",
  "Hello.": "مرحباً.",
  "Have you heard of a thing called three.js?": "هل سمعتَ عن شيء يُدعى three.js؟",
  "Well... I suppose most people don't know about 3D experiences.":
    "حسناً... أفترض أن معظم الناس لا يعرفون عن التجارب ثلاثية الأبعاد.",
  "They're an art form that combines creativity and technology.":
    "إنها شكل فني يجمع بين الإبداع والتقنية.",
  "It's like painting, but with code!": "الأمر يشبه الرسم، ولكن بالكود البرمجي!",
  "Shipments in... shipments out...": "شحنات تدخل... وشحنات تخرج...",
  "The new guy is late again.": "الموظف الجديد متأخر مجدداً.",
  "We'll need to build here... here... and also here...":
    "سنحتاج إلى البناء هنا... وهنا... وهنا أيضاً...",
  "I think I've seen you somewhere before...": "أظن أنني رأيتُك في مكان ما من قبل...",
  "Let's see... First I'll need to calculate the radius of the bike tire...":
    "لنرَ... أولاً عليّ حساب نصف قطر إطار الدراجة...",
  "Come on... open up...": "هيا... انفتح...",
  "Do you hear that sound? Silence...": "هل تسمع ذلك الصوت؟ إنه الصمت...",
  "I mean, there's the wind chimes too, but it's mostly silence...":
    "أعني، هناك أجراس الرياح أيضاً، لكنه في الغالب صمت...",
  "Thank you for delivering my offering.": "شكراً لك على إيصال قرباني.",
  "Have you heard this one before?": "هل سمعتَ هذه المقطوعة من قبل؟",
  "hello there": "أهلاً بك",
  "how are you?": "كيف حالك؟",

  // End screen
  "YOU MADE IT!": "لقد فعلتها!",
  "YOU FINISHED ALL THE DELIVERIES!": "لقد أنهيتَ جميع التوصيلات!",
  "STAY AND EXPLORE THE WORLD, OR REFRESH YOUR BROWSER TO START AGAIN.":
    "ابقَ واستكشف العالم، أو أعد تحميل المتصفح للبدء من جديد.",
  "CREATED IN 2025 BY VICENTE LUCENDO AND MICHAEL SUNGAILA. MUSIC BY KEVIN COLOMBIN.":
    "صُنع عام 2025 بواسطة فيسنتي لوسيندو ومايكل سونغايلا. الموسيقى لـ كيفن كولومبين.",
  ">CONTINUE": "> متابعة",
  "continue": "متابعة",
  "Seems like WebGL2 is not supported by your browser 😰 Please update it to access the experience.":
    "يبدو أن متصفحك لا يدعم WebGL2 😰 يرجى تحديثه للاستمتاع بالتجربة.",

  // Vehicles & Hang Glider
  "Fly UFO": "قيادة الصحن الطائر",
  "Exit UFO": "النزول من الصحن الطائر",
  "Board Boat": "ركوب القارب",
  "Exit Boat": "النزول من القارب",
  "Ride Bicycle": "ركوب الدراجة",
  "Exit Bicycle": "النزول من الدراجة",
  "Drive": "قيادة",
  "Deploy Glider": "فتح المظلة الشراعية",
  "Stow Glider": "إغلاق المظلة الشراعية",
  "Fly": "طيران",
  "Steer": "توجيه",
  "Up": "صعود",
  "Down": "هبوط",
  "Exit": "نزول",
  "Jump": "قفز",
  "Glider": "مظلة",
  "Space": "مسافة",
  "Ctrl": "Ctrl",
};

// Build case-insensitive normalized map so .toUpperCase() calls or spacing variations still resolve
const NORMALIZED_MAP = new Map();
Object.entries(TRANSLATIONS_RAW).forEach(([key, val]) => {
  NORMALIZED_MAP.set(key, val);
  NORMALIZED_MAP.set(key.trim().toLowerCase(), val);
  NORMALIZED_MAP.set(key.trim().replace(/\s+/g, " ").toLowerCase(), val);
});

export function t(text, forceArabic = false) {
  if (typeof text !== "string" || !text.length) return text;
  if (!forceArabic && currentLang !== "ar") return text;

  if (NORMALIZED_MAP.has(text)) return NORMALIZED_MAP.get(text);
  const norm = text.trim().replace(/\s+/g, " ").toLowerCase();
  if (NORMALIZED_MAP.has(norm)) return NORMALIZED_MAP.get(norm);
  return text;
}

export function getTranslationKeys() {
  return Object.keys(TRANSLATIONS_RAW);
}

// Parse rich formatting tags used in checklist / endScreen: {#size(N)}, {#colorf(r,g,b,a)}, {#strike(true/false)}
const TAG_SPLIT_REGEX = /(\{#[\s\S]*?\})/g;

function parseTaggedParagraphs(inputText, baseSize, baseColor) {
  let curSize = baseSize;
  let curColor = baseColor || "#0f0f0f";
  let curStrike = false;

  const paragraphs = [[]];
  const tokens = String(inputText || "").split(TAG_SPLIT_REGEX);

  for (const token of tokens) {
    if (!token) continue;
    if (token.startsWith("{#") && token.endsWith("}")) {
      const inner = token.slice(2, -1);
      const cmds = inner.split(";");
      for (const rawCmd of cmds) {
        const cmd = rawCmd.trim();
        if (!cmd) continue;
        const sizeMatch = cmd.match(/^size\(([^)]+)\)$/i);
        if (sizeMatch) {
          const parsed = parseFloat(sizeMatch[1]);
          if (Number.isFinite(parsed) && parsed > 0) curSize = parsed;
          continue;
        }
        const colorfMatch = cmd.match(/^colorf\(([^)]+)\)$/i);
        if (colorfMatch) {
          const parts = colorfMatch[1].split(",").map((n) => parseFloat(n.trim()));
          if (parts.length >= 3 && parts.every(Number.isFinite)) {
            const r = Math.round(Math.max(0, Math.min(1, parts[0])) * 255);
            const g = Math.round(Math.max(0, Math.min(1, parts[1])) * 255);
            const b = Math.round(Math.max(0, Math.min(1, parts[2])) * 255);
            const a = parts.length >= 4 && Number.isFinite(parts[3]) ? parts[3] : 1;
            curColor = `rgba(${r}, ${g}, ${b}, ${a})`;
          }
          continue;
        }
        const strikeMatch = cmd.match(/^strike\(([^)]+)\)$/i);
        if (strikeMatch) {
          curStrike = strikeMatch[1].trim().toLowerCase() === "true";
        }
      }
      continue;
    }

    const lines = token.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        paragraphs.push([]);
      }
      if (lines[i].length > 0) {
        paragraphs[paragraphs.length - 1].push({
          text: lines[i],
          size: curSize,
          color: curColor,
          strike: curStrike,
        });
      } else if (paragraphs[paragraphs.length - 1].length === 0) {
        // Carry active size on empty line so blank line height matches {#size(...)}
        paragraphs[paragraphs.length - 1]._emptySize = curSize;
      }
    }
  }

  return paragraphs;
}

const ARABIC_FONT_FAMILY = `"Cairo", "Noto Sans Arabic", "Geeza Pro", "Tahoma", system-ui, sans-serif`;

function makeFontDecl(fontPx, bold = true) {
  return `${bold ? "700" : "600"} ${fontPx.toFixed(2)}px ${ARABIC_FONT_FAMILY}`;
}

/**
 * Renders Arabic (or BiDi) text onto a high-DPI Canvas2D matching Messenger's
 * meshText coordinate origin, boundingBox, and _fontMetrics layout conventions.
 */
export function renderArabicTextToCanvas(options = {}) {
  const {
    text = "",
    size = 1,
    width = 15,
    color = "#ffffff",
    align = "left",
    lineHeight = 1.2,
    shadow = false,
    shadowX = 0.05,
    shadowY = 0.05,
    shadowColor = "#000000",
    font = "",
    name = "",
  } = options;

  const isWorldSpace = size < 8;
  const dpr =
    typeof window !== "undefined" ? Math.min(3, Math.max(2, window.devicePixelRatio || 2)) : 2;
  const pxPerWorld = isWorldSpace
    ? Math.min(2048, (64 * dpr) / Math.max(0.05, size))
    : dpr;

  const isZoneTitle = font === "planet.font" || String(name).startsWith("Title:");
  const isButton = font === "heading.font" && isWorldSpace;
  const isChecklist = String(name).toLowerCase().includes("checklist");
  const boldWeight = font === "heading.font" || isZoneTitle || isChecklist || isButton;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  const maxWidthWorld = Math.max(size, width || 15);
  const maxWidthPx = maxWidthWorld * pxPerWorld;
  const parsedParagraphs = parseTaggedParagraphs(text, size, color);

  // Word-wrap each paragraph to fit within maxWidthPx
  const visualLines = [];
  for (const para of parsedParagraphs) {
    if (para.length === 0) {
      visualLines.push({
        runs: [],
        plainText: "",
        maxSize: para._emptySize || size,
        color,
        strike: false,
        widthPx: 0,
      });
      continue;
    }

    // Merge consecutive runs sharing identical formatting before wrapping
    const mergedRuns = [];
    for (const run of para) {
      const prev = mergedRuns[mergedRuns.length - 1];
      if (
        prev &&
        prev.size === run.size &&
        prev.color === run.color &&
        prev.strike === run.strike
      ) {
        prev.text += run.text;
      } else {
        mergedRuns.push({ ...run });
      }
    }

    // Word-wrap by tokens across runs
    let curLineRuns = [];
    let curLineWidth = 0;

    const flushLine = () => {
      if (curLineRuns.length === 0) return;
      const trimmedLast = curLineRuns[curLineRuns.length - 1].text.replace(/\s+$/, "");
      curLineRuns[curLineRuns.length - 1].text = trimmedLast;
      let w = 0;
      let maxS = size;
      let plain = "";
      for (const r of curLineRuns) {
        ctx.font = makeFontDecl(r.size * pxPerWorld, boldWeight);
        w += ctx.measureText(r.text).width;
        if (r.size > maxS) maxS = r.size;
        plain += r.text;
      }
      visualLines.push({
        runs: curLineRuns,
        plainText: plain,
        maxSize: maxS,
        color: curLineRuns[0].color,
        strike: curLineRuns.every((r) => r.strike),
        widthPx: w,
      });
      curLineRuns = [];
      curLineWidth = 0;
    };

    for (const run of mergedRuns) {
      ctx.font = makeFontDecl(run.size * pxPerWorld, boldWeight);
      const words = run.text.split(/(\s+)/);
      for (const token of words) {
        if (!token) continue;
        const isSpace = /^\s+$/.test(token);
        if (isSpace && curLineRuns.length === 0) continue;

        const tokW = ctx.measureText(token).width;
        if (!isSpace && curLineRuns.length > 0 && curLineWidth + tokW > maxWidthPx * 0.96) {
          flushLine();
        }
        const prev = curLineRuns[curLineRuns.length - 1];
        if (
          prev &&
          prev.size === run.size &&
          prev.color === run.color &&
          prev.strike === run.strike
        ) {
          prev.text += token;
        } else {
          curLineRuns.push({
            text: token,
            size: run.size,
            color: run.color,
            strike: run.strike,
          });
        }
        curLineWidth += tokW;
      }
    }
    flushLine();
  }

  if (visualLines.length === 0) {
    visualLines.push({
      runs: [],
      plainText: "",
      maxSize: size,
      color,
      strike: false,
      widthPx: 0,
    });
  }

  // Compute exact pixel/world bounds
  const outlineWorld = isZoneTitle ? size * 0.08 : 0;
  const shadowAbsX = shadow ? Math.abs(shadowX) * size : 0;
  const shadowAbsY = shadow ? Math.abs(shadowY) * size : 0;
  const padWorldX = Math.max(size * 0.14, outlineWorld + shadowAbsX + size * 0.06);
  const padWorldTop = Math.max(size * 0.12, outlineWorld + size * 0.08);
  const padWorldBottom = Math.max(size * 0.18, outlineWorld + shadowAbsY + size * 0.08);

  const longestLineWorld = visualLines.reduce(
    (acc, l) => Math.max(acc, l.widthPx / pxPerWorld),
    size * 0.5,
  );

  // Checklist fills width so RTL items right-align cleanly inside the card
  const contentWidthWorld = isChecklist
    ? Math.max(longestLineWorld, maxWidthWorld)
    : longestLineWorld;
  const quadWWorld = contentWidthWorld + (isChecklist ? 0 : padWorldX * 2);

  const effLineHeight = Math.max(lineHeight || 1.15, 1.24);
  const ascentRatio = 0.88;
  const descentRatio = 0.34;

  // Baseline positions in world coordinates: line 0 baseline sits at y = 0
  let curYWorld = 0;
  for (let i = 0; i < visualLines.length; i++) {
    visualLines[i].baselineYWorld = curYWorld;
    if (i < visualLines.length - 1) {
      const stepWorld = visualLines[i + 1].maxSize * effLineHeight;
      curYWorld -= stepWorld;
    }
  }

  const firstSize = visualLines[0].maxSize;
  const lastLine = visualLines[visualLines.length - 1];
  const maxYWorld = firstSize * ascentRatio + padWorldTop;
  const minYWorld = lastLine.baselineYWorld - lastLine.maxSize * descentRatio - padWorldBottom;
  const quadHWorld = Math.max(0.001, maxYWorld - minYWorld);

  const minXWorld = align === "center" ? -quadWWorld * 0.5 : 0;
  const maxXWorld = align === "center" ? quadWWorld * 0.5 : quadWWorld;

  const canvasW = Math.min(4096, Math.max(4, Math.ceil(quadWWorld * pxPerWorld)));
  const canvasH = Math.min(4096, Math.max(4, Math.ceil(quadHWorld * pxPerWorld)));
  canvas.width = canvasW;
  canvas.height = canvasH;

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.direction = "rtl";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const drawXAlign = align === "center" ? "center" : "right";
  ctx.textAlign = drawXAlign;

  const drawAnchorX =
    drawXAlign === "center"
      ? canvasW * 0.5
      : canvasW - (isChecklist ? size * 0.04 : padWorldX) * pxPerWorld;

  for (const line of visualLines) {
    if (!line.plainText) continue;
    const canvasY = (maxYWorld - line.baselineYWorld) * pxPerWorld;
    const fontPx = line.maxSize * pxPerWorld;
    ctx.font = makeFontDecl(fontPx, boldWeight);

    const drawTextPiece = (txt, x, y, fillStyle, isShadowPass = false) => {
      if (isZoneTitle && !isShadowPass) {
        ctx.strokeStyle = "#455762";
        ctx.lineWidth = Math.max(2, fontPx * 0.14);
        ctx.strokeText(txt, x, y);
      }
      ctx.fillStyle = fillStyle;
      ctx.fillText(txt, x, y);
    };

    const singleRun = line.runs.length <= 1;
    const lineColor = singleRun ? line.runs[0]?.color || color : color;

    if (shadow) {
      const sx = shadowX * line.maxSize * pxPerWorld;
      const sy = shadowY * line.maxSize * pxPerWorld;
      drawTextPiece(line.plainText, drawAnchorX + sx, canvasY + sy, shadowColor, true);
    }

    if (singleRun) {
      drawTextPiece(line.plainText, drawAnchorX, canvasY, lineColor, false);
    } else {
      // Multi-style line: draw each run right-to-left
      let cursorX = drawAnchorX;
      ctx.textAlign = "right";
      for (const run of line.runs) {
        const rFontPx = run.size * pxPerWorld;
        ctx.font = makeFontDecl(rFontPx, boldWeight);
        drawTextPiece(run.text, cursorX, canvasY, run.color, false);
        cursorX -= ctx.measureText(run.text).width;
      }
      ctx.textAlign = drawXAlign;
    }

    if (line.strike) {
      const strikeY = canvasY - fontPx * 0.31;
      const lineW = Math.min(canvasW - 4, line.widthPx);
      const xEnd = drawXAlign === "center" ? canvasW * 0.5 + lineW * 0.5 : drawAnchorX;
      const xStart = xEnd - lineW;
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = Math.max(2, fontPx * 0.085);
      ctx.beginPath();
      ctx.moveTo(xStart, strikeY);
      ctx.lineTo(xEnd, strikeY);
      ctx.stroke();
    }
  }

  return {
    canvas,
    minX: minXWorld,
    maxX: maxXWorld,
    minY: minYWorld,
    maxY: maxYWorld,
    width: quadWWorld,
    height: quadHWorld,
    fontMetrics: {
      size,
      lineHeight: effLineHeight,
      lines: visualLines.length,
      ascent: maxYWorld / Math.max(0.001, size),
      descent: 0,
    },
  };
}
