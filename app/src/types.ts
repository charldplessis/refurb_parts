export interface DeviceType {
  id: number;
  name: string;
}

export interface Device {
  id: number;
  serial_number: string;
  imei1: string | null;
  imei2: string | null;
  colour: string | null;
  model_name: string | null;
}

export interface Part {
  id: number;
  damage_type_id: number;
  name: string;
}

export interface DamageType {
  id: number;
  name: string;
  parts: Part[];
}

export interface RepairLogItem {
  id: number;
  repair_log_id: number;
  damage_type_id: number;
  damage_type_name: string;
  part_id: number | null;
  part_name: string | null;
  action: 'repaired' | 'replaced';
}

export interface RepairLog {
  id: number;
  device_type_id: number;
  device_type_name: string;
  serial_number: string;
  review_date: string;
  created_at: string;
  loop_care: boolean | number;
  notes: string | null;
  customer_name: string | null;
  customer_contact: string | null;
  repair_completed_date: string | null;
  items: RepairLogItem[];
}

export interface DashboardData {
  month: string;
  total_repairs: number;
  total_items: number;
  by_device: { name: string; count: number }[];
  by_damage_type: { name: string; count: number }[];
  by_part: {
    part: string;
    damage_type: string;
    repaired: number;
    replaced: number;
    total: number;
  }[];
}

export interface RepairLogItemDraft {
  damage_type_id: number;
  part_id: number | null;
  action: 'repaired' | 'replaced';
}
