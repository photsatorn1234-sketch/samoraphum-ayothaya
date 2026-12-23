import type { LeaderSkill,
  BuildingGroup, BuildingKey, KingdomId, MissionKind, NotifyKind, ProposalKind, Relation, ResearchBranch, ResearchKey, ResourceKey, Season, Stance, Terrain, UnitKey,
} from '../types/index.ts';

const rec = <K extends string>(o: Record<K, string>) => o;

export const th = {
  title: 'สมรภูมิอโยธยา',
  disclaimer: 'สถานการณ์สมมุติที่ได้แรงบันดาลใจจากประวัติศาสตร์ ไม่ใช่การจำลองเหตุการณ์จริง เส้นเขตในแผนที่เป็นเขตของเกม ไม่ใช่เขตแดนทางประวัติศาสตร์',
  months: ['เดือนอ้าย', 'เดือนยี่', 'เดือนสาม', 'เดือนสี่', 'เดือนห้า', 'เดือนหก', 'เดือนเจ็ด', 'เดือนแปด', 'เดือนเก้า', 'เดือนสิบ', 'เดือนสิบเอ็ด', 'เดือนสิบสอง'],
  season: rec<Season>({ dry: 'ฤดูแล้ง', earlyRain: 'ต้นฝน', flood: 'น้ำหลาก' }),
  terrain: rec<Terrain>({ lowland: 'ที่ราบลุ่ม', forest: 'ป่า', mountain: 'ภูเขา', coast: 'ชายฝั่ง', sea: 'ทะเล' }),
  resource: rec<ResourceKey>({ rice: 'ข้าว', timber: 'ไม้', iron: 'เหล็ก', elephant: 'ช้าง', gunpowder: 'ดินปืน', forestGoods: 'ของป่า', coin: 'เงิน' }),
  kingdom: rec<KingdomId>({ ayu: 'กรุงศรีอยุธยา', hon: 'หงสาวดี', ava: 'อังวะ', lan: 'ล้านนา', lxg: 'ล้านช้าง', kam: 'กัมพูชา', nst: 'นครศรีธรรมราช', pat: 'ปัตตานี' }),
  kingdomPerk: rec<KingdomId>({
    ayu: 'กำแพงเมืองหลวงเริ่มที่ระดับ 3 เงิน +15% ข้าว +5%', hon: 'ข้าว +30% เงิน +15% ไพร่พลเติมเร็วขึ้น 15% มีอู่เรือตั้งแต่เริ่ม', ava: 'เหล็ก +20% ทัพในภูเขาแรงขึ้น 15%',
    lan: 'ข้าว +75% เงิน +55% ทัพในภูเขาแรงขึ้น 15% เริ่มพร้อมช้างศึก 2 กองและกำแพงระดับ 3 สร้างวัดเร็วขึ้น 25%', lxg: 'ได้ช้างเร็วขึ้น 25% เงิน +5%', kam: 'นาข้าวมากที่สุด ไม่มีชายแดนติดใคร เรือเร็วขึ้น 10% เรือแซถูกลง 20% แต่เงิน −15%', nst: 'เริ่มพร้อมเรือกราบ 3 ลำ ท่าค้า และอู่เรือระดับ 2 ข้าว +20% เงิน +40% สร้างวัดเร็วขึ้น 30%', pat: 'เริ่มพร้อมเรือกราบ 3 ลำ อู่เรือระดับ 2 และกำแพงระดับ 3 ข้าว +100% เงิน +40% ไพร่พล +20% รบในเมืองชายฝั่งแรงขึ้น 20% ค้าต่างชาติได้ราคาดีขึ้น 15%',
  }),
  building: rec<BuildingKey>({
    palace: 'วัง', barracks: 'ค่ายทหาร', smithy: 'โรงตีเหล็ก', powderWorks: 'โรงดินปืน', kraal: 'เพนียด', shipyard: 'อู่เรือ', dike: 'ทำนบ',
    market: 'ตลาด / ท่าค้า', temple: 'วัด', walls: 'กำแพงเมือง', road: 'ถนน / คลอง', outpost: 'ด่าน', granary: 'ยุ้งฉาง',
    sawmill: 'โรงเลื่อย', ironMine: 'บ่อเหล็ก', fishery: 'สะพานปลา', customs: 'ขนอน', clinic: 'โรงหมอ', drillGround: 'สนามฝึก', riverFort: 'ป้อมปืนริมน้ำ',
  }),
  buildingGroup: rec<BuildingGroup>({ economy: 'ทำกิน', military: 'การทหาร', defense: 'ป้องกันเมือง', water: 'ทางน้ำ' }),
  buildingDesc: rec<BuildingKey>({
    palace: 'ขวัญ +20 ที่เมืองหลวง ลดลงตามระยะทาง', barracks: 'ไพร่พล +10% ต่อระดับ ปลดล็อกหน่วยทหาร', smithy: 'เหล็ก +15% ต่อระดับ', powderWorks: 'ผลิตดินปืน 8/12/16 ต่อวัน',
    kraal: 'ได้ช้าง 1 เชือกทุก 3/2/1 วัน', shipyard: 'ต่อเรือได้ และกู้เรือที่จมคืน 10% ต่อระดับ เมื่อรบที่นี่หรือเมืองติดกัน', dike: 'ข้าว +20% ต่อระดับ', market: 'เงิน +25% ต่อระดับ ริมทะเลเปิดค้าต่างแดน ระดับ 2 จ้างกองอาสา',
    temple: 'ขวัญ +5 ต่อระดับ วิจัยเร็วขึ้น ไม่มีใครทำลายได้', walls: 'ลดความเสียหายฝ่ายป้องกัน 12% ต่อระดับ ขวัญ +2', road: 'ทัพเดินเร็วขึ้น 25% ต่อระดับ',
    outpost: 'มองไกลขึ้น จับจารชนง่ายขึ้น', granary: 'คลังข้าว +500 ต่อระดับ กันการเผา',
    sawmill: 'ไม้ +25% ต่อระดับ สร้างได้ในเมืองที่มีไม้', ironMine: 'เหล็ก +30% ต่อระดับ สร้างได้ในเมืองที่มีเหล็ก', fishery: 'ข้าวปลา +5 ต่อวันต่อระดับ หยุดเมื่อถูกปิดปากน้ำ', customs: 'เก็บภาษีเรือ เงิน +5 ต่อวันต่อระดับ และให้พ่อค้าต่างชาติแวะค้าขายได้ หยุดเมื่อถูกปิดปากน้ำ',
    clinic: 'รักษาทหารที่เสียในศึกคืน 10% ต่อระดับ เมื่อรบที่นี่หรือเมืองติดกันแล้วยังยืนอยู่', drillGround: 'เกณฑ์ทหารเร็วขึ้น 15% ต่อระดับ และขวัญทัพใหม่ +7', riverFort: 'ยิงเรือข้าศึกในเมืองนี้ทุกชั่วโมง แม้ไม่มีทหารเฝ้า',
  }),
  unit: rec<UnitKey>({
    levy: 'ไพร่ราบ', swordsman: 'ทหารดาบ', archer: 'พลธนูหน้าไม้', musketeer: 'ทหารปืนไฟ', cavalry: 'ทหารม้า', warElephant: 'ช้างศึก', gunElephant: 'ช้างติดปืนขานกยาง',
    cannon: 'ปืนใหญ่', raftBoat: 'เรือแซ', fireRaft: 'แพไฟ', warGalley: 'เรือกราบ', gunship: 'กำปั่นปืน', junk: 'เรือสำเภา', mercenary: 'กองอาสา', general: 'แม่ทัพ',
  }),
  unitDesc: rec<UnitKey>({
    levy: 'ตั้งรับม้าได้ดี', swordsman: 'บุกเมือง +20%', archer: 'ยิงก่อน 1 รอบ', musketeer: 'ยิงก่อน ทำให้ช้างตื่น', cavalry: 'เร็ว ข่มพลยิง อ่อนในป่าและเขา', warElephant: 'ข่มราบและม้า ระวังปืน',
    gunElephant: 'ยิงก่อน ทนทาน', cannon: 'ทำลายกำแพง', raftBoat: 'บรรทุก 2 หน่วย ลำน้ำเท่านั้น หลบแพไฟได้ดี', fireRaft: 'ลำน้ำเท่านั้น เผาเรือใหญ่ได้แรงแต่จมง่าย บรรทุกคนไม่ได้', warGalley: 'บรรทุก 4 หน่วย ออกทะเลได้ ข่มเรือแซ', gunship: 'บรรทุก 2 หน่วย ออกทะเลได้ ยิงก่อน ยิงกำแพงริมน้ำพัง ระวังแพไฟ', junk: 'บรรทุก 6 หน่วย ค้าขายต่างแดน',
    mercenary: 'ไม่ใช้ไพร่และข้าว สลายตัวเมื่อขาดเงิน', general: 'ทัพแข็งแกร่งขึ้น 15% ทัพละ 1 คน',
  }),
  stance: rec<Stance>({ aggressive: 'บุก', defensive: 'ตั้งรับ', retreatAt30: 'ถอยเมื่อเหลือ 30%' }),
  branch: rec<ResearchBranch>({ war: 'การศึก', naval: 'ทัพเรือและช่าง', economy: 'เศรษฐกิจ', governance: 'การปกครอง' }),
  research: rec<ResearchKey>({
    treatise: 'ตำราพิชัยสงคราม', matchlock: 'ปืนไฟ', gunElephant: 'ช้างติดปืน', siegeCannon: 'ปืนใหญ่', galley: 'เรือกราบ', canals: 'ขุดคลอง', newForts: 'ป้อมปราการใหม่', oceanJunk: 'สำเภาเดินทะเล',
    weirs: 'เหมืองฝาย', fairs: 'ตลาดนัด', mining: 'เหมืองแร่', royalJunk: 'สำเภาหลวง', departments: 'ระบบกรมกอง', provincial: 'หัวเมือง', envoys: 'ราชทูต', tributary: 'ประเทศราช',
  }),
  researchDesc: rec<ResearchKey>({
    treatise: 'ขวัญทัพสูงสุด +5 แม่ทัพถูกลง 20%', matchlock: 'ปลดล็อกทหารปืนไฟ', gunElephant: 'ปลดล็อกช้างติดปืนขานกยาง', siegeCannon: 'ปลดล็อกปืนใหญ่',
    galley: 'ปลดล็อกเรือกราบ', canals: 'เรือเร็วขึ้น 20%', newForts: 'กำแพงและป้อมริมน้ำได้ผลเพิ่ม 10% ปลดล็อกกำปั่นปืน', oceanJunk: 'ปลดล็อกเรือสำเภา',
    weirs: 'ข้าว +10%', fairs: 'เงิน +10%', mining: 'เหล็ก +15%', royalJunk: 'ราคากับพ่อค้าต่างชาติดีขึ้น 15%',
    departments: 'ไพร่พลเติมเร็วขึ้น 20%', provincial: 'เมืองที่ยึดมาผลิต 80% กบฏน้อยลง 25%', envoys: 'จารชนถูกลง 20% รับเมืองประเทศราชเพิ่ม 3', tributary: 'เลือกบรรณาการ 10% ถึง 25%',
  }),
  relation: rec<Relation>({ war: 'สงคราม', truce: 'พักรบ', embargo: 'ห้ามค้า', peace: 'ปกติ', passage: 'ผ่านแดน', sharedIntel: 'แบ่งปันข่าวสาร', vassal: 'ประเทศราช' }),
  proposal: rec<ProposalKind>({
    peace: 'ขอสงบศึก', truce: 'ขอพักรบ 2 วัน', passage: 'ขอผ่านแดน', sharedIntel: 'แบ่งปันข่าวสาร', becomeVassal: 'ขอเป็นประเทศราช', demandVassal: 'เรียกให้ส่งบรรณาการ',
    cedeProvince: 'ยกเมืองให้', gift: 'ส่งของกำนัล', coalition: 'ชวนเข้าสหพันธมิตร',
  }),
  mission: rec<MissionKind>({ scout: 'สืบข่าว', counterIntel: 'ต่อต้านจารชน', burnGranary: 'เผายุ้งฉาง', incite: 'ปลุกปั่นราษฎร', sabotage: 'บ่อนทำลาย', demoralize: 'ยุแหย่ทัพ' }),
  missionDesc: rec<MissionKind>({
    scout: 'เห็นรัศมี 2 จังหวัด 24 ชม.', counterIntel: 'ลดโอกาสสำเร็จของศัตรูในเมืองนี้', burnGranary: 'ข้าวในคลังหาย 20% ขวัญ −10', incite: 'ขวัญเมือง −15 นาน 3 วัน',
    sabotage: 'สิ่งก่อสร้างลด 1 ระดับ', demoralize: 'ขวัญทัพทุกกองในเมือง −20',
  }),
  morale: rec<string>({
    base: 'ค่าพื้นฐาน', capital: 'ใกล้เมืองหลวง', temple: 'วัด', walls: 'กำแพงเมือง', core: 'เมืองเดิมของอาณาจักร', recentCapture: 'เพิ่งถูกยึด', garrison: 'มีทัพประจำการ', wars: 'รบหลายศึก',
    enemyNear: 'ข้าศึกอยู่ใกล้', shortage: 'ขาดแคลนทรัพยากร', incite: 'จารชนปลุกปั่น', burn: 'ยุ้งฉางถูกเผา', betrayal: 'เสียสัตย์ต่อพันธมิตร', freedom: 'ประกาศแข็งเมือง', event: 'ผลจากเหตุการณ์',
  }) as Record<string, string>,
  err: {
    notYours: 'เมืองนี้ไม่ใช่ของคุณ', notYourArmy: 'ทัพนี้ไม่ใช่ของคุณ', maxLevel: 'ถึงระดับสูงสุดแล้ว', busy: 'กำลังก่อสร้างอยู่', terrain: 'ภูมิประเทศไม่เหมาะ', needWater: 'ต้องอยู่ริมน้ำหรือชายฝั่ง',
    cost: 'ทรัพยากรไม่พอ', manpower: 'ไพร่พลไม่พอ', needResearch: 'ต้องมีตำรา', needBuilding: 'ต้องมี', noRice: 'ขาดข้าว หยุดเกณฑ์ไพร่', noPath: 'ไม่มีเส้นทางไปได้', noPass: 'ไม่มีสิทธิ์เข้าเมืองนี้ ต้องประกาศสงครามหรือขอผ่านแดนก่อน',
    boats: 'กองที่มีเรือเดินบนบกไม่ได้ ต้องแยกเรือก่อน', needBoats: 'ต้องใช้เรือที่บรรทุกได้พอ', moving: 'ทัพกำลังเดินทาง', sameProvince: 'ต้องอยู่เมืองเดียวกัน', badSplit: 'จำนวนที่แยกไม่ถูกต้อง', onVoyage: 'เรือกำลังไปค้าขาย',
    researchBusy: 'กำลังเรียนตำราอื่นอยู่', researchLocked: 'ยังไม่ถึงวันที่เปิด', researchPrev: 'ต้องเรียนขั้นก่อนหน้าก่อน', done: 'ทำไปแล้ว', relation: 'ความสัมพันธ์ตอนนี้ทำไม่ได้', truce: 'อยู่ในช่วงพักรบ',
    noTrade: 'ค้าขายกันไม่ได้', tooMany: 'มีมากเกินไปแล้ว', cityRefuse: 'เมืองนี้ปฏิเสธ ต้องมีทัพใกล้เมืองมากกว่า 3 เท่า หรือส่งเงินกำนัล 500', spyBusy: 'จารชนไม่ว่าง', needPort: 'ต้องมีท่าค้าชายฝั่งหรือขนอน', blockaded: 'ปากน้ำถูกข้าศึกปิดล้อม', noSite: 'เมืองนี้ไม่มี', drown: 'กลางทะเลต้องเหลือเรือพอบรรทุกทหารทุกกอง', needJunk: 'ต้องมีเรือสำเภา',
    cargo: 'บรรทุกเกินความจุ', ended: 'รอบนี้จบแล้ว', out: 'คุณออกจากเกมแล้ว', coalition: 'เข้าสหพันธมิตรไม่ได้', invalid: 'คำสั่งไม่ถูกต้อง', nothing: 'ไม่มีอะไรให้ทำ', oneGeneral: 'ทัพหนึ่งมีแม่ทัพได้ 1 คน', capital: 'ยกเมืองหลวงไม่ได้', queueFull: 'คิวก่อสร้างเต็ม',
  },
  notify: rec<NotifyKind>({
    buildDone: '{building} ระดับ {level} ที่{province} สร้างเสร็จแล้ว', recruitDone: '{unit} {count} กองพร้อมรบที่{province}', armyArrived: 'ทัพถึง{province}แล้ว', attacked: '{province}ถูกโจมตีโดย{enemy}',
    battleWon: 'ชนะศึกที่{province}', battleLost: 'พ่ายศึกที่{province}', cityTaken: 'ยึด{province}ได้แล้ว', cityLost: 'เสีย{province}ให้{enemy}', rebellion: 'เกิดกบฏที่{province}', shortage: '{resource}หมดคลัง',
    proposal: '{player}ส่งข้อเสนอ: {what}', proposalAccepted: '{player}ตอบรับ: {what}', proposalRejected: '{player}ปฏิเสธ: {what}', warDeclared: '{player}ประกาศสงครามกับคุณ', relationChanged: 'ความสัมพันธ์กับ{player}เปลี่ยนเป็น{relation}',
    spySuccess: '{mission}ที่{province}สำเร็จ', spyFailed: '{mission}ที่{province}ล้มเหลว', spyCaught: 'จารชนของเราถูกจับที่{province}', enemySpyCaught: 'จับจารชนได้ที่{province} ส่งมาโดย{player}',
    researchDone: 'เรียนตำรา{research}สำเร็จ', floodSoon: 'พรุ่งนี้น้ำหลาก ทัพบกในที่ลุ่มจะช้าลงและเสียกำลัง', floodEnd: 'พรุ่งนี้น้ำลด เข้าสู่ฤดูเดินทัพ', voyageTraded: 'เรือสำเภาค้าขายที่{port}แล้ว ได้เงิน {coin}', voyageHome: 'เรือสำเภากลับถึง{province}',
    vassalAttacked: 'ประเทศราช{player}ถูกโจมตีที่{province}', marketTrade: '{side} {resource} {qty} หน่วย ราคา {price}', mercLeft: 'กองอาสาสลายตัวเพราะขาดเงิน', eliminated: 'อาณาจักรของคุณเสียเมืองทั้งหมดแล้ว',
    blockaded: 'กองเรือ{enemy}ปิดปากน้ำ{province} รายได้ทางน้ำหยุด', blockadeEnd: 'ปากน้ำ{province}เปิดแล้ว', fortFire: 'ป้อมริมน้ำ{province}ยิงใส่กองเรือ{enemy}',
    event: 'มีเรื่องให้ตัดสินใจ', eventDone: 'ผลที่เกิดขึ้น: {result}', leaderUp: '{name}ได้เลื่อนเป็นแม่ทัพขั้น {level}', leaderFell: '{name}สิ้นชีพในศึก หลังชนะมา {wins} ครั้ง', leaderFled: '{name}หนีรอดกลับมาได้ เกณฑ์แม่ทัพเพื่อให้คุมทัพอีกครั้ง',
  }),
  news: {
    war: '{a}ประกาศสงครามกับ{b}', betrayal: '{a}เสียสัตย์ โจมตีคู่สัญญา{b}', treaty: '{a}กับ{b}: {relation}', captured: '{a}ยึด{province}จาก{b}', seaBattle: '{a}ชนะศึกทางน้ำเหนือ{b}ที่{province}', blockade: 'กองเรือ{a}ปิดปากน้ำ{province}ของ{b}', rebelWin: '{province}แข็งข้อ หลุดจากมือ{a}', rebellion: 'เกิดกบฏที่{province}',
    spyCaught: '{b}จับจารชนของ{a}ได้', bigBuild: '{a}สร้าง{building}ระดับ {level} ที่{province}', freedom: '{a}ประกาศแข็งเมืองจาก{b}', eliminated: '{a}สิ้นอำนาจ', coalition: '{a}เข้าร่วม{name}', cityVassal: '{province}ยอมเป็นประเทศราชของ{a}', flood: 'เข้าสู่ฤดูน้ำหลาก', dry: 'น้ำลดแล้ว เข้าสู่ฤดูเดินทัพ',
    leaderFell: '{name} แม่ทัพใหญ่แห่ง{a}สิ้นชีพในศึก',
  } as Record<string, string>,
  leaderSkill: rec<LeaderSkill>({ charger: 'นักบุก', guardian: 'ผู้พิทักษ์', breaker: 'นักทลายกำแพง', ranger: 'เจ้าป่าเขา', admiral: 'จอมเรือ', swift: 'ทัพไว', beloved: 'ขวัญใจทหาร', frugal: 'นักเสบียง' }),
  feat: {
    'win-ayu': ['ร่มโพธิ์อโยธยา', 'ครองแผ่นดินด้วยกรุงศรีอยุธยา'], 'win-hon': ['หงส์เหินฟ้า', 'ครองแผ่นดินด้วยหงสาวดี'], 'win-ava': ['เจ้าแห่งอิรวดี', 'ครองแผ่นดินด้วยอังวะ'], 'win-lan': ['ดอยค้ำแผ่นดิน', 'ครองแผ่นดินด้วยล้านนา'],
    'win-lxg': ['โขงสุดสายตา', 'ครองแผ่นดินด้วยล้านช้าง'], 'win-kam': ['ปราสาทคืนแสง', 'ครองแผ่นดินด้วยกัมพูชา'], 'win-nst': ['ลมใต้พัดเหนือ', 'ครองแผ่นดินด้วยนครศรีธรรมราช'], 'win-pat': ['ราชินีแห่งท่าเรือ', 'ครองแผ่นดินด้วยปัตตานี'],
    'own-ayu': ['ข้ามเขาตะวันตก', 'ยึดเมืองหลวงของหงสาวดี'], 'own-hon': ['ธงเหนือเจ้าพระยา', 'ยึดเมืองหลวงของกรุงศรีอยุธยา'], 'own-ava': ['ราชันย์ขุนเขา', 'ครองเมืองบนเขา 8 เมืองพร้อมกัน'], 'own-lan': ['นพบุรีพันวัด', 'มีวัดรวมกัน 10 ระดับ'],
    'own-lxg': ['แสนช้างร่มขาว', 'มีช้างศึกและช้างปืน 10 กองพร้อมกัน'], 'own-kam': ['สายเลือดตนเล', 'ชนะศึกทางน้ำ 3 ครั้งในรอบเดียว'], 'own-nst': ['สุดแหลมใต้', 'ยึดเมืองหลวงของปัตตานี'], 'own-pat': ['คลังล้นท่า', 'มีเงินในคลัง 5,000'],
    firstWin: ['ชัยแรก', 'ชนะศึกหนึ่งครั้ง'], fiveCities: ['ขยายขอบขัณฑสีมา', 'ครองเมืองที่ยึดมา 5 เมือง'], judge: ['ผู้ตัดสินใจ', 'รับมือเหตุการณ์ 8 ครั้งในรอบเดียว'], hero: ['ปั้นนายกอง', 'มีแม่ทัพถึงขั้น 2'], legend: ['แม่ทัพในตำนาน', 'มีแม่ทัพถึงขั้น 4'],
    seaLord: ['จ้าวสมุทร', 'ชนะศึกทางน้ำ 5 ครั้งในรอบเดียว'], felled: ['สิ้นราชวงศ์', 'ยึดเมืองสุดท้ายของอาณาจักรอื่น'], empire: ['แผ่นดินกว้างใหญ่', 'ครอง 25 เมืองพร้อมกัน'], scholar: ['หอตำราหลวง', 'เรียนตำราขั้น 4 สำเร็จ'], veteran: ['ร้อยศึก', 'ชนะศึก 30 ครั้งในรอบเดียว'],
    survivor: ['ไม่สิ้นชื่อ', 'อยู่รอดจนจบรอบเต็ม ผ่านวันที่ 30'], swift: ['สายฟ้าแลบ', 'ครองแผ่นดินในรอบเต็มภายในวันที่ 35'], untouched: ['ไม่เสียสักศอก', 'ครองแผ่นดินโดยไม่เคยเสียเมือง'], allies: ['ร่วมน้ำสาบาน', 'ชนะพร้อมสหพันธมิตร'], winShort: ['ศึกข้ามคืน', 'ครองแผ่นดินในรอบสั้น'], winNormal: ['เจนศึก', 'ครองแผ่นดินที่ระดับปานกลางขึ้นไป'], winHard: ['มหาราช', 'ครองแผ่นดินที่ระดับยาก'],
  } as Record<string, [string, string]>,
  neutral: 'เมืองอิสระ', rebels: 'กบฏ', unknown: 'ไม่ทราบฝ่าย',
};
export const fill = (t: string, p: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));
