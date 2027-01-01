/**
 * Special rules for types of business that ordinance 2 (ArGV 2, as of 1 July 2023) exempts from parts
 * of the Labour Act. Each field stands for one article of its second section.
 */
export interface BusinessRules {
  /** The article that lists the special rules of this business. */
  article: string;
  /** Art. 4 par. 1: no permit needed for nights. */
  freeNights: boolean;
  /** Art. 4 par. 2: no permit needed for Sundays and holidays. */
  freeSundayWork: boolean;
  /** Art. 5: day and evening work may span 17 hours instead of 14. */
  longSpan: boolean;
  /** Art. 7 par. 2: seven days in a row if 83 free hours follow. */
  sevenDays: boolean;
  /** Art. 9: 9 hours of daily rest if the average over two weeks is 12. */
  shortRest: boolean;
  /** Art. 10 par. 2: night work within 12 hours if there is a place to lie down. */
  longNight: boolean;
  /** Art. 11: the Sunday may start up to three hours earlier or later than 23:00. */
  movableSunday: boolean;
  /** Art. 12: free Sundays per calendar year that replace "one in two weeks". */
  freeSundays?: number;
  /** Art. 12 par. 2: 36 hours of weekly rest after the daily rest, in the week of a worked Sunday or the next. */
  weeklyRest: boolean;
  /** Art. 13: replacement days for holidays may be given any time in the calendar year. */
  holidaysPerYear: boolean;
  /** Art. 14 par. 3: the free half-day may be 6 hours, until 12:00 or from 14:30. */
  shortHalfDay: boolean;
}

const none: BusinessRules = {
  article: '', freeNights: false, freeSundayWork: false, longSpan: false, sevenDays: false, shortRest: false, longNight: false, movableSunday: false, weeklyRest: false, holidaysPerYear: false, shortHalfDay: false,
};

export const businesses = {
  other: none,
  /** Hospitals and clinics. */
  hospital: { ...none, article: 'ArGV 2 Art. 15', freeNights: true, freeSundayWork: true, longSpan: true, sevenDays: true, shortRest: true, longNight: true, freeSundays: 12, weeklyRest: true },
  /** Homes for children, old people or people who need care. Only for staff who look after the residents. */
  home: { ...none, article: 'ArGV 2 Art. 16', freeNights: true, freeSundayWork: true, sevenDays: true, shortRest: true, longNight: true, freeSundays: 12, weeklyRest: true },
  /** Care at people's homes. */
  spitex: { ...none, article: 'ArGV 2 Art. 17', freeNights: true, freeSundayWork: true },
  /** Restaurants, hotels and kitchens that deliver meals. */
  hospitality: { ...none, article: 'ArGV 2 Art. 23', freeNights: true, freeSundayWork: true, sevenDays: true, movableSunday: true, freeSundays: 4, holidaysPerYear: true, shortHalfDay: true },
  /** Production in bakeries, pastry shops and confectioners. */
  bakery: { ...none, article: 'ArGV 2 Art. 27', freeNights: true, freeSundayWork: true, movableSunday: true, freeSundays: 12, weeklyRest: true, holidaysPerYear: true },
  /** Shops of a bakery that sell mostly their own products. */
  bakeryShop: { ...none, article: 'ArGV 2 Art. 27', freeSundayWork: true, freeSundays: 12, weeklyRest: true, holidaysPerYear: true },
  /** Kiosks on public streets and squares. */
  kiosk: { ...none, article: 'ArGV 2 Art. 26', freeSundayWork: true, freeSundays: 26 },
  /** Petrol station shops at motorway services and on main roads with heavy travel. */
  motorwayShop: { ...none, article: 'ArGV 2 Art. 26', freeNights: true, freeSundayWork: true, freeSundays: 12, weeklyRest: true },
  flowers: { ...none, article: 'ArGV 2 Art. 29', freeSundayWork: true },
} satisfies Record<string, BusinessRules>;
export type Business = keyof typeof businesses;
