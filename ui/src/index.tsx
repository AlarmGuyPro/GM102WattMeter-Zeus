// SPDX-License-Identifier: GPL-2.0-or-later
// Zeus loads this module and calls the default export with the public plugin
// API. The panel id must match ui.panels[].id in plugin.json.
import { createClient, type ZeusPluginApi } from "./api";
import { MeterPanel } from "./MeterPanel";

export default function register(api: ZeusPluginApi) {
  const client = createClient(api);
  api.registerPanel({ id: "gm102-meter", component: () => <MeterPanel client={client} /> });
}
