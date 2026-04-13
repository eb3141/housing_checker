import type { CostBreakdown, Listing, Parking, Reviews, Safety, Scores, Walkability } from '../types/listing';

export const SCORING_WEIGHTS = {
  commute_driving: 0.15,
  commute_transit: 0.1,
  cost: 0.2,
  safety: 0.15,
  reviews: 0.15,
  amenities: 0.1,
  parking: 0.05,
  walkability: 0.1,
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function inverseDurationScore(avgMinutes: number, halfLife = 25): number {
  if (!Number.isFinite(avgMinutes) || avgMinutes <= 0) return 100;
  return clamp(100 * (halfLife / (avgMinutes + halfLife)), 0, 100);
}

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function scoreCommuteDriving(listing: Listing): number {
  const { toWork, fromWork } = listing.commute.driving;
  const durations = [...toWork, ...fromWork]
    .map((l) => l.durationMin)
    .filter((m) => Number.isFinite(m) && m > 0);
  const avg = average(durations);
  if (avg === null) return 32;
  return inverseDurationScore(avg, 28);
}

const TRANSIT_NO_ROUTE_SCORE = 4;
const TRANSIT_VIABLE_MAX_MIN = 95;

export function scoreCommuteTransit(listing: Listing): number {
  const { fortMeade, washingtonMallDC, baltimoreMD } = listing.commute.transit;
  const all = [...fortMeade, ...washingtonMallDC, ...baltimoreMD];
  const routes = all.filter((r) => r.totalMin > 0);
  if (routes.length === 0) return TRANSIT_NO_ROUTE_SCORE;

  const avg = average(routes.map((r) => r.totalMin)) ?? 0;
  let base = inverseDurationScore(avg, 35);
  const viable = routes.some((r) => r.totalMin > 0 && r.totalMin <= TRANSIT_VIABLE_MAX_MIN);
  if (viable) base = clamp(base * 1.14, 0, 100);
  return base;
}

export function monthlyRecurringCost(cost: CostBreakdown): number {
  return cost.rent + cost.utilities + cost.parking + cost.petRent;
}

export function scoreCost(listing: Listing): number {
  const monthly = monthlyRecurringCost(listing.costBreakdown);
  if (!Number.isFinite(monthly) || monthly <= 0) return 40;
  return clamp(100 * (2400 / (monthly + 2400)), 0, 100);
}

const GRADE_ORDER = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];

export function crimeGradeToScore(grade: string): number {
  const g = grade.trim().toUpperCase();
  const idx = GRADE_ORDER.findIndex((x) => x.toUpperCase() === g);
  if (idx >= 0) return clamp(100 - idx * 7, 15, 100);
  const match = g.match(/^([A-F])[+-]?$/i);
  if (match) {
    const base = { A: 95, B: 78, C: 62, D: 45, F: 25 }[match[1].toUpperCase() as 'A' | 'B' | 'C' | 'D' | 'F'];
    return base ?? 55;
  }
  return 55;
}

export function crimeTrendScore(trend: Safety['crimeTrend']): number {
  const p = Math.min(40, Math.abs(trend.percentChange));
  if (trend.direction === 'stable') return 72;
  if (trend.direction === 'down') return clamp(72 + p * 0.7, 0, 100);
  return clamp(72 - p * 0.9, 0, 100);
}

export function sexOffenderProximityScore(count: number): number {
  if (!Number.isFinite(count) || count <= 0) return 100;
  return clamp(100 - count * 18, 0, 100);
}

export function scoreSafety(listing: Listing): number {
  const s = listing.safety;
  const grade = crimeGradeToScore(s.crimeGrade);
  const livability = clamp(s.areaVibesLivability, 0, 100);
  const trend = crimeTrendScore(s.crimeTrend);
  const offenders = sexOffenderProximityScore(s.sexOffendersWithin1mi);
  const composite = 0.4 * grade + 0.3 * livability + 0.2 * trend + 0.1 * offenders;
  return clamp(composite, 0, 100);
}

export function reviewCountScore(totalReviews: number): number {
  const t = Math.max(0, totalReviews);
  return clamp((Math.log10(t + 1) / Math.log10(120)) * 100, 0, 100);
}

export function sentimentScore(sentiment: Reviews['sentiment']): number {
  const { positive, neutral, negative } = sentiment;
  const sum = positive + neutral + negative;
  if (sum <= 0) return 55;
  return clamp((positive * 100 + neutral * 58 + negative * 18) / sum, 0, 100);
}

const USE_CAUTION_REVIEW_PENALTY = 30;

export function scoreReviews(listing: Listing): number {
  const r = listing.reviews;
  const rating = clamp((r.overallRating / 5) * 100, 0, 100);
  const count = reviewCountScore(r.totalReviews);
  const sentiment = sentimentScore(r.sentiment);
  let composite = 0.5 * rating + 0.25 * count + 0.25 * sentiment;
  if (listing.hostTrust?.trustLevel === 'use_caution') composite -= USE_CAUTION_REVIEW_PENALTY;
  return clamp(composite, 0, 100);
}

export function amenitiesCount(listing: Listing): number {
  const n = listing.nearbyAmenities;
  return (
    n.grocery.length +
    n.bars.length +
    n.museums.length +
    n.parks.length +
    n.gyms.length +
    listing.propertyAmenities.length
  );
}

export function scoreAmenities(listing: Listing): number {
  const count = amenitiesCount(listing);
  return clamp((count / 45) * 100, 0, 100);
}

export function scoreParkingFromParking(parking: Parking): number {
  if (!parking.available || parking.type === 'none') return 18;
  if (parking.included) return clamp(78 + Math.min(parking.spaces, 3) * 7, 0, 100);
  const costPenalty = clamp(parking.cost / 8, 0, 24);
  return clamp(48 + Math.min(parking.spaces, 2) * 6 - costPenalty, 0, 100);
}

export function scoreParking(listing: Listing): number {
  return scoreParkingFromParking(listing.parking);
}

export function scoreWalkabilityFromScores(w: Walkability): number {
  const parts = [w.walkScore, w.transitScore, w.bikeScore].filter((x) => Number.isFinite(x));
  if (parts.length === 0) return 50;
  return clamp(parts.reduce((a, b) => a + b, 0) / parts.length, 0, 100);
}

export function scoreWalkability(listing: Listing): number {
  return scoreWalkabilityFromScores(listing.walkability);
}

export function calculateScores(listing: Listing): Scores {
  const drive = scoreCommuteDriving(listing);
  const transit = scoreCommuteTransit(listing);
  const cost = scoreCost(listing);
  const safety = scoreSafety(listing);
  const reviews = scoreReviews(listing);
  const amenities = scoreAmenities(listing);
  const parking = scoreParking(listing);
  const walk = scoreWalkability(listing);

  const overall =
    SCORING_WEIGHTS.commute_driving * drive +
    SCORING_WEIGHTS.commute_transit * transit +
    SCORING_WEIGHTS.cost * cost +
    SCORING_WEIGHTS.safety * safety +
    SCORING_WEIGHTS.reviews * reviews +
    SCORING_WEIGHTS.amenities * amenities +
    SCORING_WEIGHTS.parking * parking +
    SCORING_WEIGHTS.walkability * walk;

  return {
    overall: clamp(overall, 0, 100),
    commute: drive,
    cost,
    amenities,
    safety,
    reviews,
    transit,
  };
}
