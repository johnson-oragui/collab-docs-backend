import v8 from 'node:v8';

export function logMemory(label: string) {
  if (global.gc) global.gc();

  const { heapUsed, heapTotal, external, rss } = process.memoryUsage();

  console.log(`[MEMORY] ${label}`, {
    heapUsedMB: +(heapUsed / 1024 / 1024).toFixed(2),
    heapTotalMB: +(heapTotal / 1024 / 1024).toFixed(2),
    externalMB: +(external / 1024 / 1024).toFixed(2),
    rssMB: +(rss / 1024 / 1024).toFixed(2),
  });

  console.log('[MEMORY] HEAP STATISTICS', {
    heapSizeLimitMB: +(
      v8.getHeapStatistics().heap_size_limit /
      1024 /
      1024
    ).toFixed(2),
    numberOfNativeContexts: v8.getHeapStatistics().number_of_native_contexts,
    numberOfDetachedContexts:
      v8.getHeapStatistics().number_of_detached_contexts,
  });
}
