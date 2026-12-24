import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Links,
  Outlet,
  Scripts,
  ScrollRestoration,
  type LinksFunction,
} from "react-router";
import appStyles from "~/app.css?url";
import { useBootstrap } from "~/bootstrap/useBootstrap";
import { useTranslation } from "react-i18next";
import { UserPrefsProvider, useUserPrefs } from "~/state/user-prefs-state";
import TopBar from "./layout/TopBar";
import PageTitle from "./layout/PageTitle";
import { CollectionsProvider } from "./state/collections-state";
import "~/i18n/init";
import { I18nSync } from "./i18n/sync";
import { Toaster } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: appStyles },
];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  },
});

function BootstrapBanner() {
  const { state } = useUserPrefs();
  const { t } = useTranslation();
  const boot = useBootstrap(state.includePrestige);

  // English skips metaI18n, so the first Chinese refresh has no placeholder.
  const [hasBootstrapped, setHasBootstrapped] = useState(false);
  useEffect(() => {
    if (!boot.isLoading && !boot.error) setHasBootstrapped(true);
  }, [boot.isLoading, boot.error]);

  if (!hasBootstrapped && boot.isLoading) {
    return <div className="p-4 border-b">{t("bootstrap.loading")}</div>;
  }
  if (boot.error) {
    return (
      <div className="p-4 border-b text-red-600">
        {t("bootstrap.load-failed")}
      </div>
    );
  }
  return null;
}

export default function App() {
  return (
    <html lang="en">
      <head>
        <Links />
      </head>
      <body className="bg-background text-foreground">
        <TooltipProvider>
          <QueryClientProvider client={queryClient}>
            <UserPrefsProvider>
              <CollectionsProvider>
                <PageTitle />
                <I18nSync />
                <div className="flex flex-col min-h-screen">
                  <TopBar />
                  <BootstrapBanner />
                  <main className="flex-1">
                    <Outlet />
                  </main>
                </div>
                <Toaster
                  position="top-center"
                  richColors
                  toastOptions={{
                    duration: 2500,
                  }}
                />
              </CollectionsProvider>
            </UserPrefsProvider>
          </QueryClientProvider>
          <ScrollRestoration />
          <Scripts />
        </TooltipProvider>
      </body>
    </html>
  );
}
