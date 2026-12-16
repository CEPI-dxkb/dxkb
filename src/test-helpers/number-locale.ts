/**
 * For the rest of the calling test, a bare `Number#toLocaleString()` formats as `locale` does
 * ("de-DE" writes 10000 as "10.000"). jsdom's default is en-US, so a count that skips
 * `formatInteger` (`src/lib/number-format.ts`) still reads "10,000" without this stub; under it
 * only the shared formatter does.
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
