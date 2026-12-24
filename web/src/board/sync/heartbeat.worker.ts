/** Ticks every 10 s. Browsers slow the timers of a background tab, but not those of its workers. */
setInterval(() => postMessage(null), 10_000);

export {};
