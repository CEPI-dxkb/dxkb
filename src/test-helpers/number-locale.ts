/**
 * For the rest of the calling test, a `Number#toLocaleString()` given no locale formats as
 * `locale` does ("de-DE" writes 10000 as "10.000"), as in a browser set to that language. jsdom's
 * default locale is en-US, so a count written with a bare `toLocaleString()` rather than
 * `formatInteger` (`src/lib/number-format.ts`) reads "10,000" in a test either way; under this
 * stub only the shared formatter still does.
 */
export function stubNumberLocale(locale: string) {
  const spy = vi
    .spyOn(Number.prototype, "toLocaleString")
    .mockImplementation(function (
      this: number,
      locales?: Intl.LocalesArgument,
      options?: Intl.NumberFormatOptions,
    ) {
      // What `toLocaleString` itself returns for these arguments, with `locale` as the default.
      return new Intl.NumberFormat(locales ?? locale, options).format(this);
    });
  onTestFinished(() => {
    spy.mockRestore();
  });
}
