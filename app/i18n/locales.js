// ../pub-game-store/native/i18n/locales.js
// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: English and Simplified Chinese only; every other locale was removed.

  var SOURCE_LOCALE = "en";
  var LOCALES = [
    {
      code: "en",
      name: "English",
      group: ",",
      decimal: ".",
      percent: "{n}%",
      date: "{MMM} {d}, {y}",
      months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      list: [", ", ", and ", " and "]
    },
    {
      code: "zh-Hans",
      name: "\u7B80\u4F53\u4E2D\u6587",
      group: ",",
      decimal: ".",
      percent: "{n}%",
      date: "{y}\u5E74{M}\u6708{d}\u65E5",
      list: ["\u3001", "\u548C", "\u548C"]
    },
  ];
  var byCode = new Map(LOCALES.map((locale2) => [locale2.code, locale2]));
  var localeData = (code) => byCode.get(code) ?? byCode.get(SOURCE_LOCALE);
  var isRTL = (code) => Boolean(byCode.get(code)?.rtl);
  function matchLocale(tag) {
    if (!tag) return null;
    const [language, ...rest2] = tag.replace(/_/g, "-").split("-");
    const exact = LOCALES.find((locale2) => locale2.code.toLowerCase() === tag.toLowerCase().replace(/_/g, "-"));
    if (exact) return exact.code;
    if (language.toLowerCase() === "zh") return rest2.some((part) => /^(hant|tw|hk|mo)$/i.test(part)) ? null : "zh-Hans";
    return LOCALES.find((locale2) => locale2.code.split("-")[0] === language.toLowerCase())?.code ?? null;
  }

export { LOCALES, SOURCE_LOCALE, isRTL, localeData, matchLocale };
