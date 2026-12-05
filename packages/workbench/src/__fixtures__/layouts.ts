import { split, stack } from "../tree";

export function singleStack() {
  return stack(["alpha", "beta", "gamma"], "alpha", "root");
}

export function twoColumn() {
  return split(
    "horizontal",
    [
      stack(["alpha"], "alpha", "left"),
      stack(["beta", "gamma"], "beta", "right"),
    ],
    [60, 40],
    "root",
  );
}

export function threeTabIde() {
  return split(
    "horizontal",
    [
      stack(["files"], "files", "files"),
      split(
        "vertical",
        [
          stack(["editor"], "editor", "editor"),
          stack(["console"], "console", "console"),
        ],
        [70, 30],
        "middle",
      ),
      stack(["inspector"], "inspector", "inspector"),
    ],
    [20, 55, 25],
    "root",
  );
}
