/**
 * Expo native modules, which do not exist outside a device build.
 *
 * Enumerated rather than answered by a catch-all Proxy: an ES module namespace
 * is built by static analysis, so a Proxy is invisible to `import * as X`, and
 * a stub that silently answers undefined to an unexpected name moves the
 * failure somewhere far less obvious than a missing export.
 */
const noop = () => Promise.resolve(undefined);
export default noop;

/**
 * The few native answers a screen actually branches on.
 *
 * Shared object, mutated by a test and read at call time, because ES module
 * exports cannot be reassigned from outside. Defaults are the happy path -
 * permission granted, standing on Chaweng Beach - so a test only says
 * something when it wants the unhappy one.
 */
export const control = {
  permission: { granted: true, status: 'granted' },
  position: { coords: { latitude: 9.5357, longitude: 100.0617, accuracy: 12 } },
  /** What the camera hands back. Cancelled by default: a test that wants a file says so. */
  camera: { canceled: true, assets: [] },
  /** How many position watchers are open. A test asserts it returns to zero. */
  watching: 0,
  /**
   * Pushes another fix through the open watcher, or null when none is open.
   *
   * Set by `watchPositionAsync` and cleared by its `remove`, so a test that
   * calls it after the screen has gone is told so rather than quietly
   * feeding a dead callback.
   */
  emit: null,
  /** Push as the OS sees it. `asked` counts permission prompts, which a login must never raise. */
  push: { granted: false, token: 'ExponentPushToken[test-phone]', asked: 0, badge: null },
  /** Background location tasks the OS is running, by name. */
  tasks: new Set(),
  /** Local notifications waiting, by identifier. */
  scheduled: new Map(),
};

/** Put the defaults back. Call it in a finally, like restoring fetch. */
export const resetControl = () => {
  control.permission = { granted: true, status: 'granted' };
  control.position = { coords: { latitude: 9.5357, longitude: 100.0617, accuracy: 12 } };
  control.camera = { canceled: true, assets: [] };
  control.watching = 0;
  control.emit = null;
  control.push = { granted: false, token: 'ExponentPushToken[test-phone]', asked: 0, badge: null };
  control.tasks = new Set();
  control.scheduled = new Map();
};
/** expo-device: the harness stands in for a phone, not a simulator. */
export const isDevice = true;
export const setNotificationHandler = noop;
export const setNotificationChannelAsync = noop;
export const AndroidImportance = noop;
export const getPermissionsAsync = async () => ({ status: control.push.granted ? 'granted' : 'undetermined' });
export const requestPermissionsAsync = async () => { control.push.asked += 1; return control.permission; };
export const getExpoPushTokenAsync = async () => ({ data: control.push.token });
export const addNotificationResponseReceivedListener = () => ({ remove: () => {} });
export const getLastNotificationResponseAsync = noop;
/** Local reminders, held so a test can read what a screen asked the phone to do. */
export const SchedulableTriggerInputTypes = { DATE: 'date' };
export const scheduleNotificationAsync = async (n) => { control.scheduled.set(n.identifier, n); return n.identifier; };
export const cancelScheduledNotificationAsync = async (id) => { control.scheduled.delete(id); };
export const getAllScheduledNotificationsAsync = async () => [...control.scheduled.values()];
export const setBadgeCountAsync = async (n) => { control.push.badge = n; };
export const requestForegroundPermissionsAsync = async () => control.permission;
/**
 * Checking permission WITHOUT prompting for it.
 *
 * The SOS asks this one, not the request- variant, because an emergency is
 * the worst moment to raise a system dialog. It was missing here, so every
 * call threw a TypeError into the screen's own catch and the alert quietly
 * fired with no position - exactly the silent failure this file warns about.
 */
export const getForegroundPermissionsAsync = async () => control.permission;
export const getBackgroundPermissionsAsync = async () => control.permission;
export const requestBackgroundPermissionsAsync = async () => control.permission;
export const getCurrentPositionAsync = async () => control.position;
/**
 * Watching, for the one screen that draws the traveller.
 *
 * Delivers the current fix once and hands back a subscription whose
 * `remove` is recorded, so a test can hold the screen to cleaning up after
 * itself: a watcher left running is the kind of leak nothing else notices.
 */
export const watchPositionAsync = async (_opts, cb) => {
  control.watching += 1;
  // Held so a test can push a second, third and fourth fix through the same
  // watcher - which is the only way to exercise anything that debounces, and
  // everything a navigator concludes is debounced.
  control.emit = (position) => cb(position ?? control.position);
  cb(control.position);
  return { remove: () => { control.watching -= 1; control.emit = null; } };
};
// `BestForNavigation` is what expo-location calls its tightest setting, and
// it is the one the navigator asks for; a stub without it would make the
// request read `undefined` and pass anyway.
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const hasStartedLocationUpdatesAsync = async (name) => control.tasks.has(name);
export const startLocationUpdatesAsync = async (name) => { control.tasks.add(name); };
export const stopLocationUpdatesAsync = async (name) => { control.tasks.delete(name); };
export const launchCameraAsync = async () => control.camera;
export const launchImageLibraryAsync = async () => control.camera;
export const requestCameraPermissionsAsync = async () => control.permission;
export const requestMediaLibraryPermissionsAsync = async () => control.permission;
export const MediaTypeOptions = noop;
export const impactAsync = noop;
export const ImpactFeedbackStyle = noop;
export const notificationAsync = noop;
export const NotificationFeedbackType = noop;
export const getItemAsync = noop;
export const setItemAsync = noop;
export const deleteItemAsync = noop;
export const defineTask = noop;
export const isTaskRegisteredAsync = noop;
export const unregisterTaskAsync = noop;
export const useFonts = noop;
export const EventEmitter = {
  addListener: () => ({ remove: noop }),
  removeSubscription: noop,
};
