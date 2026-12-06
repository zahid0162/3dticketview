import { SeatCoordinate, StadiumConfig, StadiumSection } from '../types/stadium';

export function makeSeatKey(sectionId: string, row: number, seatNumber: number): string {
  return `${sectionId}:${row}:${seatNumber}`;
}

export function rowNumberToLabel(row: number): string {
  // 1 -> A, 26 -> Z, 27 -> AA
  let n = row;
  let label = '';
  while (n > 0) {
    n -= 1;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label || 'A';
}

/** Deterministic pseudo-random hash in [0, 1) for demo seat occupancy */
function hashSeat(sectionId: string, row: number, seat: number): number {
  let h = 2166136261;
  const str = `${sectionId}:${row}:${seat}`;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Computes exact 3D world positions and orientations for every seat in a section.
 * Shared across 2D Blueprint preview, 3D InstancedMesh builder, and raycast sightlines.
 */
export function computeSectionSeats(
  section: StadiumSection,
  config: StadiumConfig,
  explicitOccupiedSet?: Set<string>
): SeatCoordinate[] {
  const seats: SeatCoordinate[] = [];
  const catMeta = config.categories[section.category] ?? config.categories.standard;
  const seatColor = section.color || catMeta.color;
  const price = section.price ?? catMeta.price;

  const slopeRad = (section.slopeAngle * Math.PI) / 180;
  const totalRise = Math.tan(slopeRad) * section.depth;
  const cosR = Math.cos(section.rotation);
  const sinR = Math.sin(section.rotation);

  const curveSagitta = section.curvature * Math.min(section.width * 0.2, 8.5);
  const rows = Math.max(1, Math.min(36, Math.round(section.rows)));

  for (let r = 0; r < rows; r++) {
    const rowNum = r + 1;
    const rowLabel = rowNumberToLabel(rowNum);
    const rowFrac = rows > 1 ? r / (rows - 1) : 0.5;
    const localZBase = -section.depth / 2 + rowFrac * section.depth + 0.45;
    const localY = section.baseElevation + rowFrac * totalRise + 0.36;

    // Fan-out taper widens upper rows slightly if configured
    const seatsInThisRow = Math.max(
      2,
      Math.min(60, Math.round(section.seatsPerRow + r * section.rowTaper))
    );

    const rowWidth =
      section.width * (1 + (rowFrac * section.rowTaper * 0.25) / Math.max(4, section.seatsPerRow));

    const aisleCount =
      section.aisleFrequency > 0
        ? Math.floor((seatsInThisRow - 1) / section.aisleFrequency)
        : 0;
    const aisleGap = 0.72;
    const usableWidth = Math.max(1.5, rowWidth - aisleCount * aisleGap - 0.6);
    const seatStep = seatsInThisRow > 1 ? usableWidth / (seatsInThisRow - 1) : 0;

    for (let s = 0; s < seatsInThisRow; s++) {
      const seatNum = s + 1;
      const aislesPassed =
        section.aisleFrequency > 0 ? Math.floor(s / section.aisleFrequency) : 0;

      const localX =
        seatsInThisRow > 1
          ? -usableWidth / 2 - (aisleCount * aisleGap) / 2 + s * seatStep + aislesPassed * aisleGap
          : 0;

      const normU = rowWidth > 0 ? (localX / (rowWidth / 2)) : 0;
      const clampedU = Math.max(-1.2, Math.min(1.2, normU));
      const curveOffsetZ = -curveSagitta * (clampedU * clampedU) + curveSagitta * 0.32;
      const localZ = localZBase + curveOffsetZ;

      // Tangent yaw adjustment so curved wing seats angle smoothly toward center
      const dZdu =
        rowWidth > 0
          ? (-2 * curveSagitta * clampedU) / (rowWidth / 2)
          : 0;
      const localCurveYaw = Math.atan(dZdu);

      // Rotate local (localX, localZ) by section.rotation around Y axis
      // In Three.js: x' = x*cos(r) + z*sin(r), z' = -x*sin(r) + z*cos(r)
      const worldX = section.x + localX * cosR + localZ * sinR;
      const worldZ = section.z - localX * sinR + localZ * cosR;
      const seatKey = makeSeatKey(section.id, rowNum, seatNum);

      const isExplicitOccupied = explicitOccupiedSet
        ? explicitOccupiedSet.has(seatKey)
        : false;
      const isSeedOccupied =
        section.demoOccupancy > 0 && hashSeat(section.id, rowNum, seatNum) < section.demoOccupancy;

      seats.push({
        seatKey,
        sectionId: section.id,
        sectionCode: section.code,
        sectionName: section.name,
        tier: section.tier,
        row: rowNum,
        rowLabel,
        seatNumber: seatNum,
        category: section.category,
        price,
        color: seatColor,
        worldX,
        worldY: localY,
        worldZ,
        yaw: section.rotation + localCurveYaw,
        occupied: isExplicitOccupied || isSeedOccupied,
      });
    }
  }

  return seats;
}

export function getSectionCapacity(section: StadiumSection): number {
  const rows = Math.max(1, Math.min(36, Math.round(section.rows)));
  let total = 0;
  for (let r = 0; r < rows; r++) {
    total += Math.max(2, Math.min(60, Math.round(section.seatsPerRow + r * section.rowTaper)));
  }
  return total;
}

export function getStadiumStats(config: StadiumConfig) {
  const occupiedSet = new Set(config.occupiedSeats || []);
  let totalCapacity = 0;
  let occupiedCount = 0;
  let minPrice = Infinity;
  let maxPrice = 0;

  for (const sec of config.sections) {
    const seats = computeSectionSeats(sec, config, occupiedSet);
    totalCapacity += seats.length;
    for (const s of seats) {
      if (s.occupied) occupiedCount++;
      if (s.price < minPrice) minPrice = s.price;
      if (s.price > maxPrice) maxPrice = s.price;
    }
  }

  if (minPrice === Infinity) minPrice = 0;

  return {
    totalSections: config.sections.length,
    totalCapacity,
    occupiedCount,
    availableCount: Math.max(0, totalCapacity - occupiedCount),
    minPrice,
    maxPrice,
  };
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `$${amount}`;
  }
}
