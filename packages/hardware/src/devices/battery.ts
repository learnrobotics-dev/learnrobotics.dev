import type { DeviceConfiguration } from "../types.js";

export const battery: DeviceConfiguration = {
  kind: "battery",
  displayName: "Battery",
  size: { width: 120, height: 80 },
  pins: [
    {
      id: "pos",
      label: "+",
      position: { x: -30, y: -40 },
      side: "top",
      kind: "power",
    },
    {
      id: "neg",
      label: "-",
      position: { x: 30, y: -40 },
      side: "top",
      kind: "ground",
    },
  ],
};
