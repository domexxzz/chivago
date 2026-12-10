/** A campus issue reported by a person and followed through to an outcome. */
export const CAMPUS_CARE_CATEGORIES = ['facility', 'cleanliness', 'accessibility', 'it', 'other'] as const;
export type CampusCareCategory = typeof CAMPUS_CARE_CATEGORIES[number];

export const CAMPUS_CARE_STATUSES = ['open', 'assigned', 'closed', 'dismissed'] as const;
export type CampusCareStatus = typeof CAMPUS_CARE_STATUSES[number];

export type CampusCareAction = 'submitted' | 'assigned' | 'started' | 'closed' | 'dismissed';

export interface CampusCareEvent {
  at: string;
  action: CampusCareAction;
  actor: string;
  note: string;
}

export interface CampusCareCase {
  id: string;
  number: string;
  area: 'rmutt';
  category: CampusCareCategory;
  title: string;
  description: string;
  location: string;
  status: CampusCareStatus;
  assignee: string | null;
  /** Pilot service target. Null means the category has no receiving SLA yet. */
  targetAt: string | null;
  /** Authenticated URL for the single optional evidence photo. */
  photoUrl: string | null;
  submittedAt: string;
  updatedAt: string;
  events: CampusCareEvent[];
}

/** Pilot targets only; the university must approve these before production. */
export const CAMPUS_CARE_PILOT_TARGET_HOURS: Record<CampusCareCategory, number | null> = {
  facility: 24,
  cleanliness: 4,
  accessibility: 24,
  it: 8,
  other: null,
};

export const CAMPUS_CARE_LIMITS = {
  title: 100,
  description: 1_500,
  location: 160,
  note: 500,
  assignee: 100,
  perDay: 10,
} as const;
