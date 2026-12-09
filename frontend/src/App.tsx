import {useLocale} from "./lib/i18n";
import {t} from "./lib/i18n";
import { useEffect, type ReactNode } from "react";
import { AppShell } from "./components/AppShell";
import { LoadingState } from "./components/Feedback";
import { useAuth } from "./lib/auth";
import { navigate, useLocation } from "./lib/router";
import { ActivityPage } from "./pages/ActivityPage";
import { HeatmapPage } from "./pages/HeatmapPage";
import { AdminPage } from "./pages/AdminPage";
import { CreateGroupPage } from "./pages/CreateGroupPage";
import { EventDetailPage } from "./pages/EventDetailPage";
import { EventsPage } from "./pages/EventsPage";
import { CalendarPage } from "./pages/CalendarPage";
import { LoginPage } from "./pages/LoginPage";
import { PersonalAccountPage } from "./pages/PersonalAccountPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { GroupsPage } from "./pages/GroupsPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PlayerProfilePage } from "./pages/PlayerProfilePage";
import { PlayersPage } from "./pages/PlayersPage";
import { RankingsPage } from "./pages/RankingsPage";

function Protected({ children, adminOnly=false,ownerOnly=false,personalOnly=false }: { children: ReactNode; adminOnly?:boolean;ownerOnly?:boolean;personalOnly?:boolean }) {
  const { authenticated, loading, canEdit,canManage,role } = useAuth();
  const denied=adminOnly&&!canEdit||ownerOnly&&!canManage||personalOnly&&role!=="officer"&&role!=="analyst";
  useEffect(() => { if (!loading && !authenticated) navigate("/login"); else if(!loading&&denied)navigate("/"); }, [authenticated, loading, denied]);
  if (loading || !authenticated || denied) return <div className="page"><LoadingState label={t("Verifying access")} /></div>;
  return children;
}

export default function App() {
  useLocale(); // Re-render the existing route tree; never key it by language.
  const { path, search } = useLocation();
  const { loading } = useAuth();
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-nav]");
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); navigate(link.pathname+link.search);
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);
  if (loading) return <div className="boot-screen"><LoadingState label={t("Establishing secure session")} /></div>;
  if (path === "/login") {
    const staff = new URLSearchParams(search).get("mode") === "admin";
    return <LoginPage key={staff ? "staff" : "member"} staff={staff} />;
  }
  let content: ReactNode;
  if (path === "/") content = <Protected><OverviewPage /></Protected>;
  else if (path === "/onboarding") content = <Protected ownerOnly><OnboardingPage /></Protected>;
  else if (path === "/groups/new") content = <Protected ownerOnly><CreateGroupPage /></Protected>;
  else if (path === "/groups") content = <Protected ownerOnly><GroupsPage /></Protected>;
  else if (path === "/players") content = <Protected><PlayersPage key={search} /></Protected>;
  else if (path.startsWith("/players/")) content = <Protected><PlayerProfilePage fid={decodeURIComponent(path.slice(9))} search={search} /></Protected>;
  else if (path === "/calendar") content = <Protected><CalendarPage /></Protected>;
  else if (path === "/events") content = <Protected><EventsPage /></Protected>;
  else if (path.startsWith("/events/")) content = <Protected><EventDetailPage id={decodeURIComponent(path.slice(8))} /></Protected>;
  else if (path === "/activity") content = <Protected><ActivityPage /></Protected>;
  else if (path === "/heatmap") content = <Protected><HeatmapPage /></Protected>;
  else if (path === "/rankings") content = <Protected><RankingsPage /></Protected>;
  else if (path === "/admin") content = <Protected adminOnly><AdminPage /></Protected>;
  else if(path==="/account") content=<Protected personalOnly><PersonalAccountPage/></Protected>;
  else content = <NotFoundPage />;
  return <AppShell path={path}>{content}</AppShell>;
}
