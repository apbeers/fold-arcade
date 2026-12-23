// Ask's model runs here, off the page's thread. Started by ask-model.js; WebLLM is in vendor/web-llm/ (Apache-2.0).
import { WebWorkerMLCEngineHandler } from './vendor/web-llm/index.js';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
