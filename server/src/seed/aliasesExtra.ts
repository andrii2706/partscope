/**
 * Розширений словник народних і розмовних назв (листопад 2026).
 *
 * Звідки:
 *  - рос./укр. автосленг: словники «За рулем» («Наш словарь», 1996–1997), АіФ «Словарь автомобильных
 *    терминов» і «Сленг работников автосервиса», Kolesa.ru («Феродо, бобина и бублик»);
 *  - укр. літературні відповідники: ТСН «Як правильно українською називати автомобільні терміни»
 *    (склоочисники, кермо → кермова рейка/тяга тощо);
 *  - англ. (UK/US): ClickMechanic «Also known as» (drop link, track rod end, rack gaiter, cambelt,
 *    coil pack, HT leads, CV gaiter, header tank…), каталоги UK-магазинів;
 *  - нім.: каталоги autoteiledirekt/eBay.de (Koppelstange, Pendelstütze, Domlager, Stabigummis,
 *    Axialgelenk, Spurstangenkopf) і загальновживані скорочення (Lima, ZMS, ZKD, LMM, AGR);
 *  - пол.: сервісні статті та каталоги (gumy stabilizatora, łączniki, silentblok, wysprzęglik,
 *    maglownica, dwumas, przepływka, UPG).
 *
 * Формат як у partTypes.ts: «назва» або «назва@0.95» (вага < 1 — для неоднозначних слів,
 * щоб пошук запропонував уточнення, а не вгадував).
 * typo — латинська транслітерація й типові одруківки (люди часто пишуть з латинської розкладки).
 */
import type { AliasKind, PartTypeSeed } from './partTypes.js';

type AliasMap = Partial<Record<AliasKind, string[]>>;

export const EXTRA_ALIASES: Record<string, AliasMap> = {
  // ---------- Гальма ----------
  'brake-pads': {
    folk: ['колодочки', 'гальмівні колодки передні'],
    ru: ['колодки', 'феродо@0.95'],
    en: ['pads', 'brake pad set', 'disc pads', 'friction pads'],
    pl: ['klocki'],
    de: ['bremsbeläge', 'bremsbelag', 'bremsklötze', 'beläge'],
    typo: ['kolodky', 'kolodki'],
  },
  'brake-disc': {
    ru: ['диски тормозные'],
    en: ['rotors', 'brake rotors', 'brake discs', 'discs'],
    pl: ['tarcze', 'tarcze hamulcowe'],
    de: ['bremsscheiben', 'bremsscheibe'],
  },
  'brake-caliper': {
    en: ['caliper', 'calipers'],
    pl: ['zacisk', 'zaciski'],
    de: ['bremssattel', 'bremszange'],
  },
  'brake-hose': {
    en: ['flexi hose', 'brake flexi hose', 'brake line hose'],
    pl: ['przewód hamulcowy', 'wężyk hamulcowy'],
    de: ['bremsschlauch'],
  },
  'brake-wear-sensor': {
    en: ['pad wear sensor', 'brake pad sensor'],
    pl: ['czujnik zużycia klocków'],
    de: ['verschleißanzeige', 'bremsbelagsensor', 'verschleißsensor'],
  },
  'handbrake-cable': {
    folk: ['ручник@0.9', 'трос стоянки'],
    ru: ['ручник@0.9', 'трос ручного тормоза'],
    en: ['e-brake cable', 'emergency brake cable'],
    pl: ['linka hamulca ręcznego', 'linka ręcznego'],
    de: ['handbremsseil', 'handbremszug'],
  },
  'abs-sensor': {
    en: ['anti-lock brake sensor'],
    pl: ['czujnik abs'],
    de: ['abs-sensor', 'raddrehzahlsensor', 'drehzahlfühler'],
  },

  // ---------- Підвіска ----------
  'shock-absorber': {
    folk: ['амортизатори', 'аморти'],
    ru: ['стойки', 'аморты', 'мосол@0.9'],
    en: ['shocks', 'shock', 'damper', 'dampers', 'struts'],
    pl: ['amortyzatory', 'amory'],
    de: ['stoßdämpfer', 'dämpfer', 'federbein'],
    typo: ['amortyzator', 'amortizator'],
  },
  'strut-mount': {
    folk: ['подушка стійки'],
    en: ['strut top mount', 'suspension mount'],
    pl: ['poduszka amortyzatora', 'mocowanie amortyzatora'],
    de: ['domlager', 'federbeinstützlager'],
  },
  'strut-bearing': {
    en: ['top mount bearing'],
    pl: ['łożysko amortyzatora', 'łożysko kolumny'],
    de: ['federbeinlager'],
  },
  'shock-boot-kit': {
    en: ['bump stop', 'dust boot', 'shock boot'],
    pl: ['osłona amortyzatora', 'odbój', 'odboje'],
    de: ['staubschutz', 'anschlagpuffer', 'faltenbalg stoßdämpfer'],
  },
  'coil-spring': {
    en: ['road spring', 'suspension spring', 'springs'],
    pl: ['sprężyny'],
    de: ['fahrwerksfeder', 'schraubenfeder', 'feder'],
  },
  'stabilizer-link': {
    folk: ['кісточки', 'кісточки стабілізатора', 'стійки стабу', 'тяжки стабілізатора'],
    ru: ['косточки', 'яйца@0.9', 'стойки стаба', 'тяги стабилизатора'],
    en: ['drop link', 'drop links', 'end link', 'anti-roll bar link', 'arb link', 'stabiliser link', 'sway bar end link'],
    pl: ['łączniki', 'łącznik stabilizatora', 'łączniki stabilizatora'],
    de: ['koppelstange', 'koppelstangen', 'pendelstütze', 'stabilisatorstrebe'],
  },
  'stabilizer-bushing': {
    ru: ['втулки стабилизатора', 'подушки стабилизатора'],
    en: ['arb bushes', 'anti-roll bar bushes', 'sway bar bushes', 'stabiliser bushes'],
    pl: ['gumy stabilizatora', 'tuleje stabilizatora', 'tuleja stabilizatora'],
    de: ['stabigummis', 'stabilisatorlager', 'stabibuchsen'],
  },
  'control-arm': {
    ru: ['рычаги', 'нижний рычаг'],
    en: ['wishbone', 'track control arm', 'lower arm', 'a-arm', 'suspension arm'],
    pl: ['wahacze'],
    de: ['querlenker', 'dreieckslenker'],
  },
  'control-arm-bushing': {
    ru: ['сайленты', 'сайлентблоки', 'сайлент-блок'],
    en: ['wishbone bushes', 'control arm bushes', 'suspension bushes'],
    pl: ['silentblok', 'silentbloki', 'tuleje wahacza'],
    de: ['querlenkerlager', 'querlenkerbuchse', 'gummilager'],
    typo: ['sailentblok', 'sajlentblok', 'silent block'],
  },
  'ball-joint': {
    ru: ['шаровые', 'шаровая опора'],
    en: ['balljoint', 'suspension ball joint', 'wishbone ball joint'],
    pl: ['sworzeń', 'sworznie'],
    de: ['traggelenk', 'führungsgelenk', 'kugelgelenk'],
    typo: ['sharova'],
  },
  'wheel-bearing': {
    en: ['hub bearing', 'axle bearing'],
    pl: ['łożysko piasty'],
    de: ['radlager'],
  },
  'wheel-hub': {
    en: ['hub', 'hub assembly'],
    pl: ['piasta', 'piasta koła'],
    de: ['radnabe', 'nabe'],
  },

  // ---------- Рульове (українською — «кермо», не «руль») ----------
  'tie-rod-end': {
    technical: ['кермовий наконечник', 'наконечник кермової тяги'],
    folk: ['кермові наконечники'],
    ru: ['рулевые наконечники'],
    en: ['track rod end', 'outer tie rod'],
    pl: ['końcówka drążka kierowniczego', 'końcówka kierownicza', 'końcówki drążków'],
    de: ['spurstangenkopf', 'spurstangenköpfe'],
  },
  'tie-rod': {
    technical: ['кермова тяга'],
    folk: ['кермові тяги'],
    ru: ['рулевые тяги'],
    en: ['track rod', 'rack end', 'inner track rod', 'rack end joint'],
    pl: ['drążek kierowniczy', 'drążki kierownicze'],
    de: ['spurstange', 'axialgelenk'],
  },
  'steering-rack-boot': {
    technical: ['пильовик кермової рейки'],
    folk: ['пильник кермової рейки'],
    en: ['rack gaiter', 'steering rack gaiter', 'rack boot'],
    pl: ['osłona maglownicy', 'mieszek drążka', 'osłona przekładni kierowniczej'],
    de: ['lenkmanschette', 'manschette lenkgetriebe'],
  },
  'steering-rack': {
    technical: ['кермова рейка', 'рейка керма'],
    en: ['rack', 'rack and pinion'],
    pl: ['maglownica'],
    de: ['lenkgetriebe', 'zahnstangenlenkung'],
  },
  'power-steering-pump': {
    technical: ['насос гідропідсилювача керма'],
    folk: ['насос гпк'],
    ru: ['гидрач', 'насос гидрача'],
    en: ['ps pump'],
    pl: ['pompa wspomagania', 'pompa wspomagania kierownicy'],
    de: ['servopumpe', 'lenkhilfepumpe'],
  },

  // ---------- Трансмісія ----------
  'cv-joint-outer': {
    folk: ['гранати', 'граната зовнішня', 'шркш зовнішній'],
    ru: ['шрус', 'гранаты'],
    en: ['outer cv', 'cv', 'constant velocity joint'],
    pl: ['przegub', 'przegub napędowy'],
    de: ['gleichlaufgelenk', 'antriebswellengelenk', 'homokinetisches gelenk'],
    typo: ['granata', 'shrus'],
  },
  'cv-joint-inner': {
    en: ['inner cv', 'tripod'],
    pl: ['trójnóg'],
    de: ['tripodegelenk', 'innengelenk'],
  },
  'cv-boot': {
    folk: ['пильовик шркш', 'чохол шрус'],
    ru: ['чехол шруса'],
    en: ['cv gaiter', 'driveshaft boot'],
    pl: ['osłona przegubu', 'mieszek przegubu'],
    de: ['achsmanschette', 'antriebswellenmanschette', 'gelenkmanschette'],
    typo: ['pylnyk shrusa'],
  },
  'drive-shaft': {
    en: ['half shaft', 'axle shaft', 'driveshaft'],
    pl: ['półosie'],
    de: ['antriebswelle'],
  },
  'clutch-kit': {
    folk: ['корзина'],
    ru: ['сцепуха', 'корзина', 'феродо'],
    en: ['clutch', 'clutch plate', 'pressure plate'],
    pl: ['docisk', 'tarcza sprzęgła', 'zestaw sprzęgła'],
    de: ['kupplung', 'kupplungssatz', 'kupplungsscheibe'],
  },
  'dual-mass-flywheel': {
    en: ['flywheel', 'dual mass'],
    pl: ['dwumas'],
    de: ['zms', 'zweimassenschwungrad', 'schwungrad'],
    ru: ['маховик'],
  },
  'clutch-release-bearing': {
    en: ['throwout bearing', 'throw-out bearing'],
    pl: ['wysprzęglik', 'łożysko oporowe'],
    de: ['ausrücklager', 'zentralausrücker'],
  },
  'gearbox-mount': {
    en: ['trans mount'],
    pl: ['poduszka skrzyni', 'poduszka skrzyni biegów'],
    de: ['getriebelager'],
  },
  'engine-mount': {
    en: ['motor mount'],
    de: ['motorlager', 'motorhalter'],
  },
  'torque-converter': {
    pl: ['przemiennik momentu', 'sprzęgło hydrokinetyczne'],
    de: ['drehmomentwandler', 'wandler'],
  },

  // ---------- Двигун ----------
  'timing-belt-kit': {
    folk: ['ремінь газорозподілу'],
    en: ['cambelt', 'cam belt', 'timing belt'],
    pl: ['pasek rozrządu', 'zestaw rozrządu'],
    de: ['zahnriemen', 'zahnriemensatz'],
  },
  'timing-chain-kit': {
    ru: ['цепуха'],
    en: ['timing chain', 'cam chain'],
    pl: ['łańcuch rozrządu'],
    de: ['steuerkette', 'steuerkettensatz'],
  },
  'water-pump': {
    pl: ['pompa cieczy', 'pompa płynu chłodzącego'],
    de: ['wasserpumpe', 'kühlmittelpumpe'],
  },
  thermostat: {
    en: ['coolant thermostat'],
    de: ['thermostat', 'kühlmittelthermostat'],
  },
  'spark-plug': {
    ru: ['свечки'],
    en: ['spark plugs', 'plugs'],
    pl: ['świece', 'świece zapłonowe'],
    de: ['zündkerzen', 'zündkerze', 'kerzen'],
    typo: ['svichky', 'svichki'],
  },
  'glow-plug': {
    folk: ['накальні'],
    en: ['glow plugs', 'heater plugs'],
    pl: ['świece żarowe'],
    de: ['glühkerzen', 'glühkerze'],
  },
  'ignition-coil': {
    ru: ['бобина', 'катушки'],
    en: ['coil pack', 'coil', 'coils'],
    pl: ['cewka', 'cewki'],
    de: ['zündspule', 'zündspulen'],
  },
  'ignition-leads': {
    pl: ['przewody zapłonowe', 'kable zapłonowe'],
    de: ['zündkabel', 'zündleitungen'],
  },
  'fuel-pump': {
    pl: ['pompa paliwa', 'pompka paliwa'],
    de: ['kraftstoffpumpe', 'benzinpumpe'],
  },
  'serpentine-belt': {
    folk: ['поліклин', 'ремінь навісного обладнання'],
    ru: ['поликлин', 'ремень навесного'],
    en: ['auxiliary belt', 'aux belt', 'fan belt', 'drive belt', 'alternator belt'],
    pl: ['pasek osprzętu', 'pasek wielorowkowy', 'pasek klinowy', 'pasek alternatora'],
    de: ['keilrippenriemen', 'keilriemen', 'rippenriemen'],
  },
  'belt-tensioner': {
    en: ['tensioner', 'tensioner pulley'],
    pl: ['napinacz', 'napinacz paska', 'rolka napinacza'],
    de: ['spannrolle', 'riemenspanner'],
  },
  'valve-cover-gasket': {
    ru: ['прокладка клапанки'],
    en: ['rocker cover gasket', 'cam cover gasket'],
    pl: ['uszczelka pokrywy zaworów', 'uszczelka pod pokrywę zaworów'],
    de: ['ventildeckeldichtung'],
  },
  'head-gasket': {
    folk: ['прокладка голови', 'прокладка під голову'],
    ru: ['прокладка головы'],
    en: ['cylinder head gasket'],
    pl: ['uszczelka pod głowicę', 'uszczelka głowicy', 'upg'],
    de: ['zylinderkopfdichtung', 'zkd', 'kopfdichtung'],
  },
  'crankshaft-seal': {
    folk: ['сальник колена'],
    en: ['crank seal', 'main seal', 'front main seal', 'rear main seal'],
    pl: ['uszczelniacz wału', 'simmering wału', 'simering'],
    de: ['kurbelwellendichtring', 'simmerring', 'wellendichtring'],
  },
  turbocharger: {
    folk: ['равлик@0.9', 'улітка@0.9'],
    ru: ['улитка@0.9', 'турбокомпрессор'],
    pl: ['turbina', 'turbo'],
    de: ['turbolader', 'lader'],
  },
  'intercooler-hose': {
    ru: ['кишка интеркулера'],
    en: ['boost pipe', 'intercooler pipe', 'charge pipe'],
    pl: ['wąż intercoolera', 'rura intercoolera', 'przewód intercoolera'],
    de: ['ladeluftschlauch', 'ladeluftrohr'],
  },
  'egr-valve': {
    ru: ['клапан egr'],
    pl: ['zawór egr'],
    de: ['agr-ventil', 'agr ventil', 'abgasrückführventil'],
  },
  injector: {
    ru: ['форсунки', 'инжекторы'],
    en: ['injectors', 'injector nozzle'],
    pl: ['wtrysk', 'wtryski', 'wtryskiwacze'],
    de: ['injektor', 'einspritzdüse', 'einspritzventil'],
  },
  'lambda-sensor': {
    ru: ['лямбда', 'кислородный датчик'],
    en: ['lambda'],
    pl: ['sonda lambda', 'sonda'],
    de: ['lambdasonde', 'sauerstoffsensor'],
  },
  'crank-sensor': {
    ru: ['дпкв'],
    en: ['crank sensor', 'ckp sensor', 'crankshaft sensor'],
    pl: ['czujnik położenia wału', 'czujnik wału korbowego'],
    de: ['kurbelwellensensor', 'kurbelwellengeber', 'impulsgeber'],
  },
  'maf-sensor': {
    ru: ['дмрв'],
    en: ['maf', 'air flow meter', 'airflow meter'],
    pl: ['przepływomierz', 'przepływka'],
    de: ['luftmassenmesser', 'lmm'],
  },
  dpf: {
    ru: ['сажевик', 'фап'],
    en: ['dpf', 'particulate filter'],
    pl: ['dpf', 'fap', 'filtr cząstek stałych'],
    de: ['rußpartikelfilter', 'partikelfilter'],
  },

  // ---------- Фільтри ----------
  'oil-filter': {
    ru: ['фильтр масла'],
    pl: ['filtr oleju silnikowego'],
    de: ['ölfilter'],
  },
  'air-filter': {
    ru: ['фильтр воздуха', 'воздушник'],
    en: ['engine air filter'],
    de: ['luftfilter'],
  },
  'fuel-filter': {
    ru: ['фильтр солярки'],
    en: ['diesel filter'],
    de: ['kraftstofffilter', 'dieselfilter', 'benzinfilter'],
  },
  'cabin-filter': {
    folk: ['фільтр кондея', 'салонник'],
    ru: ['салонник', 'угольный фильтр'],
    en: ['cabin air filter'],
    pl: ['filtr przeciwpyłkowy', 'filtr węglowy'],
    de: ['innenraumfilter', 'pollenfilter', 'aktivkohlefilter'],
  },

  // ---------- Кондиціонер / охолодження ----------
  'ac-condenser': {
    ru: ['конденсер'],
    en: ['aircon condenser', 'a/c condenser'],
    pl: ['skraplacz', 'chłodnica klimatyzacji', 'chłodnica klimy'],
    de: ['klimakondensator', 'kondensator klimaanlage'],
  },
  'ac-compressor': {
    ru: ['компрессор кондея'],
    en: ['aircon compressor', 'a/c compressor'],
    pl: ['kompresor klimatyzacji', 'sprężarka klimatyzacji', 'kompresor klimy'],
    de: ['klimakompressor'],
  },
  radiator: {
    en: ['coolant radiator'],
    pl: ['chłodnica wody'],
    de: ['kühler', 'wasserkühler', 'motorkühler'],
  },
  'radiator-hose': {
    en: ['water hose', 'rad hose'],
    pl: ['wąż chłodnicy', 'przewód chłodnicy'],
    de: ['kühlerschlauch', 'kühlwasserschlauch'],
  },
  'expansion-tank': {
    en: ['header tank', 'overflow tank'],
    pl: ['zbiorniczek wyrównawczy', 'zbiornik wyrównawczy'],
    de: ['ausgleichsbehälter'],
  },
  'cooling-fan': {
    ru: ['карлсон'],
    en: ['rad fan'],
    pl: ['wentylator chłodnicy', 'wiatrak'],
    de: ['lüfter', 'kühlerlüfter'],
  },

  // ---------- Електрика ----------
  alternator: {
    folk: ['генка', 'генер'],
    ru: ['генка'],
    de: ['lichtmaschine', 'lima'],
  },
  starter: {
    de: ['anlasser'],
  },
  'starter-bendix': {
    pl: ['bendiks', 'sprzęgiełko rozrusznika'],
    de: ['anlasserfreilauf', 'freilauf anlasser'],
    en: ['starter pinion'],
    typo: ['bendiks'],
  },
  'alternator-pulley': {
    en: ['alternator clutch pulley', 'freewheel pulley'],
    pl: ['sprzęgiełko alternatora', 'koło pasowe alternatora'],
    de: ['lichtmaschinenfreilauf', 'freilauf lichtmaschine'],
  },
  battery: {
    ru: ['акб', 'аккум'],
    en: ['car battery'],
    pl: ['aku'],
    de: ['batterie', 'autobatterie', 'starterbatterie'],
  },
  headlight: {
    ru: ['фары'],
    en: ['headlamp', 'light', 'lamp'],
    pl: ['lampa przednia', 'lampa'],
    de: ['scheinwerfer', 'hauptscheinwerfer'],
  },
  'tail-light': {
    // «rear light» → після вирізання позиції лишається «light»: питаємо, фара чи ліхтар
    en: ['rear light', 'rear lamp', 'tail lamp', 'light@0.95', 'lamp@0.95'],
    pl: ['tylna lampa', 'lampa@0.95'],
    de: ['rückleuchte', 'rücklicht', 'heckleuchte'],
  },
  'wiper-blades': {
    technical: ['склоочисники'],
    folk: ['щітки двірників', 'метла@0.9'],
    ru: ['щетки', 'метла@0.9'],
    en: ['wipers'],
    pl: ['pióra wycieraczek', 'pióra'],
    de: ['scheibenwischer', 'wischerblätter', 'wischer'],
    typo: ['dvirnyky', 'dvorniki'],
  },
  'wiper-motor': {
    pl: ['silniczek wycieraczek', 'silnik wycieraczek'],
    de: ['wischermotor'],
  },
  'window-regulator': {
    folk: ['склопідіймач'],
    ru: ['стеклоподъёмник'],
    en: ['window motor'],
    pl: ['mechanizm szyby'],
    de: ['fensterheber'],
  },
  mirror: {
    folk: ['вуха@0.9'],
    ru: ['уши@0.9'],
    en: ['door mirror'],
    pl: ['lusterko boczne'],
    de: ['außenspiegel', 'seitenspiegel', 'spiegel'],
  },
  'mirror-glass': {
    pl: ['wkład lusterka', 'szkło lusterka'],
    de: ['spiegelglas'],
  },
  'parking-sensor': {
    en: ['pdc', 'park sensor'],
    pl: ['czujnik parkowania', 'czujniki parkowania', 'parktronic'],
    de: ['pdc-sensor', 'parksensor', 'einparksensor'],
  },

  // ---------- Кузов ----------
  bumper: {
    en: ['bumper cover'],
    de: ['stoßstange', 'stoßfänger'],
  },
  fender: {
    de: ['kotflügel'],
  },
  hood: {
    de: ['motorhaube', 'haube'],
  },
  'radiator-grille': {
    folk: ['гриль'],
    ru: ['гриль', 'решетка'],
    en: ['front grille'],
    pl: ['atrapa', 'nerki', 'atrapa chłodnicy'],
    de: ['kühlergrill', 'niere', 'nieren'],
  },
  'door-handle': {
    pl: ['klamka'],
    de: ['türgriff', 'türaußengriff'],
  },
  windshield: {
    technical: ['вітрове скло'],
    ru: ['лобовуха', 'лобовое'],
    en: ['front windscreen'],
    pl: ['przednia szyba', 'szyba'],
    de: ['windschutzscheibe', 'frontscheibe'],
  },

  // ---------- Вихлоп ----------
  'catalytic-converter': {
    ru: ['кат'],
    en: ['cat'],
    pl: ['kat'],
    de: ['katalysator', 'kat'],
  },
  muffler: {
    folk: ['банка', 'глушак'],
    ru: ['банка', 'бочка', 'глушак'],
    en: ['back box', 'exhaust back box'],
    pl: ['tłumik końcowy'],
    de: ['auspuff', 'endtopf', 'schalldämpfer'],
  },
};

/**
 * Як кажуть на українських СТО і в магазинах запчастин.
 *
 * Фонетичні варіанти суржику («сайлєнти», «пильнік», «дворніки», «шарові», «стартєр», «гєнєратор»)
 * сюди НЕ додаються: пошук і так зводить і/и, є/е, ї/і та відмінки до однієї форми.
 * Тут лише справді інші слова: скорочення («стабік», «радік», «каталік»), професійний жаргон
 * («внутрянка», «зчепа», «обгонка», «накалки»), рос. сленг у вжитку («краб», «яйця»),
 * літературні терміни за ДСТУ («вальниця» замість «підшипник», ДСТУ 3321-2003)
 * та галицькі запозичення з польської (шиба, люстерко, клямка, тлумік, вахач) — регіональні.
 */
export const STO_ALIASES: Record<string, string[]> = {
  'brake-pads': ['гальма@0.9', 'тормоза@0.9', 'колодки по колу'],
  'brake-disc': ['диски гальм'],
  'shock-absorber': ['амори', 'амортизатори по колу', 'стійки амортизаторів'],
  'strut-mount': ['чашка стійки', 'опорна подушка', 'опора стійки амортизатора'],
  'shock-boot-kit': ['гофра амортизатора', 'чохол амортизатора', 'пильники стійок'],
  'stabilizer-link': ['стійки стабіка', 'стійки стабілізатора', 'лінки', 'яйця@0.9', 'тяжки стабу'],
  'stabilizer-bushing': ['втулки стабіка', 'гумки стабіка', 'подушки стабіка', 'втулки стаба', 'гумки стаба'],
  'control-arm': ['вахач', 'важелі передні', 'нижній важіль'],
  'control-arm-bushing': ['краб@0.9', 'сайлентблоки важелів', 'гумометалевий шарнір', 'сайлєнтблок важеля'],
  'ball-joint': ['шаровик', 'шаровики'],
  'wheel-bearing': ['вальниця маточини', 'вальниця колеса', 'ступичник', 'підшипник ступиці'],
  'steering-rack-boot': ['пильники рульової', 'пильник рульової тяги'],
  'steering-rack': ['рейка гур', 'електрорейка', 'рейка з гідрачем'],
  'cv-joint-inner': ['внутрянка', 'внутрянка граната'],
  'cv-boot': ['пильник приводу', 'пильник на гранату', 'пильник зовнішньої гранати'],
  'drive-shaft': ['півось', 'полуосі', 'привід в зборі'],
  'clutch-kit': ['зчепа', 'сцепа', 'комплект зчепи', 'диск і корзина'],
  'clutch-release-bearing': ['вижимник', 'центральний вижимний', 'вижимний підшипник гідравлічний'],
  'engine-mount': ['опора мотора', 'подушка під двигун'],
  'water-pump': ['помпа з прокладкою', 'водяна помпа'],
  'spark-plug': ['свічі', 'свечі', 'свічі запалювання'],
  'glow-plug': ['накалки', 'свічі накалу', 'свічі розжарювання'],
  'serpentine-belt': ['ручейок', 'ремінь навісного', 'ремінь кондиціонера@0.9'],
  'valve-cover-gasket': ['клапанка', 'прокладка клапанної кришки'],
  turbocharger: ['турбінка', 'турбіна в зборі'],
  'egr-valve': ['егрка', 'клапан егр'],
  dpf: ['сажовий', 'сажовик', 'сажа@0.9'],
  'air-filter': ['повітряник', 'фільтр повітряний'],
  'fuel-filter': ['паливник', 'топливник', 'фільтр паливний'],
  radiator: ['радік', 'радіатор двигуна'],
  'expansion-tank': ['бачок@0.9', 'розширбачок', 'бачок антифризу'],
  'alternator-pulley': ['обгонка', 'обгінна генератора'],
  battery: ['батарея', 'акумуляторна'],
  mirror: ['люстерко', 'дзеркало бокове'],
  'door-handle': ['клямка', 'ручка@0.9', 'ручка дверки'],
  windshield: ['шиба', 'лобове скло'],
  'catalytic-converter': ['каталік', 'катік', 'кат'],
  muffler: ['глушняк', 'тлумік', 'вихлоп@0.9', 'банка глушника'],
};

/** Базові синоніми типу + розширений словник + СТО-сленг, без дублів. */
export function mergedAliases(t: PartTypeSeed): AliasMap {
  const extra: AliasMap = { ...(EXTRA_ALIASES[t.slug] ?? {}) };
  if (STO_ALIASES[t.slug]) extra.sto = STO_ALIASES[t.slug];
  const out: AliasMap = {};
  const kinds = new Set([...Object.keys(t.aliases), ...Object.keys(extra)]) as Set<AliasKind>;
  for (const k of kinds) {
    out[k] = [...new Set([...(t.aliases[k] ?? []), ...(extra[k] ?? [])])];
  }
  return out;
}
