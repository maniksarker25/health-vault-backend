import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import config from '../config';

dayjs.extend(utc);
dayjs.extend(timezone);

/** current time in the application timezone (Europe/Athens by default) */
export const nowTz = () => dayjs().tz(config.timezone);

/** parse a date in the application timezone */
export const tz = (date?: string | number | Date) =>
  dayjs(date).tz(config.timezone);

export { dayjs };

/** "YYYY-MM-DD" of a date in the app timezone */
export const tzDateString = (date: Date | string | number = new Date()) => tz(date).format('YYYY-MM-DD');

/** normalizes any date to the calendar date (UTC midnight) it represents in the app timezone */
export const toDateOnly = (date: Date | string | number) => new Date(tzDateString(date));

/** Date for "HH:mm" on a given "YYYY-MM-DD" in the app timezone */
export const atTime = (day: string, hhmm: string) => dayjs.tz(`${day} ${hhmm}`, config.timezone).toDate();
