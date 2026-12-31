// The map's helper, running in the background.
import { createHelper } from './map-helper.js?v=1879badc';
onmessage = ((hear) => ({ data }) => hear(data))(createHelper((message, handOver) => postMessage(message, handOver)));
