import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import { resources } from './resources';
import { waitlistTranslations } from './waitlist';
import { adminTranslations } from '../admin/translations';

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: {
          ...resources.en.translation,
          admin: adminTranslations.en,
          waitlist: waitlistTranslations.en,
        },
      },
      zh: {
        translation: {
          ...resources.zh.translation,
          admin: adminTranslations.zh,
          waitlist: waitlistTranslations.zh,
        },
      },
    },
    fallbackLng: 'zh',
    supportedLngs: ['zh', 'en'],
    nonExplicitSupportedLngs: true,
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'ttown:language:v2',
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
