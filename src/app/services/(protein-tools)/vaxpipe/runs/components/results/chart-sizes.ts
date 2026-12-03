/**
 * The frequency chart's view box. Its own module, so the lazy wrapper's
 * skeleton can reserve exactly the box the chart draws (the svg is as tall as
 * its width times `height / width`) without importing the chart, and visx with
 * it.
 */
export const frequencyChartWidth = 640;
export const frequencyChartHeight = 270;
