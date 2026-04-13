export interface Address {
  street: string;
  city: string;
  state: string;
  zip: string;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Price {
  amount: number;
  period: 'month' | 'night' | 'week';
}

export interface Parking {
  available: boolean;
  type: 'garage' | 'surface' | 'street' | 'none' | 'unknown';
  included: boolean;
  spaces: number;
  cost: number;
}

export interface Pets {
  mentioned: boolean;
  allowed: boolean | null;
  restrictions: string;
  deposit: number;
  monthlyRent: number;
}

export interface Lease {
  minMonths: number | null;
  availableDate: string | null;
}

export interface CostBreakdown {
  rent: number;
  utilities: number;
  parking: number;
  petRent: number;
  securityDeposit: number;
  applicationFee: number;
}

export interface DrivingCommute {
  departAt: string;
  durationMin: number;
  distanceMi: number;
  route: string;
}

export interface TransitStep {
  mode: 'walk' | 'bus' | 'train' | 'subway' | 'tram' | 'ferry';
  instruction: string;
  durationMin: number;
  distanceMi?: number;
  stops?: number;
}

export interface TransitRoute {
  departAt: string;
  totalMin: number;
  transfers: number;
  walkMin: number;
  steps: TransitStep[];
}

export interface Commute {
  driving: {
    toWork: DrivingCommute[];
    fromWork: DrivingCommute[];
  };
  transit: {
    fortMeade: TransitRoute[];
    washingtonMallDC: TransitRoute[];
    baltimoreMD: TransitRoute[];
  };
}

export interface NearbyPlace {
  name: string;
  distanceMi: number;
  driveMin: number;
  rating: number;
}

export interface NearbyAmenities {
  grocery: NearbyPlace[];
  bars: NearbyPlace[];
  museums: NearbyPlace[];
  parks: NearbyPlace[];
  gyms: NearbyPlace[];
}

export interface CrimeIncident {
  type: string;
  date: string;
  distance_mi: number;
  lat: number;
  lng: number;
  description: string;
}

export interface CrimeCounts {
  theft: number;
  burglary: number;
  assault: number;
  vehicleCrime: number;
  vandalism: number;
}

export interface CrimeTrend {
  direction: 'up' | 'down' | 'stable';
  percentChange: number;
}

export interface Safety {
  crimeGrade: string;
  crimeGradeSource: string;
  areaVibesLivability: number;
  recentCrimes: CrimeIncident[];
  crimeCounts90d: CrimeCounts;
  crimeTrend: CrimeTrend;
  sexOffendersWithin1mi: number;
  overallRisk: 'low' | 'moderate' | 'high';
}

export interface Walkability {
  walkScore: number;
  transitScore: number;
  bikeScore: number;
}

export interface ReviewExcerpt {
  author: string;
  date: string;
  rating: number;
  text: string;
}

export interface ReviewSentiment {
  positive: number;
  neutral: number;
  negative: number;
}

export interface Reviews {
  overallRating: number;
  totalReviews: number;
  breakdown: {
    cleanliness: number;
    accuracy: number;
    communication: number;
    location: number;
    value: number;
  } | null;
  recentExcerpts: ReviewExcerpt[];
  sentiment: ReviewSentiment;
  googleMapsRating: number | null;
  googleMapsReviewCount: number;
}

export type TrustLevel = 'established' | 'new_verified' | 'use_caution';

export interface HostTrust {
  platform: 'airbnb' | 'zillow' | 'other';
  hostName: string;
  memberSince: string;
  isSuperhost: boolean;
  identityVerified: boolean;
  totalHostReviews: number;
  responseRate: number;
  responseTime: string;
  fraudFlags: string[];
  trustLevel: TrustLevel;
}

export interface Scores {
  overall: number;
  commute: number;
  cost: number;
  amenities: number;
  safety: number;
  reviews: number;
  transit: number;
}

export type ListingSource = 'airbnb' | 'zillow' | 'other';

export interface Listing {
  id: string;
  source: ListingSource;
  url: string;
  scrapedAt: string;
  address: Address;
  coordinates: Coordinates;
  price: Price;
  beds: number;
  baths: number;
  sqft: number | null;
  images: string[];
  description: string;
  parking: Parking;
  pets: Pets;
  propertyAmenities: string[];
  lease: Lease;
  costBreakdown: CostBreakdown;
  commute: Commute;
  nearbyAmenities: NearbyAmenities;
  safety: Safety;
  walkability: Walkability;
  reviews: Reviews;
  hostTrust: HostTrust | null;
  score: Scores;
}
