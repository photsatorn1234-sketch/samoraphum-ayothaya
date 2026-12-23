/** ชนิดข้อมูลทั้งหมดของเกม — GameState ต้องเป็น JSON ล้วนเพื่อบันทึกและเล่นซ้ำได้ */
export type PlayerId = string;
export type ProvinceId = string;
export type ArmyId = string;
/** นาทีในเกมนับจากเริ่มรอบ */
export type GameTime = number;

export type KingdomId = 'ayu' | 'hon' | 'ava' | 'lan' | 'lxg' | 'kam' | 'nst' | 'pat'
  | 'mug' | 'raj' | 'guj' | 'ahm' | 'gol' | 'vij' | 'ben' | 'slk';
export type Terrain = 'lowland' | 'forest' | 'mountain' | 'coast' | 'sea';
export type ResourceKey = 'rice' | 'timber' | 'iron' | 'elephant' | 'gunpowder' | 'forestGoods' | 'coin';
export type Stock = Record<ResourceKey, number>;
export type Cost = Partial<Stock>;
export type Season = 'dry' | 'earlyRain' | 'flood';
export type Pt = { x: number; y: number };

export type Province = {
  id: ProvinceId; name: string; terrain: Terrain; center: Pt; polygon: Pt[];
  resources: [ResourceKey, ResourceKey]; basePop: number; points: 0 | 1 | 2 | 5 | 10;
  isCapitalOf?: KingdomId; coreOf?: KingdomId; riverside: boolean; floodable: boolean;
};
export type EdgeKind = 'land' | 'river' | 'sea' | 'pass';
export type Edge = { a: ProvinceId; b: ProvinceId; kind: EdgeKind; lengthKm: number };
export type PortId = 'china' | 'japan' | 'malacca' | 'india';
export type MapDef = {
  id: string; width: number; height: number; provinces: Province[]; edges: Edge[];
  foreignPorts: { id: PortId; name: string; seaProvinceId: ProvinceId }[];
  kingdoms: KingdomId[];
  decor?: { rivers: { name: string; line: Pt[] }[]; islands: Pt[][] };
};

export type BuildingKey =
  | 'palace' | 'barracks' | 'smithy' | 'powderWorks' | 'kraal' | 'shipyard' | 'dike'
  | 'market' | 'temple' | 'walls' | 'road' | 'outpost' | 'granary'
  | 'sawmill' | 'ironMine' | 'fishery' | 'customs' | 'clinic' | 'drillGround' | 'riverFort';
export type BuildingGroup = 'economy' | 'military' | 'defense' | 'water';
export type BuildingDef = {
  key: BuildingKey; maxLevel: number; baseCost: Cost; baseHours: number; upkeep: Cost;
  group: BuildingGroup;
  terrainAllowed?: Terrain[]; needsWater?: boolean; needsResource?: ResourceKey; indestructible?: boolean;
};
export type BuildOrder = { id: string; key: BuildingKey; targetLevel: number; finishAt: GameTime; paid: Cost };
export type RecruitOrder = { id: string; key: UnitKey; count: number; finishAt: GameTime };

export type ProvinceState = {
  id: ProvinceId; owner?: PlayerId; morale: number; pop: number;
  buildings: Partial<Record<BuildingKey, number>>; disabled?: BuildingKey[];
  occupiedSince?: GameTime; wallDamage?: number; build?: BuildOrder; recruits: RecruitOrder[];
  /** เมืองอิสระที่ยอมเป็นประเทศราชของผู้เล่น */
  vassalOf?: PlayerId;
  capture?: { by: PlayerId; at: GameTime; eventId: string };
  /** ผู้ที่ใช้กองเรือปิดปากน้ำอยู่ ทำให้รายได้ทางน้ำหยุด */
  blockade?: PlayerId;
  /** มีเฉพาะใน PlayerView: ข้อมูลภายในถูกปิดไว้ */
  hidden?: true;
};

export type UnitKey =
  | 'levy' | 'swordsman' | 'archer' | 'musketeer' | 'cavalry' | 'warElephant' | 'gunElephant'
  | 'cannon' | 'raftBoat' | 'fireRaft' | 'warGalley' | 'gunship' | 'junk' | 'mercenary' | 'general';
export type UnitClass = 'infantry' | 'ranged' | 'cavalry' | 'elephant' | 'artillery' | 'boat' | 'leader';
export type UnitDef = {
  key: UnitKey; cls: UnitClass; cost: Cost; hours: number; upkeep: Cost; hp: number; atk: number; def: number;
  speedKmh: number; requires: { buildings: Partial<Record<BuildingKey, number>>; research?: ResearchKey };
  manpower: number; carry?: number; seagoing?: boolean; gun?: boolean; firstStrike?: boolean; siegeDmg?: number;
  /** when: ใช้โบนัสตอนไหน (ไม่ระบุ = ทั้งรุกและรับ) */
  bonuses: { vs: UnitClass | UnitKey; mult: number; when?: 'atk' | 'def' }[];
  terrainMult?: Partial<Record<Terrain, number>>; siegeAtkMult?: number;
};
export type UnitGroup = { key: UnitKey; count: number; hpPool: number };
export type Stance = 'aggressive' | 'defensive' | 'retreatAt30';
export type Leg = { from: ProvinceId; to: ProvinceId; kind: EdgeKind; departAt: GameTime; arriveAt: GameTime };
export type Voyage = {
  portId: PortId; home: ProvinceId; phase: 'out' | 'back';
  cargo: Cost; buy: Cost; coin: number;
};
/** ความสามารถประจำตัวแม่ทัพ */
export type LeaderSkill = 'charger' | 'guardian' | 'breaker' | 'ranger' | 'admiral' | 'swift' | 'beloved' | 'frugal';
export type Leader = { id: string; name: string; skill: LeaderSkill; xp: number; wins: number };
export type FallenLeader = { name: string; level: number; wins: number; at: GameTime; provinceId: ProvinceId };
export type Army = {
  /** มีเมื่อทัพมีหน่วย general */
  leader?: Leader;
  id: ArmyId; owner: PlayerId; groups: UnitGroup[]; at: ProvinceId; leg?: Leg; path: ProvinceId[];
  armyMorale: number; stance: Stance; arrivedAt: GameTime; via?: EdgeKind; startHp?: number; voyage?: Voyage;
  /** มีเฉพาะใน PlayerView: เห็นไม่ชัด รู้แค่ขนาด */
  approx?: 'small' | 'medium' | 'large';
};

export type ResearchBranch = 'war' | 'naval' | 'economy' | 'governance';
export type ResearchKey =
  | 'treatise' | 'matchlock' | 'gunElephant' | 'siegeCannon'
  | 'galley' | 'canals' | 'newForts' | 'oceanJunk'
  | 'weirs' | 'fairs' | 'mining' | 'royalJunk'
  | 'departments' | 'provincial' | 'envoys' | 'tributary';
export type ModTarget =
  | `production.${ResourceKey}` | 'manpower' | 'armyMorale.max' | 'cost.general' | 'cost.raftBoat' | 'cost.spy'
  | 'speed.boat' | 'walls.effect' | 'foreign.price' | 'occupied.output' | 'rebellion' | 'vassal.max'
  | 'buildTime.temple' | 'combat.mountain' | 'combat.coast';
export type Effect =
  | { kind: 'mult'; target: ModTarget; value: number }
  | { kind: 'add'; target: ModTarget; value: number }
  | { kind: 'unlockUnit'; unit: UnitKey }
  | { kind: 'unlockFeature'; feature: 'canal' | 'tributeRate' };
export type ResearchDef = { key: ResearchKey; branch: ResearchBranch; tier: 1 | 2 | 3 | 4; unlockDay: number; effects: Effect[] };

export type Relation = 'war' | 'truce' | 'embargo' | 'peace' | 'passage' | 'sharedIntel' | 'vassal';
export type RelationRecord = {
  a: PlayerId; b: PlayerId; status: Relation; since: GameTime;
  suzerain?: PlayerId; tributeRate?: number; truceUntil?: GameTime;
};
export type ProposalKind =
  | 'peace' | 'truce' | 'passage' | 'sharedIntel' | 'becomeVassal' | 'demandVassal' | 'cedeProvince' | 'gift' | 'coalition';
export type Proposal = {
  id: string; from: PlayerId; to: PlayerId; kind: ProposalKind;
  terms: { tributeRate?: number; provinceId?: ProvinceId; resources?: Cost; coalitionId?: string };
  expiresAt: GameTime;
};
export type Coalition = { id: string; name: string; members: PlayerId[] };

export type MarketOrder = {
  id: string; player: PlayerId; side: 'buy' | 'sell'; resource: ResourceKey; qty: number; pricePerUnit: number; createdAt: GameTime;
};
export type MarketTrade = { at: GameTime; resource: ResourceKey; qty: number; price: number };

export type MissionKind = 'scout' | 'counterIntel' | 'burnGranary' | 'incite' | 'sabotage' | 'demoralize';
export type Spy = {
  id: string; owner: PlayerId; location: ProvinceId; travel?: { to: ProvinceId; arriveAt: GameTime };
  mission?: { kind: MissionKind; startedAt: GameTime; endsAt: GameTime }; skill: number;
};

/** ผลชั่วคราวที่กระทบขวัญหรือการมองเห็น */
export type TimedEffect = {
  id: string; kind: 'incite' | 'burn' | 'betrayal' | 'freedom' | 'scout' | 'event' | 'output'; /** ใช้กับ output: ค่าที่ถูกคูณ */ target?: ModTarget; provinceId?: ProvinceId; playerId?: PlayerId;
  value: number; until: GameTime;
};

export type BattleSide = { owners: PlayerId[]; start: Partial<Record<UnitKey, number>>; losses: Partial<Record<UnitKey, number>> };
export type BattleState = {
  id: string; provinceId: ProvinceId; startedAt: GameTime; rounds: number; defender: PlayerId;
  att: BattleSide; def: BattleSide;
  /** รอบล่าสุดสู้กันบนน้ำ */
  naval?: boolean;
};
export type BattleReport = {
  id: string; provinceId: ProvinceId; at: GameTime; rounds: number; att: BattleSide; def: BattleSide; winner: 'att' | 'def' | 'draw'; naval?: boolean;
};

export type NotifyKind =
  | 'buildDone' | 'recruitDone' | 'armyArrived' | 'attacked' | 'battleWon' | 'battleLost' | 'cityTaken' | 'cityLost'
  | 'rebellion' | 'shortage' | 'proposal' | 'proposalAccepted' | 'proposalRejected' | 'warDeclared' | 'relationChanged'
  | 'spySuccess' | 'spyFailed' | 'spyCaught' | 'enemySpyCaught' | 'researchDone' | 'floodSoon' | 'floodEnd'
  | 'voyageTraded' | 'voyageHome' | 'vassalAttacked' | 'marketTrade' | 'mercLeft' | 'eliminated' | 'blockaded' | 'blockadeEnd' | 'fortFire' | 'event' | 'eventDone' | 'questDone' | 'leaderUp' | 'leaderFell' | 'leaderFled';
export type GameNotification = {
  id: string; playerId: PlayerId; kind: NotifyKind; priority: 'low' | 'normal' | 'urgent';
  params: Record<string, string | number>; provinceId?: ProvinceId; createdAt: GameTime; read?: boolean; count?: number;
};
export type NewsItem = { kind: string; params: Record<string, string | number> };
export type NewsIssue = { day: number; items: NewsItem[]; ranking: { player: PlayerId; points: number }[] };

export type EventType =
  | 'hour' | 'day' | 'arrive' | 'capture' | 'buildDone' | 'recruitDone' | 'researchDone'
  | 'spyArrive' | 'missionDone' | 'aiThink';
export type ScheduledEvent = { id: string; at: GameTime; type: EventType; ref: string; ref2?: string };

/** เหตุการณ์ที่รอผู้เล่นเลือก size: ตัวคูณจำนวนของตามขนาดอาณาจักร */
export type PendingEvent = { id: string; key: string; at: GameTime; expiresAt: GameTime; size: number; provinceId?: ProvinceId; other?: PlayerId };
/** สถิติของรอบนี้ ใช้กับเหรียญและรูปสรุป */
export type Tally = { won: number; lost: number; sea: number; taken: number; citiesLost: number; felled: number; events: number; best?: { name: string; level: number; wins: number } };
export type QuestKind = 'take' | 'build' | 'recruit' | 'win' | 'study' | 'hold';
/** base = ค่าที่วัดได้ตอนรับเป้าหมาย, size = ตัวคูณรางวัลตามขนาดอาณาจักร */
export type Quest = { id: string; kind: QuestKind; target?: ProvinceId; base: number; need: number; at: GameTime; until: GameTime; size: number };
/** told = ฉากที่เล่าแล้ว, read = ผู้เล่นฟังถึงฉากที่เท่าไร, fired = จังหวะที่เกิดแล้ว, waves = ทัพข้าศึกที่เดินตามบท */
export type TaleState = { id: string; hero: string; told: string[]; read: number; fired: string[]; waves: ArmyId[] };
export type Difficulty = 'easy' | 'normal' | 'hard';
/** จังหวะของรอบ ไม่มีค่า = รอบเต็ม */
export type Pace = 'short';
export type WarPlan = { stance: 'attack' | 'defend' | 'balanced'; targets: ProvinceId[]; hold: ProvinceId[]; note: string; until: GameTime };
export type PlayerState = {
  id: PlayerId; name: string; kingdom: KingdomId; control: 'human' | 'ai' | 'ai-defend'; difficulty: Difficulty;
  capital: ProvinceId; stock: Stock; manpower: number; deficitHours: Partial<Record<ResourceKey, number>>;
  research: ResearchKey[]; researching?: { key: ResearchKey; finishAt: GameTime; eventId: string };
  points: number; eliminatedAt?: GameTime; lastSeen: GameTime; coalition?: string; leftCoalitionAt?: GameTime;
  /** ความจำของ AI: ความน่าเชื่อถือของผู้เล่นคนอื่น 0..100 */
  trust: Record<PlayerId, number>;
  /** ยุทธศาสตร์ที่ตั้งไว้ให้ AI แบบกฎเดินทัพตาม เห็นเฉพาะเจ้าของ */
  plan?: WarPlan;
  /** เหตุการณ์ที่รอเลือก และวันที่จะเกิดครั้งถัดไป */ event?: PendingEvent; nextEvent?: number; lastEvents?: string[];
  /** เป้าหมายเล็ก ๆ ที่กำลังทำ */ quest?: Quest; nextQuest?: number; lastQuest?: QuestKind; questsDone?: number;
  /** แม่ทัพที่รอดกลับมา รอคุมทัพใหม่ */ bench?: Leader[]; fallen?: FallenLeader[]; tally?: Tally;
};
export type ChatMessage = { id: string; from: PlayerId; to: 'all' | 'coalition' | PlayerId; text: string; at: GameTime };
export type RoundResult = {
  winners: PlayerId[]; reason: 'solo' | 'coalition' | 'time' | 'tale'; day: number; ranking: { player: PlayerId; points: number; provinces: number }[];
};

export type GameState = {
  mapId: string; time: GameTime; rng: number; nextId: number; startedDifficulty: Difficulty; pace?: Pace;
  players: Record<PlayerId, PlayerState>; provinces: Record<ProvinceId, ProvinceState>; armies: Record<ArmyId, Army>;
  events: ScheduledEvent[]; relations: Record<string, RelationRecord>; proposals: Record<string, Proposal>;
  coalitions: Record<string, Coalition>; market: Record<string, MarketOrder>; trades: MarketTrade[];
  ports: Record<PortId, Partial<Record<ResourceKey, number>>>; spies: Record<string, Spy>; effects: Record<string, TimedEffect>;
  battles: Record<ProvinceId, BattleState>; reports: BattleReport[]; notifications: GameNotification[];
  news: NewsIssue[]; pendingNews: NewsItem[]; chat: ChatMessage[]; result?: RoundResult; /** โหมดเนื้อเรื่อง */ tale?: TaleState;
};

/** รูปร่างเดียวกับ GameState แต่ตัดสิ่งที่ผู้เล่นไม่ควรรู้ออกแล้ว กฎและ UI จึงใช้ฟังก์ชันชุดเดียวกันได้ */
export type PlayerView = GameState & { me: PlayerId; visible: ProvinceId[] };

export const NEUTRAL = 'neutral';
export const REBELS = 'rebels';
