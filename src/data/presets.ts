import {
  CategoryMeta,
  EventType,
  RoofType,
  SeatCategory,
  StadiumConfig,
  StadiumSection,
  StadiumShape,
} from '../types/stadium';

export const DEFAULT_CATEGORIES: Record<SeatCategory, CategoryMeta> = {
  vip: { label: 'VIP Club', color: '#F59E0B', price: 280 },
  premium: { label: 'Premium Bowl', color: '#10B981', price: 165 },
  standard: { label: 'Standard Stand', color: '#38BDF8', price: 95 },
  economy: { label: 'Upper Deck', color: '#818CF8', price: 55 },
  accessible: { label: 'Accessible', color: '#2DD4BF', price: 85 },
};

function makeSection(
  partial: Partial<StadiumSection> & {
    id: string;
    name: string;
    code: string;
    x: number;
    z: number;
  }
): StadiumSection {
  const rotation =
    partial.rotation !== undefined
      ? partial.rotation
      : Math.atan2(partial.x, partial.z);

  return {
    tier: 1,
    category: 'standard',
    price: 95,
    rotation,
    width: 18,
    depth: 11,
    curvature: 0.25,
    rows: 10,
    seatsPerRow: 18,
    rowTaper: 0.3,
    baseElevation: 1.5,
    slopeAngle: 26,
    aisleFrequency: 9,
    demoOccupancy: 0.25,
    ...partial,
  };
}

/**
 * Generates an architecturally proportioned set of lower & upper sections
 * tailored to the chosen stadium shape and event center type.
 */
export function generateBowlSections(
  shape: StadiumShape,
  eventType: EventType
): StadiumSection[] {
  const isCompactCourt = eventType === 'basketball';
  const rxBase = isCompactCourt ? 24 : 36;
  const rzBase = isCompactCourt ? 19 : 27;

  if (shape === 'rectangle') {
    const sections: StadiumSection[] = [];
    // North & South Lower Sidelines (3 segments each)
    [-22, 0, 22].forEach((offsetX, idx) => {
      const codes = ['101', '102', '103'];
      const nCodes = ['111', '112', '113'];
      const isCenter = idx === 1;
      sections.push(
        makeSection({
          id: `sec-s-${idx}`,
          name: isCenter ? 'South VIP Sideline' : `South Lower ${codes[idx]}`,
          code: `S${codes[idx]}`,
          tier: 1,
          category: isCenter ? 'vip' : 'premium',
          price: isCenter ? 280 : 165,
          x: offsetX,
          z: rzBase + 6,
          rotation: 0,
          width: 20,
          depth: 10,
          curvature: 0,
          rows: 9,
          seatsPerRow: 20,
          rowTaper: 0,
          baseElevation: 1.2,
          slopeAngle: 24,
          aisleFrequency: 10,
          demoOccupancy: isCenter ? 0.42 : 0.28,
        }),
        makeSection({
          id: `sec-n-${idx}`,
          name: isCenter ? 'North Royal Box' : `North Lower ${nCodes[idx]}`,
          code: `N${nCodes[idx]}`,
          tier: 1,
          category: isCenter ? 'vip' : 'premium',
          price: isCenter ? 280 : 165,
          x: offsetX,
          z: -(rzBase + 6),
          rotation: Math.PI,
          width: 20,
          depth: 10,
          curvature: 0,
          rows: 9,
          seatsPerRow: 20,
          rowTaper: 0,
          baseElevation: 1.2,
          slopeAngle: 24,
          aisleFrequency: 10,
          demoOccupancy: isCenter ? 0.35 : 0.24,
        })
      );
    });

    // East & West Endzones
    [-10, 10].forEach((offsetZ, idx) => {
      sections.push(
        makeSection({
          id: `sec-e-${idx}`,
          name: `East End ${idx + 1}`,
          code: `E10${idx + 1}`,
          tier: 1,
          category: 'standard',
          price: 95,
          x: rxBase + 6,
          z: offsetZ,
          rotation: Math.PI / 2,
          width: 18,
          depth: 10,
          curvature: 0,
          rows: 9,
          seatsPerRow: 18,
          rowTaper: 0,
          baseElevation: 1.2,
          slopeAngle: 25,
          aisleFrequency: 9,
          demoOccupancy: 0.2,
        }),
        makeSection({
          id: `sec-w-${idx}`,
          name: `West End ${idx + 1}`,
          code: `W10${idx + 1}`,
          tier: 1,
          category: 'standard',
          price: 95,
          x: -(rxBase + 6),
          z: offsetZ,
          rotation: -Math.PI / 2,
          width: 18,
          depth: 10,
          curvature: 0,
          rows: 9,
          seatsPerRow: 18,
          rowTaper: 0,
          baseElevation: 1.2,
          slopeAngle: 25,
          aisleFrequency: 9,
          demoOccupancy: 0.22,
        })
      );
    });

    // Upper North & South Decks
    [-18, 18].forEach((offsetX, idx) => {
      sections.push(
        makeSection({
          id: `sec-us-${idx}`,
          name: `South Upper ${201 + idx}`,
          code: `S${201 + idx}`,
          tier: 2,
          category: 'economy',
          price: 55,
          x: offsetX,
          z: rzBase + 19,
          rotation: 0,
          width: 30,
          depth: 11,
          curvature: 0,
          rows: 10,
          seatsPerRow: 28,
          rowTaper: 0,
          baseElevation: 7.4,
          slopeAngle: 31,
          aisleFrequency: 14,
          demoOccupancy: 0.16,
        }),
        makeSection({
          id: `sec-un-${idx}`,
          name: `North Upper ${211 + idx}`,
          code: `N${211 + idx}`,
          tier: 2,
          category: 'economy',
          price: 55,
          x: offsetX,
          z: -(rzBase + 19),
          rotation: Math.PI,
          width: 30,
          depth: 11,
          curvature: 0,
          rows: 10,
          seatsPerRow: 28,
          rowTaper: 0,
          baseElevation: 7.4,
          slopeAngle: 31,
          aisleFrequency: 14,
          demoOccupancy: 0.18,
        })
      );
    });

    return sections;
  }

  if (shape === 'horseshoe' || shape === 'amphitheater') {
    const isAmp = shape === 'amphitheater';
    const sections: StadiumSection[] = [];
    // Wrap from -105 deg to +105 deg around South/East/West, leaving North open for Stage/Sightline
    const lowerCount = isAmp ? 5 : 7;
    const startAngle = isAmp ? -Math.PI * 0.48 : -Math.PI * 0.68;
    const endAngle = isAmp ? Math.PI * 0.48 : Math.PI * 0.68;

    for (let i = 0; i < lowerCount; i++) {
      const frac = lowerCount > 1 ? i / (lowerCount - 1) : 0.5;
      const angle = startAngle + frac * (endAngle - startAngle);
      const radiusX = rxBase + 4;
      const radiusZ = rzBase + 8;
      const x = Math.sin(angle) * radiusX;
      const z = Math.cos(angle) * radiusZ;
      const isFrontCenter = Math.abs(angle) < 0.35;

      sections.push(
        makeSection({
          id: `sec-hs-l-${i}`,
          name: isFrontCenter ? `Floor Center ${101 + i}` : `Bowl Lower ${101 + i}`,
          code: `B${101 + i}`,
          tier: 1,
          category: isFrontCenter ? 'vip' : 'premium',
          price: isFrontCenter ? 280 : 165,
          x: Number(x.toFixed(1)),
          z: Number(z.toFixed(1)),
          rotation: Math.atan2(x, z),
          width: isAmp ? 16 : 15,
          depth: 11,
          curvature: 0.45,
          rows: 10,
          seatsPerRow: 16,
          rowTaper: 0.4,
          baseElevation: 1.4,
          slopeAngle: 25,
          aisleFrequency: 8,
          demoOccupancy: isFrontCenter ? 0.45 : 0.25,
        })
      );
    }

    // Upper Balcony Arc
    const upperCount = isAmp ? 4 : 5;
    for (let i = 0; i < upperCount; i++) {
      const frac = upperCount > 1 ? i / (upperCount - 1) : 0.5;
      const angle = startAngle * 0.92 + frac * (endAngle * 0.92 - startAngle * 0.92);
      const radiusX = rxBase + 19;
      const radiusZ = rzBase + 22;
      const x = Math.sin(angle) * radiusX;
      const z = Math.cos(angle) * radiusZ;

      sections.push(
        makeSection({
          id: `sec-hs-u-${i}`,
          name: `Balcony ${201 + i}`,
          code: `U${201 + i}`,
          tier: 2,
          category: i === 1 || i === 2 ? 'standard' : 'economy',
          price: i === 1 || i === 2 ? 95 : 55,
          x: Number(x.toFixed(1)),
          z: Number(z.toFixed(1)),
          rotation: Math.atan2(x, z),
          width: 21,
          depth: 11,
          curvature: 0.5,
          rows: 10,
          seatsPerRow: 20,
          rowTaper: 0.4,
          baseElevation: 7.8,
          slopeAngle: 31,
          aisleFrequency: 10,
          demoOccupancy: 0.18,
        })
      );
    }

    return sections;
  }

  // Oval or Octagon: Full 360-degree multi-tier bowl
  const isOctagon = shape === 'octagon';
  const lowerTotal = isOctagon ? 8 : 12;
  const sections: StadiumSection[] = [];

  for (let i = 0; i < lowerTotal; i++) {
    const angle = (i / lowerTotal) * Math.PI * 2;
    const rx = rxBase + 5;
    const rz = rzBase + 5;
    const x = Math.sin(angle) * rx;
    const z = Math.cos(angle) * rz;

    const absCos = Math.abs(Math.cos(angle));
    const isSidelineCenter = absCos > 0.85;
    const isSidelineWing = absCos > 0.45 && !isSidelineCenter;
    const category: SeatCategory = isSidelineCenter
      ? 'vip'
      : isSidelineWing
        ? 'premium'
        : 'standard';
    const price = DEFAULT_CATEGORIES[category].price;

    sections.push(
      makeSection({
        id: `sec-l-${i}`,
        name: isSidelineCenter
          ? `Club Sideline ${101 + i}`
          : isSidelineWing
            ? `Lower Wing ${101 + i}`
            : `Goal End ${101 + i}`,
        code: `${101 + i}`,
        tier: 1,
        category,
        price,
        x: Number(x.toFixed(1)),
        z: Number(z.toFixed(1)),
        rotation: Math.atan2(x, z),
        width: isOctagon ? 18 : 14.5,
        depth: 10.5,
        curvature: isOctagon ? 0.08 : 0.42,
        rows: 9,
        seatsPerRow: isOctagon ? 17 : 15,
        rowTaper: 0.35,
        baseElevation: 1.3,
        slopeAngle: 24,
        aisleFrequency: 8,
        demoOccupancy: isSidelineCenter ? 0.38 : 0.22,
      })
    );
  }

  // Upper Bowl Tier (8 large sections)
  const upperTotal = 8;
  for (let i = 0; i < upperTotal; i++) {
    const angle = ((i + 0.5) / upperTotal) * Math.PI * 2;
    const rx = rxBase + 19;
    const rz = rzBase + 18.5;
    const x = Math.sin(angle) * rx;
    const z = Math.cos(angle) * rz;
    const absCos = Math.abs(Math.cos(angle));
    const category: SeatCategory = absCos > 0.65 ? 'standard' : 'economy';

    sections.push(
      makeSection({
        id: `sec-u-${i}`,
        name: `Upper Terrace ${201 + i}`,
        code: `${201 + i}`,
        tier: 2,
        category,
        price: DEFAULT_CATEGORIES[category].price,
        x: Number(x.toFixed(1)),
        z: Number(z.toFixed(1)),
        rotation: Math.atan2(x, z),
        width: 22,
        depth: 11.5,
        curvature: isOctagon ? 0.08 : 0.48,
        rows: 10,
        seatsPerRow: 22,
        rowTaper: 0.45,
        baseElevation: 7.6,
        slopeAngle: 31,
        aisleFrequency: 11,
        demoOccupancy: 0.16,
      })
    );
  }

  return sections;
}

export const STADIUM_PRESETS: StadiumConfig[] = [
  {
    id: 'preset-sovereign-oval',
    name: 'Sovereign National Arena',
    venueLocation: 'London · Olympic Park District',
    eventTitle: 'Champions Cup Quarter-Final',
    eventDate: 'Sat, Dec 19 · 20:00',
    currency: 'USD',
    shape: 'oval',
    eventType: 'football',
    roofType: 'cantilever',
    lightingMode: 'night-floodlight',
    fieldScale: 1,
    categories: { ...DEFAULT_CATEGORIES },
    sections: generateBowlSections('oval', 'football'),
    occupiedSeats: [],
    updatedAt: '2026-12-05T20:00:00Z',
  },
  {
    id: 'preset-apex-amphitheater',
    name: 'Apex Live Amphitheater',
    venueLocation: 'Austin · Waterfront Pavilion',
    eventTitle: 'Midnight Horizon World Tour',
    eventDate: 'Fri, Jan 15 · 21:00',
    currency: 'USD',
    shape: 'horseshoe',
    eventType: 'concert',
    roofType: 'partial',
    lightingMode: 'night-floodlight',
    fieldScale: 1,
    categories: {
      ...DEFAULT_CATEGORIES,
      vip: { label: 'Front Pit VIP', color: '#F59E0B', price: 340 },
      premium: { label: 'Lower Bowl', color: '#10B981', price: 185 },
      standard: { label: 'Mid Terrace', color: '#38BDF8', price: 110 },
      economy: { label: 'Upper Balcony', color: '#818CF8', price: 65 },
    },
    sections: generateBowlSections('horseshoe', 'concert'),
    occupiedSeats: [],
    updatedAt: '2026-12-05T20:00:00Z',
  },
  {
    id: 'preset-metro-court',
    name: 'Metro Court Dome',
    venueLocation: 'Chicago · West Loop',
    eventTitle: 'All-Star Conference Finals',
    eventDate: 'Sun, Jan 24 · 19:30',
    currency: 'USD',
    shape: 'rectangle',
    eventType: 'basketball',
    roofType: 'bowl-halo',
    lightingMode: 'night-floodlight',
    fieldScale: 1,
    categories: {
      ...DEFAULT_CATEGORIES,
      vip: { label: 'Courtside Club', color: '#F59E0B', price: 390 },
      premium: { label: 'Lower Sideline', color: '#10B981', price: 210 },
    },
    sections: generateBowlSections('rectangle', 'basketball'),
    occupiedSeats: [],
    updatedAt: '2026-12-05T20:00:00Z',
  },
  {
    id: 'preset-cricket-oval',
    name: 'Sovereign Cricket Ground',
    venueLocation: 'Melbourne · Yarra Park',
    eventTitle: 'Test Championship Day-Night Finale',
    eventDate: 'Sat, Feb 14 · 14:30',
    currency: 'USD',
    shape: 'oval',
    eventType: 'cricket',
    roofType: 'cantilever',
    lightingMode: 'daylight',
    fieldScale: 1,
    categories: {
      ...DEFAULT_CATEGORIES,
      vip: { label: 'Members Pavilion', color: '#F59E0B', price: 320 },
      premium: { label: 'Boundary Club', color: '#10B981', price: 175 },
    },
    sections: generateBowlSections('oval', 'cricket'),
    occupiedSeats: [],
    updatedAt: '2026-12-06T00:25:00Z',
  },
];

const STORAGE_KEY = 'stadiacraft_stadiums_v1';
const ACTIVE_ID_KEY = 'stadiacraft_active_id_v1';

export function loadSavedStadiums(): StadiumConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(STADIUM_PRESETS));
      return STADIUM_PRESETS.map((p) => structuredClone(p));
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to presets
  }
  return STADIUM_PRESETS.map((p) => structuredClone(p));
}

export function saveStadiumList(list: StadiumConfig[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota errors in restricted sandboxes
  }
}

export function getStoredActiveStadiumId(): string {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY) || STADIUM_PRESETS[0].id;
  } catch {
    return STADIUM_PRESETS[0].id;
  }
}

export function setStoredActiveStadiumId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_ID_KEY, id);
  } catch {
    // Ignore
  }
}

export function getSuggestedRoofForShape(shape: StadiumShape): RoofType {
  if (shape === 'amphitheater' || shape === 'horseshoe') return 'partial';
  if (shape === 'rectangle') return 'bowl-halo';
  return 'cantilever';
}
