// The game helper's model runs here, off the main thread, so games stay smooth while it
// writes an answer. Started by helper.js; WebLLM is in kit/vendor/web-llm/ (Apache-2.0).
import { WebWorkerMLCEngineHandler } from './vendor/web-llm/index.js';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
