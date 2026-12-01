// The ONLY place where pages get data from (ADR-04).
// Pages call e.g.  api.getLocations()  and do not care if the data is fake or real.
import { USE_MOCK, SHOW_DEMO_HINTS } from './config.js';
import * as mockApi from './mock/mock-api.js';
import * as realApi from './real-api.js';

export const api = USE_MOCK ? mockApi : realApi;
export const isMock = USE_MOCK;
export const showDemoHints = SHOW_DEMO_HINTS;
export { ApiError } from './errors.js';
