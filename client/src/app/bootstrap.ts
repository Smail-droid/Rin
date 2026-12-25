import i18n from "i18next";
import Backend from "i18next-http-backend";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import { listenSystemMode } from "../utils/darkModeUtils";

let bootstrapped = false;
let bootstrapPromise: Promise<void> | null = null;

export function bootstrapApp(): Promise<void> {
  if (bootstrapped && bootstrapPromise) {
    return bootstrapPromise;
  }

  listenSystemMode();

  bootstrapped = true;
  bootstrapPromise = i18n
    .use(Backend)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      backend: {
        loadPath: "/locales/{{lng}}/{{ns}}.json",
      },
      fallbackLng: "en",
      interpolation: {
        escapeValue: false,
      },
    })
    .then(() => undefined)
    .catch(() => undefined);

  return bootstrapPromise;
}
