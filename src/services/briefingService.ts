import {
  Briefing,
  Chapter,
  getCoHostPersona,
  TranscriptSegment,
  UserPreferences,
  VOICE_CATALOG,
} from '../types/briefing';
import {
  getCityWeatherSnapshot,
  synthesizeCustomTopicBrief,
} from './topicRecommendationService';

export interface GenerationStepUpdate {
  label: string;
  progress: number;
}

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

function getEditionPeriod(wakeTime: string, isUrdu: boolean): { label: string; greeting: string } {
  const hour = Number.parseInt(wakeTime.split(':')[0] ?? '7', 10);
  if (!Number.isNaN(hour)) {
    if (hour >= 17) {
      return isUrdu
        ? { label: 'شام کا شو', greeting: 'شام بخیر' }
        : { label: 'Evening Edition', greeting: 'Good evening' };
    }
    if (hour >= 12) {
      return isUrdu
        ? { label: 'دوپہر کا شو', greeting: 'السلام علیکم' }
        : { label: 'Afternoon Edition', greeting: 'Good afternoon' };
    }
  }
  return isUrdu
    ? { label: 'مارننگ پوڈکاسٹ', greeting: 'صبح بخیر' }
    : { label: 'Morning Podcast', greeting: 'Good morning' };
}

function formatReadableTime(wakeTime: string): string {
  const [rawH, rawM] = wakeTime.split(':');
  const h = Number.parseInt(rawH ?? '6', 10);
  const m = Number.parseInt(rawM ?? '45', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return wakeTime;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m < 10 ? '0' : ''}${m} ${suffix}`;
}

export async function generateMorningBriefing(
  preferences: UserPreferences,
  onProgress?: (update: GenerationStepUpdate) => void
): Promise<Briefing> {
  const city = preferences.city.trim();
  if (!city) {
    throw new Error('Please enter your city in Preferences before creating a briefing.');
  }

  const customTopics = Array.isArray(preferences.customTopics)
    ? preferences.customTopics.map((t) => t.trim()).filter(Boolean)
    : [];

  const enabledStandardTopics = Object.values(preferences.topics).filter(Boolean).length;
  if (enabledStandardTopics === 0 && customTopics.length === 0) {
    throw new Error(
      'Please select at least one briefing section or add a custom topic in Preferences.'
    );
  }

  const userName = preferences.name.trim() || 'there';
  const isUrdu = preferences.language === 'ur';
  const region = preferences.countryCode;
  const format = preferences.podcastFormat ?? 'podcast';
  const isTwoHost = format === 'podcast';

  const voiceInfo =
    VOICE_CATALOG.find((v) => v.voiceId === preferences.voice) ?? VOICE_CATALOG[0];
  const coHostInfo = getCoHostPersona(voiceInfo.voiceId);
  const hostName = voiceInfo.displayName;
  const coHostName = coHostInfo.displayName;

  const edition = getEditionPeriod(preferences.wakeTime, isUrdu);
  const deliveryLabel = formatReadableTime(preferences.wakeTime);

  onProgress?.({ label: `Checking weather for ${city} and regional headlines...`, progress: 25 });
  await pause(240);

  const weatherSnapshot = getCityWeatherSnapshot(city, region, isUrdu);

  onProgress?.({
    label:
      customTopics.length > 0
        ? `Scripting ${isTwoHost ? 'two-host conversation' : 'broadcast'} on ${customTopics
            .slice(0, 2)
            .join(', ')}...`
        : 'Scripting your interactive news rundown...',
    progress: 60,
  });
  await pause(260);

  const newsHeadlines =
    region === 'pk'
      ? {
          tech: 'Regional technology hubs expand AI software labs and cloud startups',
          world: 'Clean energy grid storage reaches new milestone across emerging markets',
        }
      : region === 'us'
        ? {
            tech: 'Modern cloud & AI tools cut server response latency by nearly 40 percent',
            world: 'US grid-scale battery storage posts record quarterly installations',
          }
        : {
            tech: 'Open-source AI frameworks and web infrastructure boost developer speed worldwide',
            world: 'Global clean energy investments reach a new annual milestone',
          };

  onProgress?.({
    label: `Tuning ${isUrdu ? 'Urdu' : 'English'} studio voices (${
      isTwoHost ? `${hostName} & ${coHostName}` : hostName
    })...`,
    progress: 90,
  });
  await pause(240);

  const scale =
    preferences.targetDurationMinutes === 3
      ? 0.7
      : preferences.targetDurationMinutes === 10
        ? 1.55
        : 1.0;

  interface DraftSegment {
    text: string;
    baseDuration: number;
    role: 'host' | 'cohost';
    speaker: string;
    voiceId: string;
  }

  interface DraftSection {
    category: Chapter['category'];
    title: string;
    summary: string;
    segments: DraftSegment[];
    takeaways: string[];
  }

  const hostLine = (text: string, baseDuration: number): DraftSegment => ({
    text,
    baseDuration,
    role: 'host',
    speaker: hostName,
    voiceId: voiceInfo.voiceId,
  });

  const coHostLine = (text: string, baseDuration: number): DraftSegment => ({
    text,
    baseDuration,
    role: isTwoHost ? 'cohost' : 'host',
    speaker: isTwoHost ? coHostName : hostName,
    voiceId: isTwoHost ? coHostInfo.voiceId : voiceInfo.voiceId,
  });

  const sections: DraftSection[] = [];
  const topicPreviewList = customTopics.slice(0, 3).join(', ');

  // 1. INTRO — Interactive podcast greeting
  if (isTwoHost) {
    sections.push({
      category: 'intro',
      title: isUrdu ? 'پوڈکاسٹ آغاز' : 'Studio Intro',
      summary: isUrdu
        ? `${hostName} اور ${coHostName} کے ساتھ ${userName} کی خصوصی بریفنگ۔`
        : `${hostName} & ${coHostName} kick off today's show for ${userName}.`,
      segments: isUrdu
        ? [
            hostLine(
              `السلام علیکم اور ${edition.greeting} ${userName}! آپ سن رہے ہیں BriefAI ${edition.label}، اور اسٹوڈیو میں میرے ساتھ موجود ہیں ${coHostName}۔`,
              18
            ),
            coHostLine(
              `ہیلو ${userName}! بالکل ${hostName}، آج ${city} کے موسم سے لے کر ${
                topicPreviewList || 'اہم عالمی خبروں'
              } تک کافی دلچسپ کہانیاں ہیں — تو چلیں سیدھا آغاز کرتے ہیں!`,
              18
            ),
          ]
        : [
            hostLine(
              `${edition.greeting}, ${userName}! Welcome back to BriefAI. It's ${deliveryLabel} in ${city}, I'm ${hostName}, and joining me across the desk is ${coHostName}.`,
              18
            ),
            coHostLine(
              `Hey ${userName}, good to have you with us! We've got a crisp, no-fluff rundown queued up today${
                topicPreviewList ? ` — especially on ${topicPreviewList}` : ''
              }. Let's jump right in!`,
              17
            ),
          ],
      takeaways: [],
    });
  } else {
    sections.push({
      category: 'intro',
      title: isUrdu ? 'افتتاحی خلاصہ' : 'Newsroom Intro',
      summary: isUrdu
        ? `${userName} کے لیے ${deliveryLabel} کا خصوصی بلیٹن (${hostName})۔`
        : `${edition.label} for ${userName} at ${deliveryLabel}, anchored by ${hostName}.`,
      segments: [
        hostLine(
          isUrdu
            ? `السلام علیکم اور ${edition.greeting} ${userName}۔ میں ہوں ${hostName}، اور یہ ہے ${city} کے لیے آپ کا ${deliveryLabel} کا BriefAI نیوز بلیٹن۔${
                topicPreviewList ? ` آج کے اہم موضوعات میں ${topicPreviewList} شامل ہیں۔` : ''
              }`
            : `${edition.greeting}, ${userName}. I'm ${hostName} with your ${deliveryLabel} BriefAI news desk update for ${city}.${
                topicPreviewList ? ` Coming up: ${topicPreviewList}, plus your daily essentials.` : ''
              }`,
          24
        ),
      ],
      takeaways: [],
    });
  }

  // 2. WEATHER — Practical conversational check-in
  if (preferences.topics.weather) {
    const bringUmbrellaEn =
      weatherSnapshot.precipitationChance >= 30
        ? 'You might want a light jacket or umbrella handy just in case.'
        : 'Skies look clean enough to leave the umbrella at home.';
    const bringUmbrellaUr =
      weatherSnapshot.precipitationChance >= 30
        ? 'بہتر ہوگا کہ احتیاطاً ہلکی جیکٹ یا چھتری ساتھ رکھ لیں۔'
        : 'بارش کا امکان بہت کم ہے، اس لیے سفر بالکل آسان رہے گا۔';

    sections.push({
      category: 'weather',
      title: isUrdu ? 'موسم اور سفر' : 'Weather Check',
      summary: isUrdu
        ? `${weatherSnapshot.location}: ${weatherSnapshot.temp}°F، ${weatherSnapshot.condition}۔`
        : `${weatherSnapshot.location}: ${weatherSnapshot.temp}°F and ${weatherSnapshot.condition}, high ${weatherSnapshot.high}°F.`,
      segments: isTwoHost
        ? isUrdu
          ? [
              hostLine(
                `${coHostName}، گھر سے نکلنے سے پہلے ذرا بتائیں کہ آج ${weatherSnapshot.location} کا موسم کیسا رہنے والا ہے؟`,
                14
              ),
              coHostLine(
                `اس وقت ${weatherSnapshot.location} میں درجہ حرارت ${weatherSnapshot.temp} ڈگری ہے اور موسم ${weatherSnapshot.condition} ہے۔ دوپہر تک پارہ ${weatherSnapshot.high} ڈگری تک جائے گا۔ ${bringUmbrellaUr}`,
                24
              ),
            ]
          : [
              hostLine(
                `Before ${userName} steps outside — ${coHostName}, what are we looking at on the weather front in ${weatherSnapshot.location}?`,
                14
              ),
              coHostLine(
                `Right now it's ${weatherSnapshot.temp} degrees with ${weatherSnapshot.condition.toLowerCase()} skies, climbing to a daytime high near ${weatherSnapshot.high}. Rain chance sits at ${weatherSnapshot.precipitationChance} percent. ${bringUmbrellaEn}`,
                24
              ),
            ]
        : [
            hostLine(
              isUrdu
                ? `سب سے پہلے ${weatherSnapshot.location} کے موسم کا حال: اس وقت درجہ حرارت ${weatherSnapshot.temp} ڈگری اور مطلع ${weatherSnapshot.condition} ہے۔ زیادہ سے زیادہ درجہ حرارت ${weatherSnapshot.high} ڈگری متوقع ہے۔ ${bringUmbrellaUr}`
                : `First, checking weather in ${weatherSnapshot.location}: currently ${weatherSnapshot.temp} degrees with ${weatherSnapshot.condition.toLowerCase()} conditions, heading toward a high of ${weatherSnapshot.high}. ${bringUmbrellaEn}`,
              28
            ),
          ],
      takeaways: [
        isUrdu
          ? `${weatherSnapshot.location}: ${weatherSnapshot.temp}°F (${weatherSnapshot.condition}، زیادہ سے زیادہ ${weatherSnapshot.high}°F)۔`
          : `${weatherSnapshot.location}: ${weatherSnapshot.temp}°F · ${weatherSnapshot.condition} (High ${weatherSnapshot.high}°F).`,
      ],
    });
  }

  // 3. CUSTOM TOPICS — Deep conversational host + co-host discussion
  if (customTopics.length > 0) {
    const synthesizedList = customTopics.map((topic) =>
      synthesizeCustomTopicBrief(topic, region, city, isUrdu)
    );

    if (synthesizedList.length <= 2) {
      for (const item of synthesizedList) {
        const segments: DraftSegment[] = [hostLine(item.narrative, 26)];
        if (isTwoHost) {
          segments.push(coHostLine(item.coHostReply, 20));
        }

        sections.push({
          category: 'custom',
          title: item.topicLabel,
          summary: item.summary,
          segments,
          takeaways: [item.takeaway],
        });
      }
    } else {
      const multiSegments: DraftSegment[] = [];
      synthesizedList.forEach((item, idx) => {
        multiSegments.push(hostLine(item.narrative, 22));
        if (isTwoHost && idx < 2) {
          multiSegments.push(coHostLine(item.coHostReply, 17));
        }
      });

      sections.push({
        category: 'custom',
        title: isUrdu ? 'آپ کے منتخب موضوعات' : 'Your Topic Watchlist',
        summary: customTopics.join(' · '),
        segments: multiSegments,
        takeaways: synthesizedList.slice(0, 3).map((item) => item.takeaway),
      });
    }
  }

  // 4. TOP HEADLINES — Conversational newsroom briefing
  if (preferences.topics.techNews || preferences.topics.worldNews) {
    const newsBullets: string[] = [];
    if (preferences.topics.techNews) newsBullets.push(newsHeadlines.tech);
    if (preferences.topics.worldNews) newsBullets.push(newsHeadlines.world);

    sections.push({
      category: 'news',
      title: isUrdu ? 'اہم خبریں' : 'Top Stories',
      summary: isUrdu
        ? 'ٹیکنالوجی اور عالمی خبروں کا دلچسپ تجزیہ۔'
        : newsBullets[0],
      segments: isTwoHost
        ? isUrdu
          ? [
              hostLine(
                `اب رخ کرتے ہیں اہم عالمی اور ٹیکنالوجی خبروں کی طرف۔ آج کی بڑی خبر یہ ہے کہ جدید سافٹ ویئر اور کلاؤڈ ٹولز اب پہلے سے کہیں کم لاگت میں تیز نتائج دے رہے ہیں۔`,
                22
              ),
              coHostLine(
                `اور صرف ٹیک ہی نہیں ${hostName} — صاف توانائی اور سولر اسٹوریج کے عالمی منصوبوں میں بھی ریکارڈ تیزی آئی ہے، جس کا براہِ راست فائدہ روزمرہ توانائی کے نظام کو ملے گا۔`,
                22
              ),
            ]
          : [
              hostLine(
                `Now let's scan the bigger headlines. ${newsBullets.join(' — and on the global front, ')}.`,
                24
              ),
              coHostLine(
                `What ties both of those stories together is efficiency — software infrastructure is getting leaner while clean grid storage is finally scaling at pace.`,
                20
              ),
            ]
        : [
            hostLine(
              isUrdu
                ? `عالمی اور ٹیکنالوجی خبروں میں، جدید سافٹ ویئر اور ٹیکنالوجی پلیٹ فارمز نے کارکردگی میں نمایاں بہتری حاصل کی ہے، جبکہ صاف توانائی کے منصوبوں میں ریکارڈ اضافہ دیکھا گیا ہے۔`
                : `In broader headlines: ${newsBullets.join('. Meanwhile, ')}.`,
              34
            ),
          ],
      takeaways: [
        isUrdu
          ? 'ٹیکنالوجی اور صاف توانائی کے شعبوں میں مثبت پیش رفت۔'
          : newsBullets[0],
      ],
    });
  }

  // 5. CALENDAR — Actionable day-planning banter
  if (preferences.topics.calendar) {
    sections.push({
      category: 'calendar',
      title: isUrdu ? 'آج کا شیڈول' : 'Your Day Ahead',
      summary: isUrdu
        ? 'صبح کی میٹنگز کے بعد دوپہر میں دو گھنٹے کا فوکس ٹائم۔'
        : 'Morning check-in followed by a protected afternoon focus window.',
      segments: isTwoHost
        ? isUrdu
          ? [
              coHostLine(
                `${userName}، ذرا آج کے شیڈول پر بھی نظر ڈال لیں — صبح کی مصروف میٹنگز کے بعد دوپہر میں آپ کے پاس دو گھنٹے کا بہترین وقت موجود ہے۔`,
                18
              ),
              hostLine(
                `بالکل! اس وقت کو اپنے سب سے اہم کام کے لیے محفوظ رکھیں تاکہ پورا دن پرسکون اور نتیجہ خیز رہے۔`,
                16
              ),
            ]
          : [
              coHostLine(
                `Quick check on your calendar, ${userName}: once your morning syncs wrap up, you have a clean two-hour focus window this afternoon.`,
                18
              ),
              hostLine(
                `Guard that block if you can — knocking out one deep priority before 3 PM makes the whole rest of the day feel lighter.`,
                16
              ),
            ]
        : [
            hostLine(
              isUrdu
                ? `آج کے شیڈول کے مطابق صبح کی میٹنگز کے بعد دوپہر میں آپ کے پاس دو گھنٹے کا اہم وقت موجود ہے تاکہ آپ اپنے ضروری کام مکمل کر سکیں۔`
                : `Looking at your schedule: once your morning check-ins wrap up, protect a two-hour afternoon window for uninterrupted deep work.`,
              26
            ),
          ],
      takeaways: [
        isUrdu
          ? 'دوپہر میں اہم کاموں کے لیے دو گھنٹے کا فوکس ٹائم مختص ہے۔'
          : 'Afternoon two-hour focus block available after morning check-ins.',
      ],
    });
  }

  // 6. MARKETS — Engaging market desk pulse
  if (preferences.topics.markets) {
    sections.push({
      category: 'markets',
      title: isUrdu ? 'مارکیٹ پلس' : 'Markets Pulse',
      summary: isUrdu
        ? 'S&P 500، Nasdaq اور Bitcoin میں متوازن اور مستحکم رجحان۔'
        : 'S&P 500 up 0.3%, Nasdaq up 0.5%, Bitcoin steady near $94.1k.',
      segments: isTwoHost
        ? isUrdu
          ? [
              hostLine(
                `مالیاتی منڈیوں پر نظر ڈالیں تو آج استحکام کا رجحان ہے۔ S&P 500 صفر اعشاریہ تین فیصد اوپر ہے، Nasdaq میں بہتری ہے اور Bitcoin چورانوے ہزار ڈالر کے قریب ٹریڈ کر رہا ہے۔`,
                22
              ),
              coHostLine(
                `جی ہاں، بڑی ہلچل کے بجائے آج مارکیٹ میں پرسکون اعتماد نظر آ رہا ہے — جو طویل مدتی سرمایہ کاروں کے لیے اچھی علامت ہے۔`,
                16
              ),
            ]
          : [
              hostLine(
                `Checking the market board: major indexes are edging higher, with the S&P 500 up 0.3 percent, the Nasdaq up half a percent, and Bitcoin steady near ninety-four thousand dollars.`,
                22
              ),
              coHostLine(
                `No wild swings so far — just steady, measured optimism while traders watch earnings and central bank cues.`,
                16
              ),
            ]
        : [
            hostLine(
              isUrdu
                ? `مالیاتی منڈیوں میں آج مثبت رجحان ہے؛ S&P 500 صفر اعشاریہ تین فیصد اوپر ہے، Nasdaq میں بہتری دیکھی جا رہی ہے، اور Bitcoin چورانوے ہزار ڈالر کے قریب مستحکم ہے۔`
                : `Turning to markets: major equity benchmarks are trading steadily higher, with the S&P 500 up 0.3 percent, the Nasdaq up 0.5 percent, and Bitcoin holding around ninety-four thousand dollars.`,
              28
            ),
          ],
      takeaways: [
        isUrdu
          ? 'عالمی اسٹاک مارکیٹ اور کرپٹو منڈیوں میں استحکام۔'
          : 'Equities open steadily higher with S&P 500 up 0.3% and Nasdaq up 0.5%.',
      ],
    });
  }

  // 7. OUTRO — Warm podcast sign-off
  if (preferences.topics.dailyInspiration) {
    sections.push({
      category: 'outro',
      title: isUrdu ? 'الوداعی پیغام' : 'Sign-Off',
      summary: isUrdu
        ? 'اچھے اور کامیاب دن کے لیے پرسکون پیغام۔'
        : 'A warm closing thought to carry into your day.',
      segments: isTwoHost
        ? isUrdu
          ? [
              coHostLine(
                `چلتے چلتے آج کی ایک سادہ سی بات: کامیابی روزانہ کی چھوٹی مگر مستقل کوششوں سے ملتی ہے۔`,
                16
              ),
              hostLine(
                `بالکل درست! اپنا بہت خیال رکھیں ${userName}، آپ کا دن شاندار گزرے — کل پھر ملیں گے BriefAI پر!`,
                16
              ),
            ]
          : [
              coHostLine(
                `One quick thought before we let you go, ${userName}: momentum comes from doing one meaningful thing well, not trying to chase everything at once.`,
                17
              ),
              hostLine(
                `Couldn't agree more. Have an amazing day out there in ${city} — we'll catch you right back here tomorrow on BriefAI!`,
                15
              ),
            ]
        : [
            hostLine(
              isUrdu
                ? `آخر میں ایک مختصر بات: کامیابی بڑے دعوؤں سے نہیں بلکہ روزانہ کی مستقل مزاجی سے ملتی ہے۔ آپ کا دن خوشگوار گزرے!`
                : `Before we sign off, a brief thought for your day: clarity comes from doing fewer things with full attention. Have a focused day ahead!`,
              24
            ),
          ],
      takeaways: [],
    });
  }

  const stamp = Date.now();
  let cursor = 0;
  const chapters: Chapter[] = [];
  const transcript: TranscriptSegment[] = [];
  const keyTakeaways: string[] = [];

  sections.forEach((sec, secIndex) => {
    const chapterId = `ch-${stamp}-${secIndex}`;
    const chapterStart = cursor;

    sec.segments.forEach((seg, segIndex) => {
      const segDuration = Math.max(10, Math.round(seg.baseDuration * scale));
      const segStart = cursor;
      const segEnd = segStart + segDuration;
      cursor = segEnd;

      transcript.push({
        id: `seg-${stamp}-${secIndex}-${segIndex}`,
        chapterId,
        startTime: segStart,
        endTime: segEnd,
        text: seg.text,
        speaker: seg.speaker,
        role: seg.role,
        voiceId: seg.voiceId,
      });
    });

    chapters.push({
      id: chapterId,
      title: sec.title,
      startTime: chapterStart,
      endTime: cursor,
      category: sec.category,
      summary: sec.summary,
    });

    sec.takeaways.forEach((t) => keyTakeaways.push(t));
  });

  if (keyTakeaways.length === 0) {
    keyTakeaways.push(
      isUrdu
        ? 'آپ کی منتخب ترجیحات کے مطابق پوڈکاسٹ بریفنگ تیار ہے۔'
        : 'Custom podcast briefing prepared for your selected topics and hosts.'
    );
  }

  const now = new Date();
  const formattedDate = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const regionLabel =
    region === 'pk' ? 'Pakistan' : region === 'us' ? 'United States' : 'Global';
  const langLabel = isUrdu ? 'Urdu' : 'English';
  const hostCredits = isTwoHost ? `${hostName} & ${coHostName}` : hostName;

  const newsTopicCount =
    (preferences.topics.techNews ? 2 : 0) +
    (preferences.topics.worldNews ? 2 : 0) +
    customTopics.length;

  onProgress?.({ label: 'Ready to play!', progress: 100 });

  return {
    id: `briefing-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
    date: formattedDate,
    title: isUrdu
      ? `${edition.greeting} ${userName} — ${edition.label}`
      : `${userName}'s ${edition.label}: ${weatherSnapshot.condition}`,
    subtitle: `${langLabel} ${isTwoHost ? 'Podcast' : 'Broadcast'} · ${regionLabel} · ${city} · ${hostCredits}`,
    durationSeconds: cursor,
    language: preferences.language,
    voice: voiceInfo.voiceId,
    coHostName: isTwoHost ? coHostName : undefined,
    coHostVoice: isTwoHost ? coHostInfo.voiceId : undefined,
    podcastFormat: format,
    countryCode: region,
    customTopics,
    scheduleCount: preferences.topics.calendar ? 3 : 0,
    unreadNewsCount: newsTopicCount,
    isListened: false,
    generatedAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    weatherSnapshot,
    keyTakeaways: keyTakeaways.slice(0, 6),
    chapters,
    transcript,
  };
}
