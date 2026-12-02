/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-explicit-any */
import axios from 'axios';
import config from '../config';

const CHUNK = 2000; // OneSignal limit for include_subscription_ids / player ids

/**
 * Sends one push message to many devices. Never throws (push is best-effort).
 * `lang` decides which language key is filled; OneSignal requires `en`.
 */
export const sendPush = async (
  playerIds: string[],
  title: string,
  message: string,
  data: Record<string, any> = {},
  lang: 'en' | 'el' = 'en',
) => {
  const ids = Array.from(new Set(playerIds.filter(Boolean)));
  if (!ids.length) return;
  if (!config.onesignal.appId || !config.onesignal.apiKey) {
    if (!config.isProduction) console.warn('[push] OneSignal not configured, skipped');
    return;
  }
  const headings: Record<string, string> = { en: title };
  const contents: Record<string, string> = { en: message };
  if (lang !== 'en') {
    headings[lang] = title;
    contents[lang] = message;
  }
  for (let i = 0; i < ids.length; i += CHUNK) {
    try {
      await axios.post(
        'https://onesignal.com/api/v1/notifications',
        {
          app_id: config.onesignal.appId,
          include_player_ids: ids.slice(i, i + CHUNK),
          headings,
          contents,
          data,
        },
        {
          headers: { Authorization: `Basic ${config.onesignal.apiKey}`, 'Content-Type': 'application/json' },
          timeout: 15000,
        },
      );
    } catch (error: any) {
      console.error('[push] OneSignal error:', error?.response?.data || error.message);
    }
  }
};
