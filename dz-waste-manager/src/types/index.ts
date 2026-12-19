/**
 * Shared data models for DZ Waste Manager.
 * All records live in the centralized demo store (src/store) and are
 * persisted to LocalStorage. Every record is fictional demo data.
 */

export type ID = string;

export type Wilaya = 'Alger' | 'Blida' | 'Oran' | 'Constantine' | 'Sétif' | 'Béjaïa';

export type OperationStatus = 'pending' | 'assigned' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type CollectionType = 'household' | 'selective' | 'bulky' | 'green' | 'construction' | 'industrial' | 'street_cleaning';

export type VehicleStatus = 'available' | 'in_operation' | 'maintenance' | 'out_of_service';
export type VehicleType = 'compactor' | 'skip_loader' | 'tipper' | 'hook_lift' | 'sweeper' | 'utility';
export type FuelType = 'diesel' | 'gasoline' | 'gpl';

export type Position = 'driver' | 'worker' | 'supervisor' | 'mechanic' | 'operations_manager' | 'sorting_agent' | 'admin_agent';
export type EmployeeStatus = 'active' | 'on_leave' | 'inactive';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';
export type Shift = 'morning' | 'afternoon' | 'night';

export type WasteCategory =
  | 'household'
  | 'organic'
  | 'plastic'
  | 'paper'
  | 'cardboard'
  | 'glass'
  | 'metal'
  | 'construction'
  | 'industrial';

export type Frequency = 'daily' | 'twice_daily' | 'alternate' | 'weekly' | 'twice_weekly';

export type ContainerType = 'bin_240' | 'bin_660' | 'bin_1100' | 'underground' | 'recycling_point' | 'skip';
export type ContainerStatus = 'active' | 'damaged' | 'maintenance' | 'inactive';

export type ComplaintStatus = 'new' | 'assigned' | 'in_progress' | 'resolved' | 'rejected';
export type ComplaintCategory = 'overflow' | 'missed_collection' | 'illegal_dumping' | 'damaged_container' | 'odor' | 'noise' | 'other';
export type ComplaintChannel = 'phone' | 'web' | 'mobile' | 'counter' | 'social';

export type ReceptionStatus = 'in_transit' | 'received' | 'sorted';

export type ExpenseCategory = 'fuel' | 'maintenance' | 'salaries' | 'operational' | 'equipment' | 'other';
export type InvoiceStatus = 'paid' | 'pending' | 'overdue' | 'partial' | 'draft';

export type Role =
  | 'super_admin'
  | 'municipality_admin'
  | 'company_manager'
  | 'operations_manager'
  | 'fleet_manager'
  | 'supervisor'
  | 'driver'
  | 'worker'
  | 'recycling_manager';

export interface HistoryEntry {
  date: string; // ISO
  label: string;
  note?: string;
  by?: string;
}

export interface Zone {
  id: ID;
  code: string;
  name: string;
  commune: string;
  wilaya: Wilaya;
  lat: number;
  lng: number;
  radius: number; // meters (approximate service area)
  population: number;
  areaKm2: number;
  frequency: Frequency;
  teamIds: ID[];
  performance: number; // %
  notes?: string;
  createdAt: string;
}

export interface Vehicle {
  id: ID;
  code: string;
  registration: string;
  type: VehicleType;
  brand: string;
  model: string;
  year: number;
  capacityKg: number;
  fuelType: FuelType;
  fuelLevel: number; // %
  consumption: number; // L / 100 km
  mileage: number; // km
  status: VehicleStatus;
  driverId?: ID;
  teamId?: ID;
  wilaya: Wilaya;
  lastMaintenance: string;
  nextMaintenance: string;
  insuranceExpiry: string;
  // simulated (demo) position
  lat: number;
  lng: number;
  createdAt: string;
}

export interface MaintenanceRecord {
  id: ID;
  vehicleId: ID;
  date: string;
  type: 'preventive' | 'corrective' | 'inspection' | 'tires' | 'oil_change';
  description: string;
  cost: number;
  mileage: number;
  garage: string;
  status: 'scheduled' | 'done';
}

export interface FuelLog {
  id: ID;
  vehicleId: ID;
  date: string;
  liters: number;
  pricePerLiter: number;
  station: string;
  mileage: number;
}

export interface Employee {
  id: ID;
  matricule: string;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  position: Position;
  teamId?: ID;
  wilaya: Wilaya;
  hireDate: string;
  salary: number; // DZD / month
  status: EmployeeStatus;
  shift: Shift;
  workDays: number[]; // 0 = Sunday … 6 = Saturday
  licenseCategory?: string;
  attendance: { date: string; status: AttendanceStatus }[];
  createdAt: string;
}

export interface Team {
  id: ID;
  code: string;
  name: string;
  supervisorId?: ID;
  memberIds: ID[];
  vehicleIds: ID[];
  zoneIds: ID[];
  shift: Shift;
  workDays: number[];
  color: string;
  performance: number;
  createdAt: string;
}

export interface Container {
  id: ID;
  code: string; // also QR payload
  type: ContainerType;
  capacityL: number;
  zoneId: ID;
  address: string;
  lat: number;
  lng: number;
  wasteCategory: WasteCategory;
  fillLevel: number; // %
  status: ContainerStatus;
  installedAt: string;
  lastCollection?: string;
  qrGenerated: boolean;
}

export interface Operation {
  id: ID;
  reference: string;
  title: string;
  type: CollectionType;
  zoneId: ID;
  teamId?: ID;
  driverId?: ID;
  vehicleId?: ID;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  priority: Priority;
  status: OperationStatus;
  estimatedKg: number;
  collectedKg?: number;
  containerIds: ID[];
  notes?: string;
  history: HistoryEntry[];
  createdAt: string;
  completedAt?: string;
}

export interface WasteRecord {
  id: ID;
  reference: string;
  date: string; // ISO
  category: WasteCategory;
  weightKg: number;
  zoneId: ID;
  operationId?: ID;
  containerId?: ID;
  vehicleId?: ID;
  teamId?: ID;
  destination: 'landfill' | 'recycling' | 'composting' | 'pending';
  facilityId?: ID;
  receptionId?: ID;
  notes?: string;
}

export interface Facility {
  id: ID;
  name: string;
  type: 'sorting_center' | 'recycling_plant' | 'composting' | 'cet'; // CET = centre d'enfouissement technique
  wilaya: Wilaya;
  address: string;
  lat: number;
  lng: number;
  capacityTonsPerDay: number;
  manager: string;
  phone: string;
  acceptedCategories: WasteCategory[];
  active: boolean;
}

export interface Reception {
  id: ID;
  reference: string;
  facilityId: ID;
  date: string;
  category: WasteCategory;
  declaredKg: number;
  grossKg?: number;
  tareKg?: number;
  netKg?: number;
  vehicleId?: ID;
  wasteRecordId?: ID;
  status: ReceptionStatus;
  sortedAt?: string;
  recovered?: { material: WasteCategory; kg: number }[];
  rejectsKg?: number;
}

export interface InventoryItem {
  id: ID;
  facilityId: ID;
  material: WasteCategory;
  quantityKg: number;
  pricePerKg: number; // DZD resale value
  updatedAt: string;
}

export interface InventoryMovement {
  id: ID;
  date: string;
  facilityId: ID;
  material: WasteCategory;
  kg: number; // positive = in, negative = out
  kind: 'sorting' | 'sale' | 'transfer' | 'adjustment';
  reference: string;
  buyer?: string;
  amount?: number;
}

export interface Complaint {
  id: ID;
  reference: string;
  citizenName: string;
  citizenPhone: string;
  category: ComplaintCategory;
  channel: ComplaintChannel;
  description: string;
  address: string;
  zoneId: ID;
  lat: number;
  lng: number;
  priority: Priority;
  status: ComplaintStatus;
  teamId?: ID;
  photo?: string; // data URL
  createdAt: string;
  resolvedAt?: string;
  history: HistoryEntry[];
}

export interface Expense {
  id: ID;
  reference: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number; // DZD
  vehicleId?: ID;
  employeeId?: ID;
  supplier?: string;
  paymentMethod: 'transfer' | 'cheque' | 'cash' | 'card';
}

export interface Invoice {
  id: ID;
  number: string;
  client: string;
  clientType: 'municipality' | 'company' | 'industrial' | 'recycler';
  issueDate: string;
  dueDate: string;
  description: string;
  amountHT: number;
  tvaRate: number; // 0.19
  paidAmount: number;
  status: InvoiceStatus;
}

export interface User {
  id: ID;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  organizationId: ID;
  active: boolean;
  lastLogin?: string;
  createdAt: string;
}

export interface Organization {
  id: ID;
  name: string;
  type: 'municipality' | 'public_company' | 'private_company' | 'recycler';
  wilaya: Wilaya;
  address: string;
  phone: string;
  email: string;
  nif?: string;
  usersLimit: number;
  plan: 'starter' | 'professional' | 'enterprise';
  active: boolean;
}

export type PermissionLevel = 'none' | 'read' | 'write' | 'admin';

export interface Activity {
  id: ID;
  date: string;
  module: string;
  action: string;
  label: string;
  entityId?: ID;
  employeeIds?: ID[];
}

export interface Settings {
  orgName: string;
  orgLegalName: string;
  orgType: Organization['type'];
  wilaya: Wilaya;
  address: string;
  phone: string;
  email: string;
  website: string;
  nif: string;
  rc: string;
  logo?: string; // data URL
  accent: 'forest' | 'emerald' | 'teal';
  dateFormat: 'dd/mm/yyyy' | 'yyyy-mm-dd';
  weightUnit: 'kg' | 't';
  pageSize: number;
  fillAlertThreshold: number;
  maintenanceAlertDays: number;
  workdayStart: string;
  workdayEnd: string;
  notifications: {
    email: boolean;
    sms: boolean;
    push: boolean;
    complaints: boolean;
    maintenance: boolean;
    containers: boolean;
    invoices: boolean;
    dailyReport: boolean;
  };
}

export interface DemoState {
  version: number;
  seededAt: string;
  zones: Zone[];
  vehicles: Vehicle[];
  maintenance: MaintenanceRecord[];
  fuelLogs: FuelLog[];
  employees: Employee[];
  teams: Team[];
  containers: Container[];
  operations: Operation[];
  wasteRecords: WasteRecord[];
  facilities: Facility[];
  receptions: Reception[];
  inventory: InventoryItem[];
  movements: InventoryMovement[];
  complaints: Complaint[];
  expenses: Expense[];
  invoices: Invoice[];
  users: User[];
  organizations: Organization[];
  permissions: Record<Role, Record<string, PermissionLevel>>;
  activities: Activity[];
  settings: Settings;
}

export type CollectionKey = {
  [K in keyof DemoState]: DemoState[K] extends { id: ID }[] ? K : never;
}[keyof DemoState];

export type ItemOf<K extends CollectionKey> = DemoState[K] extends (infer T)[] ? T : never;
