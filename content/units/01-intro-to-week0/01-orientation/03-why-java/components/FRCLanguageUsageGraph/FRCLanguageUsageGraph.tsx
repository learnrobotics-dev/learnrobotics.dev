import {
  type Accessor,
  createEffect,
  createSignal,
  JSX,
  onCleanup,
  onMount,
} from "solid-js";
import {
  ArcElement,
  Chart,
  DoughnutController,
  Tooltip,
  type ChartConfiguration,
} from "chart.js";
import frcData from "./frc-data.json";

Chart.register(ArcElement, DoughnutController, Tooltip);

const HIGHLIGHT = "Java";

type Row = { response: string; count: number; pct: number };

const ROWS: Row[] = frcData.data;
const TOTAL = frcData.total;

type ChartColors = {
  highlight: string;
  slice: string;
  sliceAlt: string;
  border: string;
  fg: string;
};

function resolveCssVar(name: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved;
}

function readColors(): ChartColors {
  return {
    highlight: resolveCssVar("--color-accent-danger"),
    slice: resolveCssVar("--color-background-offset"),
    sliceAlt: resolveCssVar("--color-foreground-subtle"),
    border: resolveCssVar("--color-background"),
    fg: resolveCssVar("--color-primary"),
  };
}

const EMPTY_COLORS: ChartColors = {
  highlight: "",
  slice: "",
  sliceAlt: "",
  border: "",
  fg: "",
};

function createChartColors(): Accessor<ChartColors> {
  const [colors, setColors] = createSignal<ChartColors>(EMPTY_COLORS, {
    equals: false,
  });

  onMount(() => {
    setColors(readColors());

    const refresh = () => setColors(readColors());

    const classObserver = new MutationObserver(refresh);
    classObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", refresh);

    onCleanup(() => {
      classObserver.disconnect();
      mq.removeEventListener("change", refresh);
    });
  });

  return colors;
}

function sliceColor(label: string, index: number, c: ChartColors): string {
  if (label === HIGHLIGHT) return c.highlight;
  return index % 2 === 0 ? c.slice : c.sliceAlt;
}

export function FRCLanguageUsageGraph(): JSX.Element {
  const colors = createChartColors();
  let canvas: HTMLCanvasElement | undefined;
  let chart: Chart<"doughnut", number[], string> | undefined;

  const buildConfig = (
    c: ChartColors,
  ): ChartConfiguration<"doughnut", number[], string> => {
    const labels = ROWS.map((r) => r.response);
    const values = ROWS.map((r) => r.pct);
    return {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            label: "% of teams",
            data: values,
            backgroundColor: labels.map((l, i) => sliceColor(l, i, c)),
            borderColor: c.border,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        cutout: "55%",
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const row = ROWS[ctx.dataIndex]!;
                return ` ${row.response}: ${row.count.toLocaleString()} (${row.pct.toFixed(1)}%)`;
              },
            },
          },
        },
      },
    };
  };

  onMount(() => {
    if (!canvas) return;
    chart = new Chart(canvas, buildConfig(colors()));
  });

  createEffect(() => {
    const c = colors();
    if (!chart) return;
    const next = buildConfig(c);
    chart.data.datasets[0]!.backgroundColor =
      next.data.datasets[0]!.backgroundColor;
    chart.data.datasets[0]!.borderColor = next.data.datasets[0]!.borderColor;
    chart.update();
  });

  onCleanup(() => {
    chart?.destroy();
  });

  return (
    <figure class="not-prose my-8">
      <div class="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
        <div class="relative mx-auto aspect-square w-full max-w-sm">
          <canvas ref={canvas} />
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-background-offset text-foreground-muted">
                <th class="py-2 pr-4 text-left font-normal">Language</th>
                <th class="py-2 pr-4 text-right font-normal">Teams</th>
                <th class="py-2 text-right font-normal">Share</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const isHighlight = row.response === HIGHLIGHT;
                return (
                  <tr class="border-b border-background-offset/50 last:border-b-0">
                    <td
                      class={
                        "py-2 pr-4 " +
                        (isHighlight
                          ? "font-bold text-accent-danger"
                          : "text-primary")
                      }
                    >
                      {row.response}
                    </td>
                    <td class="py-2 pr-4 text-right tabular-nums text-foreground-muted">
                      {row.count.toLocaleString()}
                    </td>
                    <td
                      class={
                        "py-2 text-right tabular-nums " +
                        (isHighlight
                          ? "font-semibold text-accent-danger"
                          : "text-foreground-muted")
                      }
                    >
                      {row.pct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td class="py-2 pr-4 text-foreground-muted">Total</td>
                <td class="py-2 pr-4 text-right tabular-nums text-foreground-muted">
                  {TOTAL.toLocaleString()}
                </td>
                <td class="py-2 text-right tabular-nums text-foreground-muted">
                  100.0%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <figcaption class="mt-4 text-xs text-foreground-muted">
        Programming language reported by FRC teams. Java highlighted. Source:{" "}
        <a
          class="underline"
          href="https://www.firstinspires.org/community-blog/2026-usage-reporting-data"
          target="_blank"
          rel="noreferrer"
        >
          FIRST Inspires 2026 Usage Reporting Data
        </a>
        .
      </figcaption>
    </figure>
  );
}
