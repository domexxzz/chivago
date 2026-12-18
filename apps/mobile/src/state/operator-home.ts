import type { OperatorBusinessType } from '../api/client.ts';
import type { ScreenKey } from './store.tsx';

/**
 * Where an operator lands after signing up or signing in.
 *
 * WHY THIS IS NOT JUST `'shopManage'`. Every operator used to be sent to the
 * shop profile form, whatever they had registered as. For a café or a boat
 * that is right: a shop profile is a name, a category, a map pin and opening
 * hours. For a hotel it is close to useless - it has nothing to say about room
 * types, rates, tonight's arrivals or why the rooms are not selling - and it
 * is the form behind the map-pin error a hotel owner would hit three times
 * before giving up.
 *
 * A place to stay therefore gets the stay desk instead.
 *
 * THE UNKNOWN CASE MATTERS. `businessType` is null for operators who
 * registered before the app asked, and for anyone whose business name the
 * guesser could not read (see register/business-type.ts, which returns null
 * rather than guessing 'other'). Those people go to the shop desk, which is
 * where they have always gone and where their data already is. Sending a
 * restaurant to a hotel dashboard because we were unsure would be a worse
 * error than the one this fixes.
 */
export function operatorHome(businessType: OperatorBusinessType | null | undefined): ScreenKey {
  return businessType === 'accommodation' ? 'stayDesk' : 'shopManage';
}
