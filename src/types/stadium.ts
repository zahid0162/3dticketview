export type StadiumShape =
  | 'oval'
  | 'rectangle'
  | 'horseshoe'
  | 'octagon'
  | 'amphitheater';

export type EventType = 'football' | 'basketball' | 'concert' | 'cricket' | 'baseball';

export type RoofType = 'none' | 'cantilever' | 'bowl-halo' | 'partial';

export type LightingMode = 'night-floodlight' | 'daylight' | 'sunset';

export type SeatCategory =
  | 'vip'
  | 'premium'
  | 'standard'
  | 'economy'
  | 'accessible';

export interface CategoryMeta {
  label: string;
  color: string;
  price: number;
}

export interface StadiumSection {
  id: string;
  name: string;
  code: string;
  tier: 1 | 2 | 3;
  category: SeatCategory;
  price: number;
  color?: string;
  /** World X center in meters (-90 to +90) */
  x: number;
  /** World Z center in meters (-75 to +75) */
  z: number;
  /** Yaw rotation in radians; local -Z faces the field */
  rotation: number;
  /** Width along the row in meters */
  width: number;
  /** Radial depth from front row to back row in meters */
  depth: number;
  /** 0 = straight block, 0..1 = curved stadium arc */
  curvature: number;
  /** Number of rows in this section */
  rows: number;
  /** Base seat capacity per row */
  seatsPerRow: number;
  /** Extra seats added per upper row (fan-out taper) */
  rowTaper: number;
  /** Starting height above field in meters */
  baseElevation: number;
  /** Rake/slope angle in degrees (15 - 42) */
  slopeAngle: number;
  /** Insert walkway aisle every N seats (0 = no aisles) */
  aisleFrequency: number;
  /** Demo occupancy ratio (0..0.95) for auto-seeding sold seats */
  demoOccupancy: number;
}

export interface StadiumConfig {
  id: string;
  name: string;
  venueLocation: string;
  eventTitle: string;
  eventDate: string;
  currency: string;
  shape: StadiumShape;
  eventType: EventType;
  roofType: RoofType;
  lightingMode: LightingMode;
  fieldScale: number;
  categories: Record<SeatCategory, CategoryMeta>;
  sections: StadiumSection[];
  /** Explicit occupied seat keys: `${sectionId}:${row}:${seat}` */
  occupiedSeats: string[];
  updatedAt: string;
}

export interface SeatCoordinate {
  seatKey: string;
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  tier: 1 | 2 | 3;
  row: number;
  rowLabel: string;
  seatNumber: number;
  category: SeatCategory;
  price: number;
  color: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  occupied: boolean;
}

export interface SelectedSeat {
  seatKey: string;
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  tier: 1 | 2 | 3;
  row: number;
  rowLabel: string;
  seatNumber: number;
  category: SeatCategory;
  price: number;
  worldPosition: [number, number, number];
  lookAtTarget: [number, number, number];
}

export interface BookingSummary {
  stadiumId: string;
  stadiumName: string;
  eventTitle: string;
  buyerName: string;
  buyerEmail: string;
  seats: SelectedSeat[];
  subtotal: number;
  serviceFee: number;
  total: number;
  currency: string;
  bookedAt: string;
}
