// The map's helper, running in the background.
import { createHelper } from './map-helper.js';
onmessage = ((hear) => ({ data }) => hear(data))(createHelper((message, handOver) => postMessage(message, handOver)));
