import type { DeviceRegistry } from "./types.js";
import { battery } from "./devices/battery.js";
import { pdh } from "./devices/pdh.js";
import { systemcoreSimple } from "./devices/systemcore-simple.js";
import { pwmMotorController } from "./devices/pwm-motor-controller.js";
import { dcMotor } from "./devices/dc-motor.js";

export const DEVICES: DeviceRegistry = {
  battery,
  pdh,
  "systemcore-simple": systemcoreSimple,
  "pwm-motor-controller": pwmMotorController,
  "dc-motor": dcMotor,
};
