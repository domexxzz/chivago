import type { StaySection } from '../../api/stay.ts';

/*
  FIVE DESTINATIONS, NOT TEN.

  The desk grew one section per job it learned to do, and ended at ten: a menu
  longer than the thing it was a menu for. Ten is not how an owner thinks about
  their own hotel. They think about today, the bookings, the rooms, the prices,
  and the people arriving - five, and the operator console's own design says
  the same five.

  EACH DESTINATION IS ONE SECTION, NOT A STACK OF THEM.

  The first attempt stacked every related section on one page - arrivals, the
  register and housekeeping all under "ผู้เข้าพัก". Two things were wrong with
  that. It fires three requests to draw one page, each with its own spinner
  and its own way to fail, so a page could be half-loaded and half-broken at
  once. And it is not what the design asks for: its guest page is a single
  view with its own tabs across the top, not three panels in a column.

  So a destination names the ONE section that answers it, and the rest keep
  their screens and are opened from the overview. Nothing is deleted and no
  section is rewritten. Folding the register and housekeeping INTO the guest
  page, as tabs, is the next piece of work and does not change this map - it
  changes what `frontdesk` draws.

  Reports and settings are in that aside for a different reason: they are not
  daily. A report is read at the end of a month and settings are touched when
  something changes, so neither should hold one of the five places a thumb
  can reach.
*/
export type StayPage = 'overview' | 'bookings' | 'rooms' | 'calendar' | 'guests';

export const PAGES: Record<StayPage, StaySection> = {
  /* The dashboard is drawn by the screen itself, since it needs the desk's own data. */
  overview: 'desk',
  bookings: 'bookings',
  rooms: 'rooms',
  calendar: 'rates',
  /* Today's arrivals and departures: who is actually at the door. */
  guests: 'frontdesk',
};

/** Reachable from the overview, but not from the bar. See the comment above. */
export const ASIDE: StaySection[] = ['editor', 'guests', 'board', 'messages', 'reports', 'settings'];

/** The page a section belongs to, so a link to a section still picks the right tab. */
export const PAGE_OF: Record<StaySection, StayPage | null> = {
  desk: 'overview',
  bookings: 'bookings',
  rooms: 'rooms',
  rates: 'calendar',
  frontdesk: 'guests',
  /* Null means "has a screen, has no tab": the screen opens it over the page. */
  guests: null,
  editor: null,
  board: null,
  messages: null,
  reports: null,
  settings: null,
};
