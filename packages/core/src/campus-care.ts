/** A campus issue reported by a person and followed through to an outcome. */
export const CAMPUS_CARE_CATEGORIES = ['facility', 'cleanliness', 'accessibility', 'it', 'other'] as const;
export type CampusCareCategory = typeof CAMPUS_CARE_CATEGORIES[number];

export const CAMPUS_CARE_STATUSES = ['open', 'assigned', 'closed', 'dismissed'] as const;
export type CampusCareStatus = typeof CAMPUS_CARE_STATUSES[number];

export type CampusCareAction = 'submitted' | 'assigned' | 'closed' | 'dismissed';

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
  submittedAt: string;
  updatedAt: string;
  events: CampusCareEvent[];
}

export const CAMPUS_CARE_LIMITS = {
  title: 100,
  description: 1_500,
  location: 160,
  note: 500,
  assignee: 100,
  perDay: 10,
} as const;
