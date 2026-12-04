import i18n from '@/i18n/config';
import type { AppLocale } from '@/i18n/locales';

const NS = 'translation';

export async function ensureLocale(locale: AppLocale): Promise<boolean> {
  if (locale === 'fr' || i18n.hasResourceBundle(locale, NS)) return true;
  try {
    const mod =
      locale === 'en'
        ? await import('../locales/en.json', { with: { type: 'json' } })
        : await import('../locales/es.json', { with: { type: 'json' } });
    const messages = mod.default ?? mod;
    i18n.addResourceBundle(locale, NS, messages, true, true);
    return i18n.hasResourceBundle(locale, NS);
  } catch {
    return false;
  }
}
