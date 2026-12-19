/**
 * Deterministic generator of FICTIONAL demo data.
 *
 * Every name, phone number, plate, invoice and location below is invented for
 * demonstration purposes. Coordinates are approximate commune centres used to
 * place simulated objects on the map — they are NOT real GPS tracking data.
 */
import type {
  Activity,
  CollectionType,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  Container,
  ContainerType,
  DemoState,
  Employee,
  Expense,
  Facility,
  FuelLog,
  InventoryItem,
  InventoryMovement,
  Invoice,
  MaintenanceRecord,
  Operation,
  OperationStatus,
  Organization,
  PermissionLevel,
  Position,
  Priority,
  Reception,
  Role,
  Settings,
  Team,
  User,
  Vehicle,
  VehicleStatus,
  VehicleType,
  WasteCategory,
  WasteRecord,
  Wilaya,
  Zone,
  Frequency,
} from '../types';
import { PERMISSION_MODULES, TEAM_COLORS, WILAYAS } from './constants';
import { toLand } from './geo/land';

export const DATA_VERSION = 5;
/** The signed-in demo account ("Admin Démo") */
export const DEMO_USER_ID = 'usr-001';

// ---------------------------------------------------------------- helpers
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rand = mulberry32(2026);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const float = (min: number, max: number, d = 1) => Number((rand() * (max - min) + min).toFixed(d));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const chance = (p: number) => rand() < p;
const pad = (n: number, w = 3) => String(n).padStart(w, '0');

const DAY = 86_400_000;
let NOW = Date.now();
const dateAt = (daysOffset: number, hour = 8, minute = 0) => {
  const d = new Date(NOW + daysOffset * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
};
const iso = (daysOffset: number, hour = 8, minute = 0) => dateAt(daysOffset, hour, minute).toISOString();
const ymd = (daysOffset: number) => {
  const d = dateAt(daysOffset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
};
const wilayaCode = (w: Wilaya) => WILAYAS.find((x) => x.name === w)!.code;
const jitter = (lat: number, lng: number, meters: number) => {
  const r = (meters / 111_000) * Math.sqrt(rand());
  const t = rand() * Math.PI * 2;
  return toLand(Number((lat + r * Math.cos(t)).toFixed(6)), Number((lng + (r * Math.sin(t)) / Math.cos((lat * Math.PI) / 180)).toFixed(6)));
};

// ---------------------------------------------------------------- reference lists
const ZONE_DEFS: { commune: string; wilaya: Wilaya; lat: number; lng: number; pop: number }[] = [
  { commune: 'Alger-Centre', wilaya: 'Alger', lat: 36.7731, lng: 3.0597, pop: 75000 },
  { commune: 'Bab El Oued', wilaya: 'Alger', lat: 36.7906, lng: 3.051, pop: 64000 },
  { commune: 'Hussein Dey', wilaya: 'Alger', lat: 36.7417, lng: 3.095, pop: 40000 },
  { commune: 'Bir Mourad Raïs', wilaya: 'Alger', lat: 36.7369, lng: 3.05, pop: 45000 },
  { commune: 'El Harrach', wilaya: 'Alger', lat: 36.7206, lng: 3.135, pop: 48000 },
  { commune: 'Bab Ezzouar', wilaya: 'Alger', lat: 36.7262, lng: 3.183, pop: 96000 },
  { commune: 'Kouba', wilaya: 'Alger', lat: 36.73, lng: 3.085, pop: 105000 },
  { commune: 'Chéraga', wilaya: 'Alger', lat: 36.76, lng: 2.955, pop: 86000 },
  { commune: 'Blida-Centre', wilaya: 'Blida', lat: 36.47, lng: 2.8277, pop: 182000 },
  { commune: 'Boufarik', wilaya: 'Blida', lat: 36.575, lng: 2.911, pop: 57000 },
  { commune: 'Ouled Yaïch', wilaya: 'Blida', lat: 36.5, lng: 2.86, pop: 99000 },
  { commune: 'Larbaâ', wilaya: 'Blida', lat: 36.565, lng: 3.154, pop: 51000 },
  { commune: 'Oran-Centre', wilaya: 'Oran', lat: 35.6971, lng: -0.6308, pop: 210000 },
  { commune: 'Es Sénia', wilaya: 'Oran', lat: 35.65, lng: -0.62, pop: 97000 },
  { commune: 'Bir El Djir', wilaya: 'Oran', lat: 35.72, lng: -0.545, pop: 150000 },
  { commune: 'Aïn El Türck', wilaya: 'Oran', lat: 35.743, lng: -0.767, pop: 42000 },
  { commune: 'Arzew', wilaya: 'Oran', lat: 35.85, lng: -0.317, pop: 70000 },
  { commune: 'Sidi Chami', wilaya: 'Oran', lat: 35.674, lng: -0.556, pop: 60000 },
  { commune: 'Constantine-Centre', wilaya: 'Constantine', lat: 36.365, lng: 6.6147, pop: 190000 },
  { commune: 'El Khroub', wilaya: 'Constantine', lat: 36.263, lng: 6.693, pop: 90000 },
  { commune: 'Ali Mendjeli', wilaya: 'Constantine', lat: 36.25, lng: 6.57, pop: 120000 },
  { commune: 'Hamma Bouziane', wilaya: 'Constantine', lat: 36.417, lng: 6.597, pop: 70000 },
  { commune: 'Didouche Mourad', wilaya: 'Constantine', lat: 36.451, lng: 6.636, pop: 45000 },
  { commune: 'Sétif-Centre', wilaya: 'Sétif', lat: 36.1911, lng: 5.4137, pop: 190000 },
  { commune: 'El Eulma', wilaya: 'Sétif', lat: 36.153, lng: 5.69, pop: 120000 },
  { commune: 'Aïn Arnat', wilaya: 'Sétif', lat: 36.186, lng: 5.315, pop: 45000 },
  { commune: 'Bougaâ', wilaya: 'Sétif', lat: 36.333, lng: 5.088, pop: 30000 },
  { commune: 'Béjaïa-Centre', wilaya: 'Béjaïa', lat: 36.7509, lng: 5.0567, pop: 177000 },
  { commune: 'Akbou', wilaya: 'Béjaïa', lat: 36.458, lng: 4.534, pop: 53000 },
  { commune: 'Tichy', wilaya: 'Béjaïa', lat: 36.667, lng: 5.16, pop: 17000 },
];

const SECTORS = ['Secteur Nord', 'Secteur Sud', 'Secteur Est', 'Secteur Ouest', 'Centre-ville', 'Quartiers résidentiels', 'Zone d’activités', 'Front de mer'];

const STREETS = [
  'Rue Didouche Mourad',
  'Boulevard Mohamed V',
  "Rue Larbi Ben M'hidi",
  "Avenue de l'ALN",
  'Cité 1er Novembre',
  'Cité 500 Logements',
  'Rue Hassiba Ben Bouali',
  'Boulevard Zighout Youcef',
  'Cité AADL',
  'Rue des Frères Bouadou',
  'Place du 1er Mai',
  'Rue Abane Ramdane',
  'Cité El Badr',
  'Boulevard de la Soummam',
  'Rue Emir Abdelkader',
  'Cité des Oliviers',
  'Rue Colonel Amirouche',
  'Avenue de l’Indépendance',
  'Cité 20 Août',
  'Rue Ahmed Zabana',
];

const FIRST_M = ['Mohamed', 'Yacine', 'Karim', 'Sofiane', 'Amine', 'Rachid', 'Nassim', 'Bilal', 'Walid', 'Hichem', 'Samir', 'Djamel', 'Mourad', 'Farid', 'Ali', 'Omar', 'Riad', 'Khaled', 'Abdelkader', 'Lyes', 'Tarek', 'Redouane', 'Mehdi', 'Adel', 'Fayçal', 'Hamza', 'Salim', 'Zakaria'];
const FIRST_F = ['Amina', 'Nadia', 'Sarah', 'Lina', 'Meriem', 'Imane', 'Yasmine', 'Samira', 'Khadidja', 'Fatima', 'Asma', 'Nesrine', 'Houda', 'Lamia'];
const LAST = ['Benali', 'Bouzid', 'Haddad', 'Mansouri', 'Belkacem', 'Cherif', 'Saidi', 'Boudiaf', 'Kaci', 'Brahimi', 'Meziane', 'Ait Ahmed', 'Hamidi', 'Rahmani', 'Zerrouki', 'Benamar', 'Djebbar', 'Ouali', 'Taleb', 'Lounis', 'Guerfi', 'Amrani', 'Belaid', 'Khelifi', 'Touati', 'Bensalem', 'Ferhat', 'Messaoudi', 'Larbi', 'Slimani'];

const phone = () => `0${pick(['5', '6', '7'])}${int(50, 99)} ${pad(int(0, 99), 2)} ${pad(int(0, 99), 2)} ${pad(int(0, 99), 2)}`;

// ---------------------------------------------------------------- generator
export function generateDemoData(now = Date.now()): DemoState {
  rand = mulberry32(2026);
  NOW = now;

  // ---------- zones
  const zones: Zone[] = ZONE_DEFS.map((z, i) => ({
    id: `zone-${pad(i + 1)}`,
    code: `Z-${wilayaCode(z.wilaya)}-${pad(i + 1, 2)}`,
    name: `${z.commune} — ${SECTORS[i % SECTORS.length]}`,
    commune: z.commune,
    wilaya: z.wilaya,
    ...toLand(z.lat, z.lng),
    radius: int(9, 18) * 100,
    population: z.pop,
    areaKm2: float(2.5, 28, 1),
    frequency: pick<Frequency>(['daily', 'daily', 'twice_daily', 'alternate', 'twice_weekly']),
    teamIds: [],
    performance: int(72, 98),
    createdAt: iso(-int(200, 400)),
  }));

  // ---------- employees (40)
  const positions: Position[] = [
    ...Array<Position>(10).fill('supervisor'),
    ...Array<Position>(12).fill('driver'),
    ...Array<Position>(14).fill('worker'),
    'mechanic',
    'mechanic',
    'operations_manager',
    'sorting_agent',
  ];
  const usedNames = new Set<string>();
  const employees: Employee[] = positions.map((position, i) => {
    const female = position === 'operations_manager' || position === 'sorting_agent' || (position === 'supervisor' && i % 4 === 1);
    let first: string;
    let last: string;
    do {
      first = pick(female ? FIRST_F : FIRST_M);
      last = pick(LAST);
    } while (usedNames.has(first + last));
    usedNames.add(first + last);
    const salaryBase: Record<Position, number> = {
      supervisor: 62000,
      driver: 52000,
      worker: 38000,
      mechanic: 55000,
      operations_manager: 110000,
      sorting_agent: 40000,
      admin_agent: 45000,
    };
    const attendance = Array.from({ length: 14 }, (_, d) => {
      const r = rand();
      return { date: ymd(-13 + d), status: (r < 0.86 ? 'present' : r < 0.92 ? 'late' : r < 0.97 ? 'absent' : 'leave') as Employee['attendance'][number]['status'] };
    });
    return {
      id: `emp-${pad(i + 1)}`,
      matricule: `DZW-${pad(1000 + i * 7, 4)}`,
      firstName: first,
      lastName: last,
      phone: phone(),
      email: position === 'operations_manager' || position === 'supervisor' ? `${first.toLowerCase()}.${last.toLowerCase().replace(/\s/g, '')}@demo-dzwaste.dz` : undefined,
      position,
      wilaya: 'Alger',
      hireDate: ymd(-int(120, 3000)),
      salary: salaryBase[position] + int(0, 8) * 1000,
      status: chance(0.92) ? 'active' : 'on_leave',
      shift: 'morning',
      workDays: [0, 1, 2, 3, 4, 6],
      licenseCategory: position === 'driver' ? pick(['C', 'C1', 'CE']) : undefined,
      attendance,
      createdAt: iso(-int(100, 300)),
    };
  });

  // ---------- teams (10)
  const teamWilayas: Wilaya[] = ['Alger', 'Alger', 'Alger', 'Blida', 'Oran', 'Oran', 'Constantine', 'Constantine', 'Sétif', 'Béjaïa'];
  const teamNames = ['Alpha', 'Bravo', 'Casbah', 'Mitidja', 'El Bahia', 'Santa Cruz', 'Cirta', 'Rhumel', 'Hauts-Plateaux', 'Soummam'];
  const supervisors = employees.filter((e) => e.position === 'supervisor');
  const drivers = employees.filter((e) => e.position === 'driver');
  const workers = employees.filter((e) => e.position === 'worker');
  const teams: Team[] = teamWilayas.map((_w, i) => {
    const members = [drivers[i]];
    if (i < 2) members.push(drivers[10 + i]);
    members.push(workers[i]);
    if (i < 4) members.push(workers[10 + i]);
    const shift = i === 2 || i === 5 ? 'night' : i === 7 ? 'afternoon' : 'morning';
    return {
      id: `team-${pad(i + 1)}`,
      code: `EQ-${pad(i + 1, 2)}`,
      name: `Équipe ${teamNames[i]}`,
      supervisorId: supervisors[i].id,
      memberIds: members.map((m) => m.id),
      vehicleIds: [],
      zoneIds: [],
      shift,
      workDays: [0, 1, 2, 3, 4, 6],
      color: TEAM_COLORS[i],
      performance: int(78, 97),
      createdAt: iso(-int(150, 400)),
    };
  });
  teams.forEach((t, i) => {
    for (const id of [t.supervisorId!, ...t.memberIds]) {
      const e = employees.find((x) => x.id === id)!;
      e.teamId = t.id;
      e.wilaya = teamWilayas[i];
      e.shift = t.shift;
    }
  });
  employees.filter((e) => !e.teamId).forEach((e, i) => (e.wilaya = i % 2 === 0 ? 'Alger' : 'Blida'));

  // zones ↔ teams (each zone handled by teams of the same wilaya)
  zones.forEach((z) => {
    const candidates = teams.filter((t) => teamWilayas[teams.indexOf(t)] === z.wilaya);
    const t = candidates[zones.filter((x) => x.wilaya === z.wilaya).indexOf(z) % candidates.length];
    z.teamIds = [t.id];
    t.zoneIds.push(z.id);
  });

  // ---------- vehicles (20)
  const vehicleModels: { type: VehicleType; brand: string; model: string; cap: number }[] = [
    { type: 'compactor', brand: 'Mercedes-Benz', model: 'Axor 1828 — benne 16 m³', cap: 9000 },
    { type: 'compactor', brand: 'Renault Trucks', model: 'D Wide 26 — benne 20 m³', cap: 12000 },
    { type: 'compactor', brand: 'Iveco', model: 'Eurocargo — benne 12 m³', cap: 7000 },
    { type: 'compactor', brand: 'SNVI', model: 'K66 — benne 14 m³', cap: 8000 },
    { type: 'skip_loader', brand: 'Mercedes-Benz', model: 'Atego porte-caisson', cap: 8000 },
    { type: 'tipper', brand: 'SNVI', model: 'C260 benne', cap: 14000 },
    { type: 'hook_lift', brand: 'Renault Trucks', model: 'C 430 Ampliroll', cap: 16000 },
    { type: 'sweeper', brand: 'Bucher', model: 'CityCat 5006', cap: 2500 },
    { type: 'utility', brand: 'Hyundai', model: 'HD35 plateau', cap: 1500 },
  ];
  const vStatuses: VehicleStatus[] = [
    ...Array<VehicleStatus>(8).fill('in_operation'),
    ...Array<VehicleStatus>(7).fill('available'),
    'maintenance',
    'maintenance',
    'maintenance',
    'out_of_service',
    'out_of_service',
  ];
  const vehicles: Vehicle[] = Array.from({ length: 20 }, (_, i) => {
    const m = i < 12 ? vehicleModels[i % 4] : vehicleModels[4 + (i % 5)];
    const team = teams[i % 10];
    const w = teamWilayas[i % 10];
    const year = int(2014, 2024);
    const cat = m.type === 'utility' ? '2' : '3';
    const pos = jitter(WILAYAS.find((x) => x.name === w)!.lat, WILAYAS.find((x) => x.name === w)!.lng, 3500);
    const status = vStatuses[(i * 7) % 20];
    const v: Vehicle = {
      id: `veh-${pad(i + 1)}`,
      code: `V-${pad(i + 1, 2)}`,
      registration: `${pad(int(1000, 99999), 5)}-${cat}${String(year).slice(2)}-${wilayaCode(w)}`,
      type: m.type,
      brand: m.brand,
      model: m.model,
      year,
      capacityKg: m.cap,
      fuelType: m.type === 'utility' && chance(0.5) ? 'gpl' : 'diesel',
      fuelLevel: int(18, 95),
      consumption: m.type === 'utility' ? float(10, 13) : float(32, 48),
      mileage: int(35, 420) * 1000 + int(0, 999),
      status,
      driverId: i < 12 ? drivers[i].id : undefined,
      teamId: team.id,
      wilaya: w,
      lastMaintenance: ymd(-int(10, 160)),
      nextMaintenance: ymd(int(-6, 75)),
      insuranceExpiry: ymd(int(15, 330)),
      lat: pos.lat,
      lng: pos.lng,
      createdAt: iso(-int(300, 900)),
    };
    team.vehicleIds.push(v.id);
    return v;
  });
  // drivers belong to the team of their vehicle
  vehicles.forEach((v) => {
    if (v.driverId) {
      const t = teams.find((x) => x.memberIds.includes(v.driverId!));
      if (t) {
        if (!t.vehicleIds.includes(v.id)) t.vehicleIds.push(v.id);
        teams.forEach((o) => o !== t && (o.vehicleIds = o.vehicleIds.filter((x) => x !== v.id)));
        v.teamId = t.id;
        v.wilaya = teamWilayas[teams.indexOf(t)];
        v.registration = v.registration.replace(/-\d\d$/, `-${wilayaCode(v.wilaya)}`);
        const base = WILAYAS.find((x) => x.name === v.wilaya)!;
        Object.assign(v, jitter(base.lat, base.lng, 3500));
      }
    }
  });

  // ---------- maintenance + fuel logs
  const garages = ['Garage central DZW (atelier interne)', 'Atelier Mécanique Mitidja (fictif)', 'Auto Diesel Services (fictif)', 'Centre Poids Lourds Est (fictif)'];
  const maintenance: MaintenanceRecord[] = [];
  vehicles.forEach((v) => {
    const n = int(1, 3);
    for (let k = 0; k < n; k++) {
      const type = pick<MaintenanceRecord['type']>(['preventive', 'oil_change', 'corrective', 'tires', 'inspection']);
      const costs = { preventive: [25000, 60000], oil_change: [12000, 28000], corrective: [45000, 280000], tires: [60000, 180000], inspection: [6000, 12000] } as const;
      maintenance.push({
        id: `mnt-${pad(maintenance.length + 1)}`,
        vehicleId: v.id,
        date: ymd(-int(5, 170)),
        type,
        description:
          type === 'corrective'
            ? pick(['Remplacement embrayage', 'Réparation vérin hydraulique benne', 'Remplacement alternateur', 'Réparation système de freinage', 'Réfection lève-conteneur'])
            : type === 'preventive'
              ? 'Révision périodique (filtres, courroies, graissage)'
              : type === 'oil_change'
                ? 'Vidange moteur + filtre à huile'
                : type === 'tires'
                  ? 'Remplacement de 2 pneus arrière'
                  : 'Contrôle technique périodique',
        cost: int(costs[type][0] / 1000, costs[type][1] / 1000) * 1000,
        mileage: v.mileage - int(500, 15000),
        garage: pick(garages),
        status: 'done',
      });
    }
    if (v.status === 'maintenance') {
      maintenance.push({
        id: `mnt-${pad(maintenance.length + 1)}`,
        vehicleId: v.id,
        date: ymd(int(0, 3)),
        type: 'corrective',
        description: pick(['Diagnostic boîte de vitesses', 'Fuite circuit hydraulique compacteur', 'Remplacement disques de frein']),
        cost: int(40, 150) * 1000,
        mileage: v.mileage,
        garage: garages[0],
        status: 'scheduled',
      });
    }
  });
  maintenance.sort((a, b) => b.date.localeCompare(a.date));

  const stations = ['Naftal — station urbaine', 'Naftal — autoroute Est-Ouest', 'Naftal — zone industrielle'];
  const fuelLogs: FuelLog[] = [];
  vehicles
    .filter((v) => v.status !== 'out_of_service')
    .forEach((v) => {
      for (let k = 0; k < 3; k++) {
        const liters = v.type === 'utility' ? int(35, 55) : int(90, 220);
        fuelLogs.push({
          id: `fuel-${pad(fuelLogs.length + 1)}`,
          vehicleId: v.id,
          date: ymd(-int(1, 85)),
          liters,
          pricePerLiter: v.fuelType === 'gpl' ? 9 : 29.01,
          station: pick(stations),
          mileage: v.mileage - int(100, 6000),
        });
      }
    });
  fuelLogs.sort((a, b) => b.date.localeCompare(a.date));

  // ---------- containers (100)
  const ctypes: ContainerType[] = ['bin_240', 'bin_660', 'bin_660', 'bin_1100', 'bin_1100', 'underground', 'recycling_point', 'skip'];
  const capOf: Record<ContainerType, number> = { bin_240: 240, bin_660: 660, bin_1100: 1100, underground: 5000, recycling_point: 3000, skip: 10000 };
  const containers: Container[] = Array.from({ length: 100 }, (_, i) => {
    const z = zones[i % 30];
    const type = ctypes[int(0, ctypes.length - 1)];
    const p = jitter(z.lat, z.lng, z.radius * 0.8);
    const cat: WasteCategory = type === 'recycling_point' ? pick(['plastic', 'paper', 'glass', 'cardboard', 'metal']) : type === 'skip' ? pick(['construction', 'industrial', 'household']) : chance(0.85) ? 'household' : 'organic';
    const fill = int(5, 100);
    return {
      id: `cnt-${pad(i + 1)}`,
      code: `CNT-${wilayaCode(z.wilaya)}-${pad(i + 1, 4)}`,
      type,
      capacityL: capOf[type],
      zoneId: z.id,
      address: `${pick(STREETS)}, ${z.commune}`,
      lat: p.lat,
      lng: p.lng,
      wasteCategory: cat,
      fillLevel: fill,
      status: chance(0.88) ? 'active' : pick(['damaged', 'maintenance']),
      installedAt: ymd(-int(60, 1100)),
      lastCollection: iso(-int(0, 3), int(5, 11), int(0, 59)),
      qrGenerated: chance(0.8),
    };
  });

  // ---------- operations (50)
  const opTitles: Record<CollectionType, string[]> = {
    household: ['Collecte ordures ménagères', 'Tournée OM matinale', 'Collecte OM — circuit principal'],
    selective: ['Collecte sélective emballages', "Vidage points d'apport volontaire"],
    bulky: ['Enlèvement des encombrants', 'Campagne encombrants quartier'],
    green: ['Ramassage déchets verts', 'Collecte élagage espaces verts'],
    construction: ['Évacuation gravats', 'Enlèvement dépôt de gravats'],
    industrial: ['Collecte déchets zone industrielle', 'Enlèvement DIB conventionné'],
    street_cleaning: ['Balayage mécanique', 'Nettoiement des artères principales'],
  };
  const typeToCat: Record<CollectionType, WasteCategory[]> = {
    household: ['household', 'household', 'organic'],
    selective: ['plastic', 'cardboard', 'paper', 'glass', 'metal'],
    bulky: ['metal', 'household'],
    green: ['organic'],
    construction: ['construction'],
    industrial: ['industrial', 'metal', 'plastic'],
    street_cleaning: ['household'],
  };
  const operations: Operation[] = [];
  for (let i = 0; i < 50; i++) {
    const offset = i < 34 ? -int(1, 28) : i < 42 ? 0 : int(1, 8);
    const zone = zones[(i * 7) % 30];
    const team = teams.find((t) => t.id === zone.teamIds[0])!;
    const type = pick<CollectionType>(['household', 'household', 'household', 'selective', 'bulky', 'green', 'construction', 'industrial', 'street_cleaning']);
    let status: OperationStatus;
    if (offset < 0) status = chance(0.86) ? 'completed' : chance(0.5) ? 'failed' : 'cancelled';
    else if (offset === 0) status = pick<OperationStatus>(['in_progress', 'in_progress', 'assigned', 'completed', 'pending']);
    else status = chance(0.55) ? 'assigned' : 'pending';
    const vehicle = vehicles.find((v) => v.teamId === team.id && v.status !== 'out_of_service') ?? vehicles.find((v) => v.teamId === team.id);
    const hour = team.shift === 'night' ? 21 : team.shift === 'afternoon' ? 13 : int(5, 9);
    const minute = pick([0, 15, 30, 45]);
    const est = type === 'household' ? int(40, 90) * 100 : type === 'street_cleaning' ? int(8, 20) * 100 : int(15, 60) * 100;
    const zoneContainers = containers.filter((c) => c.zoneId === zone.id).map((c) => c.id);
    const created = iso(offset - int(1, 4), int(9, 16));
    const history: Operation['history'] = [{ date: created, label: 'Opération créée', by: 'Samira Haddad' }];
    const assigned = status !== 'pending';
    if (assigned) history.push({ date: iso(offset - 1, 15), label: `Assignée à ${team.name}`, by: 'Samira Haddad' });
    if (['in_progress', 'completed', 'failed'].includes(status)) history.push({ date: iso(offset, hour, minute), label: 'Démarrage de la tournée' });
    if (status === 'completed') history.push({ date: iso(offset, hour + 3, int(0, 59)), label: 'Opération terminée', note: 'Tous les points collectés' });
    if (status === 'failed') history.push({ date: iso(offset, hour + 2), label: 'Opération échouée', note: pick(['Panne véhicule en cours de tournée', 'Accès bloqué (travaux de voirie)', 'Intempéries — tournée interrompue']) });
    if (status === 'cancelled') history.push({ date: iso(offset - 1, 18), label: 'Opération annulée', note: 'Reprogrammée suite à jour férié' });
    const collected = status === 'completed' ? Math.round(est * float(0.82, 1.15, 2)) : undefined;
    operations.push({
      id: `op-${pad(i + 1)}`,
      reference: `OP-${new Date(NOW).getFullYear()}-${pad(i + 101, 4)}`,
      title: `${pick(opTitles[type])} — ${zone.commune}`,
      type,
      zoneId: zone.id,
      teamId: assigned ? team.id : undefined,
      driverId: assigned ? vehicle?.driverId ?? team.memberIds[0] : undefined,
      vehicleId: assigned ? vehicle?.id : undefined,
      scheduledDate: ymd(offset),
      scheduledTime: `${pad(hour, 2)}:${pad(minute, 2)}`,
      priority: pick<Priority>(['normal', 'normal', 'normal', 'high', 'low', 'urgent']),
      status,
      estimatedKg: est,
      collectedKg: collected,
      containerIds: zoneContainers,
      notes: chance(0.3) ? pick(['Attention : marché hebdomadaire sur le circuit.', 'Prévoir 2 agents supplémentaires.', 'Accès difficile rue étroite — utiliser le petit porteur.']) : undefined,
      history,
      createdAt: created,
      completedAt: status === 'completed' ? history[history.length - 1].date : undefined,
    });
  }
  operations.sort((a, b) => (b.scheduledDate + b.scheduledTime).localeCompare(a.scheduledDate + a.scheduledTime));

  // ---------- facilities
  const facilities: Facility[] = [
    { id: 'fac-001', name: 'Centre de tri Alger-Ouest', type: 'sorting_center', wilaya: 'Alger', address: 'Zone industrielle, Ouled Fayet', lat: 36.735, lng: 2.95, capacityTonsPerDay: 120, manager: 'Nadia Belkacem', phone: '023 45 12 30', acceptedCategories: ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'household'], active: true },
    { id: 'fac-002', name: 'Unité de recyclage plastique Mitidja', type: 'recycling_plant', wilaya: 'Blida', address: 'Zone d’activités, Boufarik', lat: 36.585, lng: 2.92, capacityTonsPerDay: 40, manager: 'Karim Ouali', phone: '025 41 88 10', acceptedCategories: ['plastic', 'metal'], active: true },
    { id: 'fac-003', name: 'Centre de tri Oran-Est', type: 'sorting_center', wilaya: 'Oran', address: 'Route de Hassi Ameur, Bir El Djir', lat: 35.705, lng: -0.5, capacityTonsPerDay: 90, manager: 'Houda Benamar', phone: '041 33 70 25', acceptedCategories: ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'household'], active: true },
    { id: 'fac-004', name: 'Plateforme de compostage Hauts-Plateaux', type: 'composting', wilaya: 'Sétif', address: 'Route d’El Eulma, Sétif', lat: 36.175, lng: 5.48, capacityTonsPerDay: 35, manager: 'Riad Ferhat', phone: '036 82 14 60', acceptedCategories: ['organic'], active: true },
    { id: 'fac-005', name: 'CET intercommunal Constantine', type: 'cet', wilaya: 'Constantine', address: 'Route d’El Khroub, Constantine', lat: 36.3, lng: 6.66, capacityTonsPerDay: 450, manager: 'Salim Guerfi', phone: '031 92 40 17', acceptedCategories: ['household', 'construction', 'industrial'], active: true },
  ];
  const facilityFor = (cat: WasteCategory, w: Wilaya): Facility => {
    if (cat === 'organic') return facilities[3];
    if (['household', 'construction', 'industrial'].includes(cat)) return w === 'Constantine' || w === 'Sétif' ? facilities[4] : w === 'Oran' ? facilities[2] : facilities[0];
    if (w === 'Oran') return facilities[2];
    if (cat === 'plastic' && chance(0.4)) return facilities[1];
    return facilities[0];
  };

  // ---------- waste records (≈ 6 months)
  const wasteRecords: WasteRecord[] = [];
  const destOf = (cat: WasteCategory): WasteRecord['destination'] =>
    cat === 'organic' ? (chance(0.7) ? 'composting' : 'landfill') : ['plastic', 'paper', 'cardboard', 'glass', 'metal'].includes(cat) ? 'recycling' : 'landfill';
  operations
    .filter((o) => o.status === 'completed')
    .forEach((o) => {
      const z = zones.find((x) => x.id === o.zoneId)!;
      const cat = pick(typeToCat[o.type]);
      const dest = destOf(cat);
      wasteRecords.push({
        id: `wst-${pad(wasteRecords.length + 1, 4)}`,
        reference: `PES-${pad(wasteRecords.length + 5001, 5)}`,
        date: o.completedAt!,
        category: cat,
        weightKg: o.collectedKg!,
        zoneId: o.zoneId,
        operationId: o.id,
        containerId: o.containerIds[0],
        vehicleId: o.vehicleId,
        teamId: o.teamId,
        destination: dest,
        facilityId: dest === 'landfill' || dest === 'composting' || dest === 'recycling' ? facilityFor(cat, z.wilaya).id : undefined,
      });
    });
  for (let d = 180; d >= 1; d--) {
    const growth = 1 + (180 - d) / 900;
    const n = int(2, 4);
    for (let k = 0; k < n; k++) {
      const z = zones[int(0, 29)];
      const cat = pick<WasteCategory>(['household', 'household', 'household', 'household', 'organic', 'organic', 'plastic', 'cardboard', 'paper', 'glass', 'metal', 'construction', 'industrial']);
      const base: Record<WasteCategory, [number, number]> = {
        household: [4000, 9500],
        organic: [1500, 4500],
        plastic: [400, 1500],
        paper: [300, 1100],
        cardboard: [500, 1800],
        glass: [300, 1200],
        metal: [200, 900],
        construction: [3000, 12000],
        industrial: [800, 3500],
      };
      const dest = destOf(cat);
      const team = teams.find((t) => t.zoneIds.includes(z.id));
      const c = containers.find((x) => x.zoneId === z.id && (x.wasteCategory === cat || chance(0.3)));
      wasteRecords.push({
        id: `wst-${pad(wasteRecords.length + 1, 4)}`,
        reference: `PES-${pad(wasteRecords.length + 5001, 5)}`,
        date: iso(-d, int(5, 15), int(0, 59)),
        category: cat,
        weightKg: Math.round(int(base[cat][0], base[cat][1]) * growth),
        zoneId: z.id,
        containerId: c?.id,
        teamId: team?.id,
        vehicleId: team?.vehicleIds[0],
        destination: dest,
        facilityId: facilityFor(cat, z.wilaya).id,
      });
    }
  }
  wasteRecords.sort((a, b) => b.date.localeCompare(a.date));
  // a few fresh records awaiting orientation (workflow E)
  wasteRecords.slice(0, 4).forEach((w) => {
    if (['plastic', 'cardboard', 'paper', 'glass', 'metal'].includes(w.category)) {
      w.destination = 'pending';
      w.facilityId = undefined;
    }
  });

  // ---------- receptions, sorting, inventory
  const recoveryShare: Record<WasteCategory, WasteCategory[]> = {
    household: ['plastic', 'cardboard', 'metal', 'organic'],
    plastic: ['plastic'],
    paper: ['paper', 'cardboard'],
    cardboard: ['cardboard', 'paper'],
    glass: ['glass'],
    metal: ['metal'],
    organic: ['organic'],
    construction: ['metal'],
    industrial: ['metal', 'plastic'],
  };
  const receptions: Reception[] = [];
  const movements: InventoryMovement[] = [];
  const invMap = new Map<string, number>();
  wasteRecords
    .filter((w) => w.destination === 'recycling' || w.destination === 'composting')
    .slice(0, 34)
    .forEach((w, idx) => {
      const declared = w.weightKg;
      const daysAgo = (NOW - new Date(w.date).getTime()) / DAY;
      const status: Reception['status'] = idx < 3 ? 'in_transit' : idx < 7 ? 'received' : 'sorted';
      const tare = int(7, 13) * 1000;
      const net = status === 'in_transit' ? undefined : Math.round(declared * float(0.94, 1.03, 2));
      const r: Reception = {
        id: `rec-${pad(receptions.length + 1)}`,
        reference: `REC-${pad(receptions.length + 3001, 5)}`,
        facilityId: w.facilityId!,
        date: w.date,
        category: w.category,
        declaredKg: declared,
        grossKg: net !== undefined ? net + tare : undefined,
        tareKg: net !== undefined ? tare : undefined,
        netKg: net,
        vehicleId: w.vehicleId,
        wasteRecordId: w.id,
        status,
      };
      if (status === 'sorted' && net) {
        const mats = recoveryShare[w.category];
        const recoverable = net * (w.category === 'household' ? 0.32 : float(0.78, 0.92, 2));
        r.recovered = mats.map((m, k) => ({
          material: m,
          kg: Math.round(mats.length === 1 ? recoverable : k === 0 ? recoverable * 0.65 : (recoverable * 0.35) / (mats.length - 1)),
        }));
        r.rejectsKg = Math.max(0, net - r.recovered.reduce((s, x) => s + x.kg, 0));
        r.sortedAt = new Date(new Date(w.date).getTime() + Math.min(daysAgo, 1) * DAY * 0.5).toISOString();
        r.recovered.forEach((x) => {
          const key = `${r.facilityId}|${x.material}`;
          invMap.set(key, (invMap.get(key) ?? 0) + x.kg);
          movements.push({ id: `mov-${pad(movements.length + 1)}`, date: r.sortedAt!, facilityId: r.facilityId, material: x.material, kg: x.kg, kind: 'sorting', reference: r.reference });
        });
      }
      receptions.push(r);
      w.receptionId = r.id;
    });

  const prices: Record<WasteCategory, number> = { plastic: 32, paper: 12, cardboard: 14, glass: 6, metal: 55, organic: 3, household: 0, construction: 0, industrial: 0 };
  const buyers = ['Plasti-Recup SARL (fictif)', 'Papeterie Nouvelle Mitidja (fictif)', 'Ferraille Recyclage Est (fictif)', 'Verrerie Méditerranée (fictif)', 'AgroCompost DZ (fictif)'];
  // sales (stock outflows)
  [...invMap.entries()].forEach(([key, qty], i) => {
    if (qty > 1500 && i % 2 === 0) {
      const [facilityId, material] = key.split('|') as [string, WasteCategory];
      const sold = Math.round(qty * 0.45);
      invMap.set(key, qty - sold);
      movements.push({ id: `mov-${pad(movements.length + 1)}`, date: iso(-int(1, 20), 11), facilityId, material, kg: -sold, kind: 'sale', reference: `VTE-${pad(movements.length + 801, 4)}`, buyer: pick(buyers), amount: sold * prices[material] });
    }
  });
  movements.sort((a, b) => b.date.localeCompare(a.date));
  const inventory: InventoryItem[] = [...invMap.entries()].map(([key, qty], i) => {
    const [facilityId, material] = key.split('|') as [string, WasteCategory];
    return { id: `inv-${pad(i + 1)}`, facilityId, material, quantityKg: qty, pricePerKg: prices[material], updatedAt: iso(-int(0, 5)) };
  });

  // ---------- complaints (20)
  const complaintDescriptions: Record<ComplaintCategory, string[]> = {
    overflow: ['Le bac devant l’immeuble déborde depuis deux jours, les sacs s’accumulent sur le trottoir.', 'Conteneur plein, les chats éventrent les sacs.'],
    missed_collection: ['Le camion n’est pas passé hier soir dans notre rue.', 'Aucune collecte depuis vendredi dans la cité.'],
    illegal_dumping: ['Dépôt sauvage de gravats à côté de l’école primaire.', 'Des déchets sont jetés sur le terrain vague derrière le marché.'],
    damaged_container: ['Le couvercle du bac est cassé et une roue manque.', 'Bac brûlé, il faut le remplacer.'],
    odor: ['Fortes odeurs près du point de collecte, surtout l’après-midi.', 'Le lavage des bacs n’a pas été fait depuis longtemps.'],
    noise: ['La collecte de nuit est très bruyante vers 2h du matin.', 'Le compacteur reste moteur allumé longtemps sous les fenêtres.'],
    other: ['Demande d’installation d’un nouveau bac dans la cité.', 'Proposition : ajouter un point de tri sélectif près de la mosquée.'],
  };
  const complaintStatuses: ComplaintStatus[] = ['new', 'new', 'new', 'new', 'assigned', 'assigned', 'assigned', 'in_progress', 'in_progress', 'in_progress', 'resolved', 'resolved', 'resolved', 'resolved', 'resolved', 'resolved', 'resolved', 'resolved', 'rejected', 'in_progress'];
  const complaints: Complaint[] = complaintStatuses.map((status, i) => {
    const z = zones[(i * 3 + 1) % 30];
    const cat = pick<ComplaintCategory>(['overflow', 'overflow', 'missed_collection', 'illegal_dumping', 'damaged_container', 'odor', 'noise', 'other']);
    const offset = -int(0, 30);
    const p = jitter(z.lat, z.lng, z.radius * 0.7);
    const team = teams.find((t) => t.zoneIds.includes(z.id))!;
    const history: Complaint['history'] = [{ date: iso(offset, int(8, 18), int(0, 59)), label: 'Réclamation enregistrée' }];
    if (status !== 'new' && status !== 'rejected') history.push({ date: iso(offset, 19), label: `Assignée à ${team.name}`, by: 'Samira Haddad' });
    if (status === 'in_progress' || status === 'resolved') history.push({ date: iso(offset + 1, 8), label: 'Intervention en cours' });
    if (status === 'resolved') history.push({ date: iso(offset + 1, 12), label: 'Réclamation résolue', note: 'Intervention effectuée, site nettoyé.' });
    if (status === 'rejected') history.push({ date: iso(offset + 1, 10), label: 'Réclamation rejetée', note: 'Hors périmètre de collecte (voie privée).' });
    const first = pick(chance(0.5) ? FIRST_M : FIRST_F);
    return {
      id: `cpl-${pad(i + 1)}`,
      reference: `REQ-${pad(i + 2401, 5)}`,
      citizenName: `${first} ${pick(LAST)}`,
      citizenPhone: phone(),
      category: cat,
      channel: pick(['phone', 'web', 'mobile', 'counter', 'social'] as const),
      description: pick(complaintDescriptions[cat]),
      address: `${pick(STREETS)}, ${z.commune}`,
      zoneId: z.id,
      lat: p.lat,
      lng: p.lng,
      priority: pick<Priority>(['normal', 'normal', 'high', 'low', 'urgent']),
      status,
      teamId: status !== 'new' && status !== 'rejected' ? team.id : undefined,
      createdAt: history[0].date,
      resolvedAt: status === 'resolved' ? history[history.length - 1].date : undefined,
      history,
    };
  });
  complaints.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // ---------- expenses (consistent with maintenance, fuel, salaries)
  const expenses: Expense[] = [];
  const addExpense = (e: Omit<Expense, 'id' | 'reference'>) =>
    expenses.push({ ...e, id: `exp-${pad(expenses.length + 1, 4)}`, reference: `DEP-${pad(expenses.length + 7001, 5)}` });
  maintenance
    .filter((m) => m.status === 'done')
    .forEach((m) => addExpense({ date: m.date, category: 'maintenance', description: `${m.description} — ${vehicles.find((v) => v.id === m.vehicleId)!.registration}`, amount: m.cost, vehicleId: m.vehicleId, supplier: m.garage, paymentMethod: 'transfer' }));
  fuelLogs.forEach((f) => addExpense({ date: f.date, category: 'fuel', description: `Carburant ${f.liters} L — ${vehicles.find((v) => v.id === f.vehicleId)!.registration}`, amount: Math.round(f.liters * f.pricePerLiter), vehicleId: f.vehicleId, supplier: f.station, paymentMethod: 'card' }));
  const payroll = employees.reduce((s, e) => s + e.salary, 0);
  for (let m = 5; m >= 0; m--) {
    const d = new Date(NOW);
    d.setDate(1);
    d.setMonth(d.getMonth() - m);
    const ym = `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-`;
    const today = new Date(NOW).getDate();
    // current month: only expenses whose day has already passed
    const due = (dom: number) => m > 0 || dom <= today;
    if (due(25)) addExpense({ date: ym + '25', category: 'salaries', description: `Salaires et charges sociales (CNAS) — ${pad(d.getMonth() + 1, 2)}/${d.getFullYear()}`, amount: Math.round(payroll * 1.26), paymentMethod: 'transfer' });
    if (due(10)) addExpense({ date: ym + '10', category: 'operational', description: 'Redevance CET — mise en décharge', amount: int(380, 520) * 1000, supplier: 'CET intercommunal (fictif)', paymentMethod: 'transfer' });
    if (due(15)) addExpense({ date: ym + '15', category: 'operational', description: 'Équipements de protection individuelle (gants, gilets)', amount: int(60, 140) * 1000, supplier: 'Sécurité Pro Équipement (fictif)', paymentMethod: 'cheque' });
    if (m % 2 === 0 && due(5)) addExpense({ date: ym + '05', category: 'equipment', description: 'Achat bacs roulants 660 L (lot de 20)', amount: int(18, 24) * 20 * 1000, supplier: 'Plasturgie Algérienne (fictif)', paymentMethod: 'transfer' });
    if (due(20)) addExpense({ date: ym + '20', category: 'other', description: 'Assurances flotte et frais divers', amount: int(90, 180) * 1000, supplier: 'Assurance (fictif)', paymentMethod: 'transfer' });
  }
  expenses.sort((a, b) => b.date.localeCompare(a.date));

  // ---------- invoices (20)
  const clients: { name: string; type: Invoice['clientType'] }[] = [
    { name: 'APC Alger-Centre (démo)', type: 'municipality' },
    { name: 'APC Bab Ezzouar (démo)', type: 'municipality' },
    { name: 'APC Blida (démo)', type: 'municipality' },
    { name: 'APC Oran (démo)', type: 'municipality' },
    { name: 'APC Sétif (démo)', type: 'municipality' },
    { name: 'Centre commercial El Nour (fictif)', type: 'company' },
    { name: 'Hôtel Les Oliviers (fictif)', type: 'company' },
    { name: 'Laiterie Hodna (fictif)', type: 'industrial' },
    { name: 'Briqueterie de la Soummam (fictif)', type: 'industrial' },
    { name: 'Plasti-Recup SARL (fictif)', type: 'recycler' },
  ];
  const invoices: Invoice[] = Array.from({ length: 20 }, (_, i) => {
    const c = clients[i % clients.length];
    const issue = -int(2, 150);
    const due = issue + 30;
    const amountHT = c.type === 'municipality' ? int(28, 95) * 100000 : c.type === 'recycler' ? int(4, 18) * 50000 : int(3, 25) * 50000;
    const ttc = Math.round(amountHT * 1.19);
    let status: Invoice['status'] = due < 0 ? (chance(0.7) ? 'paid' : chance(0.5) ? 'overdue' : 'partial') : chance(0.3) ? 'paid' : chance(0.85) ? 'pending' : 'draft';
    if (i === 0) status = 'draft';
    const paid = status === 'paid' ? ttc : status === 'partial' ? Math.round(ttc * 0.5) : 0;
    const d = dateAt(issue);
    return {
      id: `inv-${pad(i + 1)}`,
      number: `FAC-${d.getFullYear()}-${pad(i + 141, 4)}`,
      client: c.name,
      clientType: c.type,
      issueDate: ymd(issue),
      dueDate: ymd(due),
      description:
        c.type === 'municipality'
          ? `Prestation de collecte et nettoiement — ${pad(d.getMonth() + 1, 2)}/${d.getFullYear()}`
          : c.type === 'recycler'
            ? 'Vente de matières triées (PET, PEHD)'
            : 'Contrat d’enlèvement des déchets assimilés',
      amountHT,
      tvaRate: 0.19,
      paidAmount: paid,
      status,
    };
  });
  invoices.sort((a, b) => b.issueDate.localeCompare(a.issueDate));

  // ---------- organizations + users
  const organizations: Organization[] = [
    { id: 'org-001', name: 'DZ Clean Services SARL (fictif)', type: 'private_company', wilaya: 'Alger', address: 'Lot 12, Zone d’activités, Bab Ezzouar', phone: '023 80 45 00', email: 'contact@demo-dzwaste.dz', nif: '000016123456789', usersLimit: 50, plan: 'enterprise', active: true },
    { id: 'org-002', name: 'Commune de Blida — Service propreté (démo)', type: 'municipality', wilaya: 'Blida', address: 'Siège APC, Blida', phone: '025 40 10 10', email: 'proprete@apc-demo.dz', usersLimit: 25, plan: 'professional', active: true },
    { id: 'org-003', name: 'EPIC Propreté Oran (fictif)', type: 'public_company', wilaya: 'Oran', address: 'Boulevard de l’ALN, Oran', phone: '041 20 30 40', email: 'epic@oran-demo.dz', usersLimit: 40, plan: 'enterprise', active: true },
    { id: 'org-004', name: 'Recyclage Est Algérie SPA (fictif)', type: 'recycler', wilaya: 'Constantine', address: 'Zone industrielle Palma, Constantine', phone: '031 66 77 88', email: 'info@recyclage-demo.dz', usersLimit: 15, plan: 'starter', active: true },
  ];
  const userDefs: [string, Role, string][] = [
    ['Admin Démo', 'super_admin', 'org-001'],
    ['Samira Haddad', 'operations_manager', 'org-001'],
    ['Mourad Kaci', 'company_manager', 'org-001'],
    ['Farid Belaid', 'fleet_manager', 'org-001'],
    ['Nadia Belkacem', 'recycling_manager', 'org-001'],
    ['Lamia Rahmani', 'municipality_admin', 'org-002'],
    ['Hichem Touati', 'supervisor', 'org-001'],
    ['Yacine Benali', 'driver', 'org-001'],
    ['Bilal Saidi', 'worker', 'org-001'],
    ['Houda Benamar', 'municipality_admin', 'org-003'],
    ['Riad Ferhat', 'recycling_manager', 'org-004'],
    ['Adel Meziane', 'supervisor', 'org-003'],
  ];
  const users: User[] = userDefs.map(([name, role, org], i) => ({
    id: `usr-${pad(i + 1)}`,
    fullName: name,
    email: i === 0 ? 'demo@dzwaste.dz' : `${name.split(' ')[0].toLowerCase()}.${name.split(' ').slice(1).join('').toLowerCase()}@demo-dzwaste.dz`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    phone: phone(),
    role,
    organizationId: org,
    active: i !== 8,
    lastLogin: i === 8 ? undefined : iso(-int(0, 12), int(7, 18), int(0, 59)),
    createdAt: iso(-int(30, 300)),
  }));

  // ---------- permissions
  const full = (lvl: PermissionLevel) => Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, lvl])) as Record<string, PermissionLevel>;
  const permissions: Record<Role, Record<string, PermissionLevel>> = {
    super_admin: full('admin'),
    municipality_admin: { ...full('write'), users: 'admin', settings: 'admin', finance: 'read' },
    company_manager: { ...full('write'), finance: 'admin', users: 'admin', settings: 'write' },
    operations_manager: { ...full('write'), finance: 'read', users: 'none', settings: 'read' },
    fleet_manager: { ...full('read'), fleet: 'admin', map: 'read', finance: 'read', users: 'none', settings: 'none', complaints: 'none' },
    supervisor: { ...full('read'), operations: 'write', complaints: 'write', containers: 'write', finance: 'none', users: 'none', settings: 'none', reports: 'read' },
    driver: { ...full('none'), dashboard: 'read', operations: 'read', map: 'read', containers: 'write' },
    worker: { ...full('none'), operations: 'read', containers: 'write' },
    recycling_manager: { ...full('read'), recycling: 'admin', waste: 'write', finance: 'read', users: 'none', settings: 'none', fleet: 'none' },
  };

  // ---------- activities
  const activities: Activity[] = [];
  operations.slice(0, 40).forEach((o) => {
    o.history.slice(1).forEach((h) => {
      activities.push({
        id: `act-${pad(activities.length + 1, 4)}`,
        date: h.date,
        module: 'operations',
        action: h.label,
        label: `${o.reference} — ${h.label}`,
        entityId: o.id,
        employeeIds: o.teamId ? [teams.find((t) => t.id === o.teamId)!.supervisorId!, ...teams.find((t) => t.id === o.teamId)!.memberIds] : [],
      });
    });
  });
  complaints.forEach((c) =>
    c.history.forEach((h) => activities.push({ id: `act-${pad(activities.length + 1, 4)}`, date: h.date, module: 'complaints', action: h.label, label: `${c.reference} — ${h.label}`, entityId: c.id, employeeIds: c.teamId ? teams.find((t) => t.id === c.teamId)!.memberIds : [] })),
  );
  activities.sort((a, b) => b.date.localeCompare(a.date));

  const settings: Settings = {
    orgName: 'DZ Clean Services',
    orgLegalName: 'DZ Clean Services SARL (organisation fictive de démonstration)',
    orgType: 'private_company',
    wilaya: 'Alger',
    address: 'Lot 12, Zone d’activités, Bab Ezzouar, Alger',
    phone: '023 80 45 00',
    email: 'contact@demo-dzwaste.dz',
    website: 'www.demo-dzwaste.dz',
    nif: '000016123456789',
    rc: '16/00-1234567B21',
    accent: 'forest',
    dateFormat: 'dd/mm/yyyy',
    weightUnit: 't',
    pageSize: 10,
    fillAlertThreshold: 85,
    maintenanceAlertDays: 7,
    workdayStart: '05:00',
    workdayEnd: '19:00',
    notifications: { email: true, sms: true, push: false, complaints: true, maintenance: true, containers: true, invoices: true, dailyReport: false },
  };

  return {
    version: DATA_VERSION,
    seededAt: new Date(NOW).toISOString(),
    zones,
    vehicles,
    maintenance,
    fuelLogs,
    employees,
    teams,
    containers,
    operations,
    wasteRecords,
    facilities,
    receptions,
    inventory,
    movements,
    complaints,
    expenses,
    invoices,
    users,
    organizations,
    permissions,
    activities: activities.slice(0, 120),
    settings,
  };
}
