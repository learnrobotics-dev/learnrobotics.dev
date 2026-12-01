import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/solid-router";
import { createEffect } from "solid-js";
import { HydrationScript, isServer } from "solid-js/web";
import { createServerFn } from "@tanstack/solid-start";
import {
  EditorDataProvider,
  UserDataProvider,
  useTheme,
} from "@learnrobotics/db";
import { getSession } from "~/server/session";
import { ErrorPage } from "~/components/ErrorPage/ErrorPage";
import { MonacoPrismStyle } from "~/components/MonacoPrismStyle/MonacoPrismStyle";
import { ModalProvider } from "~/components/ModalManager/ModalManager";
import {
  EnvironmentProvider,
  type Environment,
} from "~/lib/environment-context";
import { getLocale } from "~/paraglide/runtime";
import { m } from "~/paraglide/messages";
import styles from "~/styles.css?url";

const fetchEnvironment = createServerFn({ method: "GET" }).handler(
  async (): Promise<Environment | undefined> => {
    const { getEnv } = await import("~/server/env");
    const { getEnvironment } = await import("@learnrobotics/utils/environment");
    try {
      return getEnvironment(getEnv());
    } catch {
      return undefined;
    }
  },
);

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Learn Robotics" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      // LLM-friendly index of all lessons. Served as text/markdown.
      { rel: "describedby", href: "/api/llms", type: "text/markdown" },
    ],
  }),
  beforeLoad: async () => {
    const [session, environment] = await Promise.all([
      getSession(),
      fetchEnvironment(),
    ]);
    return { session, environment };
  },
  component: RootDocument,
  notFoundComponent: () => (
    <ErrorPage
      code="404"
      title={m.error_404_title()}
      message={m.error_404_message()}
    />
  ),
  errorComponent: (props) => {
    const err = props.error as unknown;
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : undefined;
    const detail = err instanceof Error && err.stack ? err.stack : undefined;
    return (
      <ErrorPage
        code="500"
        title={m.error_500_title()}
        message={message ?? m.error_500_message_fallback()}
        detail={import.meta.env.DEV ? detail : undefined}
        action={
          <button
            type="button"
            onClick={() => window.location.reload()}
            class="rounded border border-background-offset px-4 py-2 text-sm hover:bg-background-offset"
          >
            {m.error_reload()}
          </button>
        }
      />
    );
  },
});

function RootDocument() {
  const ctx = Route.useRouteContext();

  const initialThemeClass = () => {
    const t = ctx().session?.theme;
    return t === "dark" || t === "light" ? t : "";
  };

  return (
    <html lang={getLocale()} class={initialThemeClass()}>
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body>
        <UserDataProvider session={() => ctx().session}>
          <HtmlThemeClassSync />
          <MonacoPrismStyle />
          <EnvironmentProvider environment={() => ctx().environment}>
            <EditorDataProvider>
              <ModalProvider>
                <Outlet />
              </ModalProvider>
            </EditorDataProvider>
          </EnvironmentProvider>
        </UserDataProvider>
        <Scripts />
      </body>
    </html>
  );
}

function HtmlThemeClassSync() {
  const { effectiveTheme } = useTheme();
  if (!isServer) {
    createEffect(() => {
      document.documentElement.className = effectiveTheme();
    });
  }
  return null;
}
