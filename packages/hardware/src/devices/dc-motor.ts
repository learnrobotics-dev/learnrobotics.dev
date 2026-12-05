import type { DeviceConfiguration } from "../types.js";

export const dcMotor: DeviceConfiguration = {
  kind: "dc-motor",
  displayName: "DC Motor",
  description:
    "Brushed DC motor. Spins when the connected motor controller applies voltage; reverses when polarity flips.",
  size: { width: 100, height: 100 },
  pins: [
    {
      id: "m+",
      label: "+",
      position: { x: -50, y: -20 },
      side: "left",
      kind: "motor",
    },
    {
      id: "m-",
      label: "-",
      position: { x: -50, y: 20 },
      side: "left",
      kind: "motor",
    },
  ],
};
