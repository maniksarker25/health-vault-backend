/* System notification texts in English and Greek. */
export const LANGUAGES = ['en', 'el'] as const;
export type TLanguage = (typeof LANGUAGES)[number];

type P = Record<string, string | number | undefined>;
type Tpl = { title: (p: P) => string; message: (p: P) => string };

const STATUS: Record<TLanguage, Record<string, string>> = {
  en: { PENDING: 'pending', CONFIRMED: 'confirmed', COMPLETED: 'completed', CANCELLED: 'cancelled' },
  el: { PENDING: 'σε αναμονή', CONFIRMED: 'επιβεβαιώθηκε', COMPLETED: 'ολοκληρώθηκε', CANCELLED: 'ακυρώθηκε' },
};

export const TEMPLATES: Record<string, Record<TLanguage, Tpl>> = {
  APPOINTMENT_REQUESTED: {
    en: { title: () => 'New appointment request', message: (p) => `${p.patient} requested an appointment on ${p.date}.` },
    el: { title: () => 'Νέο αίτημα ραντεβού', message: (p) => `Ο/Η ${p.patient} ζήτησε ραντεβού στις ${p.date}.` },
  },
  APPOINTMENT_STATUS: {
    en: { title: () => 'Appointment update', message: (p) => `Your appointment on ${p.date} is ${STATUS.en[String(p.status)] ?? p.status}.` },
    el: { title: () => 'Ενημέρωση ραντεβού', message: (p) => `Το ραντεβού σας στις ${p.date}: ${STATUS.el[String(p.status)] ?? p.status}.` },
  },
  APPOINTMENT_CANCELLED_BY_PATIENT: {
    en: { title: () => 'Appointment cancelled', message: (p) => `${p.patient} cancelled the appointment on ${p.date}.` },
    el: { title: () => 'Ακύρωση ραντεβού', message: (p) => `Ο/Η ${p.patient} ακύρωσε το ραντεβού στις ${p.date}.` },
  },
  APPOINTMENT_UPCOMING: {
    en: { title: () => 'Upcoming appointment', message: (p) => `Reminder: you have an appointment with ${p.provider} on ${p.date}.` },
    el: { title: () => 'Επερχόμενο ραντεβού', message: (p) => `Υπενθύμιση: έχετε ραντεβού με ${p.provider} στις ${p.date}.` },
  },
  MEDICATION_REMINDER: {
    en: { title: () => 'Medicine reminder', message: (p) => `Time to take ${p.pill} (${p.dosage}). ${p.instructions ?? ''}`.trim() },
    el: { title: () => 'Υπενθύμιση φαρμάκου', message: (p) => `Ώρα να πάρετε ${p.pill} (${p.dosage}). ${p.instructions ?? ''}`.trim() },
  },
  INSURANCE_EXPIRING: {
    en: { title: () => 'Insurance expiring soon', message: (p) => `Your insurance "${p.name}" expires in ${p.days} day(s) (${p.date}).` },
    el: { title: () => 'Η ασφάλεια λήγει σύντομα', message: (p) => `Η ασφάλεια "${p.name}" λήγει σε ${p.days} ημέρα(ες) (${p.date}).` },
  },
  PROVIDER_REGISTERED: {
    en: { title: () => 'New provider waiting for approval', message: (p) => `${p.name} registered and needs review.` },
    el: { title: () => 'Νέος πάροχος προς έγκριση', message: (p) => `Ο/Η ${p.name} εγγράφηκε και χρειάζεται έλεγχο.` },
  },
  PROVIDER_APPROVED: {
    en: { title: () => 'Profile approved', message: () => 'Your provider profile was approved and is now visible to patients.' },
    el: { title: () => 'Το προφίλ εγκρίθηκε', message: () => 'Το προφίλ σας εγκρίθηκε και είναι πλέον ορατό στους ασθενείς.' },
  },
  PROVIDER_REJECTED: {
    en: { title: () => 'Profile not approved', message: (p) => `Your provider profile was not approved. ${p.reason ?? ''}`.trim() },
    el: { title: () => 'Το προφίλ δεν εγκρίθηκε', message: (p) => `Το προφίλ σας δεν εγκρίθηκε. ${p.reason ?? ''}`.trim() },
  },
  DOCUMENT_APPROVED: {
    en: { title: () => 'Document approved', message: (p) => `Your document "${p.title}" was approved.` },
    el: { title: () => 'Το έγγραφο εγκρίθηκε', message: (p) => `Το έγγραφό σας "${p.title}" εγκρίθηκε.` },
  },
  DOCUMENT_REJECTED: {
    en: { title: () => 'Document rejected', message: (p) => `Your document "${p.title}" was rejected. ${p.reason ?? ''}`.trim() },
    el: { title: () => 'Το έγγραφο απορρίφθηκε', message: (p) => `Το έγγραφό σας "${p.title}" απορρίφθηκε. ${p.reason ?? ''}`.trim() },
  },
  DOCUMENT_REMOVED: {
    en: { title: () => 'Document removed', message: (p) => `Your document "${p.title}" was removed by moderation.` },
    el: { title: () => 'Το έγγραφο αφαιρέθηκε', message: (p) => `Το έγγραφό σας "${p.title}" αφαιρέθηκε από τη διαχείριση.` },
  },
  SOS_ALERT: {
    en: { title: () => '🚨 SOS alert', message: (p) => `${p.name} triggered an SOS alert. ${p.location ?? ''}`.trim() },
    el: { title: () => '🚨 Ειδοποίηση SOS', message: (p) => `Ο/Η ${p.name} ενεργοποίησε SOS. ${p.location ?? ''}`.trim() },
  },
  SUPPORT_MESSAGE: {
    en: { title: () => 'New support message', message: (p) => String(p.text ?? '') },
    el: { title: () => 'Νέο μήνυμα υποστήριξης', message: (p) => String(p.text ?? '') },
  },
};

export type TTemplateKey = keyof typeof TEMPLATES;

export const normalizeLanguage = (lang?: string): TLanguage =>
  lang === 'el' ? 'el' : 'en';

export const render = (key: TTemplateKey, lang: TLanguage, params: P = {}) => {
  const tpl = TEMPLATES[key][lang] ?? TEMPLATES[key].en;
  return { title: tpl.title(params), message: tpl.message(params) };
};
