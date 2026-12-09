import {LanguageSwitcher} from "./LanguageSwitcher";
import {translateLabel} from "../lib/i18n";
import {t} from "../lib/i18n";
import {
  BarChart3,
  Activity,
  History,
  CalendarRange,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
  X,
  LayoutDashboard,
  Grid3X3,
  Layers,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { useGroupContext } from "../lib/group-context";
import { navigate } from "../lib/router";
import { allowNavigation } from "../lib/navigation-guard";
import { Brand } from "./Brand";
import { ProductionVersion } from "./ProductionVersion";

const navItems = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/calendar", label: "Calendar", icon: CalendarRange },
  { href: "/players", label: "Players", icon: Users },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/heatmap", label: "Activity heatmap", icon: Grid3X3 },
  { href: "/rankings", label: "Rankings", icon: BarChart3 },
  { href: "/events", label: "Event history", icon: History },
  { href: "/groups", label: "Groups", icon: Layers },
  { href: "/admin", label: "Admin", icon: Settings },
  { href: "/account", label: "My account", icon: Settings },
];

export function AppShell({ path, children }: { path: string; children: ReactNode }) {
  const { authenticated, logout, canEdit, canManage, role } = useAuth();
  const { groups, selectedGroup, primaryAlliance, selectGroup, loading } = useGroupContext();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || target.matches("input, textarea, select")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    if (search.trim()) navigate(`/players?q=${encodeURIComponent(search.trim())}`);
  };

  const selectNav = (target: string) => {
    navigate(target);
    setMobileOpen(false);
  };

  const signOut = async () => {
    if (!allowNavigation()) return;
    await logout();
    navigate("/login");
  };

  return (
    <div className={`app-shell${path==="/"?" overview-theme":path==="/calendar"?" calendar-theme":path==="/players"||path.startsWith("/players/")?" players-theme":(path==="/activity"||path==="/heatmap")?" activity-theme":path==="/rankings"?" rankings-theme":path==="/events"||path.startsWith("/events/")?" events-theme":path==="/groups"||path==="/groups/new"||path==="/onboarding"?" groups-theme":path==="/admin"||path==="/account"?" admin-theme":""}`}>
      <aside className={`sidebar${mobileOpen ? " sidebar--open" : ""}`}>
        <div className="sidebar__mobile-head">
          <Brand />
          <button className="icon-button" onClick={() => setMobileOpen(false)} aria-label={t("Close navigation")}>
            <X size={20} />
          </button>
        </div>
        <div className="sidebar__brand"><Brand /></div>
        <div className="sidebar__rule" />
        <nav aria-label={t("Primary navigation")}>
          {navItems.filter(item=>item.href==="/groups"?canManage:item.href==="/admin"?canEdit:item.href==="/account"?role==="officer"||role==="analyst":true).map(({ href, label, icon: Icon }) => {
            const selected = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <button
                key={href}
                className={`nav-item${selected ? " nav-item--selected" : ""}`}
                onClick={() => selectNav(href)}
              >
                <Icon size={19} strokeWidth={1.8} />
                <span>{translateLabel(label)}</span>
              </button>
            );
          })}
        </nav>
        <LanguageSwitcher/>
        <div className="sidebar__context">
          <span className="context-mark">WOS</span>
          <span><strong>Whiteout Survival</strong><small>{t("Alliance workspace")}</small></span>
        </div>
      </aside>
      {mobileOpen && <button className="sidebar-scrim" aria-label={t("Close navigation")} onClick={() => setMobileOpen(false)} />}

      <div className="workspace">
        <header className="topbar">
          <button className="icon-button topbar__menu" onClick={() => setMobileOpen(true)} aria-label={t("Open navigation")}>
            <Menu size={21} />
          </button>
          <div className="topbar__mobile-brand"><Brand compact /></div>
          {authenticated ? (
            <div className="topbar__workspace-tools">
              {selectedGroup ? <>
                {groups.length>1 ? <label className="context-select"><span>{t("Group")}</span><select disabled={loading} value={selectedGroup.id} onChange={(event) => selectGroup(event.target.value)} aria-label={t("Current group")}>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}{group.status === "archived" ? " · "+t("archived") : ""}</option>)}</select></label> : <span className="topbar__managed-workspace" aria-label={t("Managed workspace")}>{primaryAlliance?.name??selectedGroup.name}{selectedGroup.status==="archived"?" · "+t("archived"):""}</span>}
              </> : <span className="topbar__setup">{t("Set up a group to begin")}</span>}
              <form className="global-search" onSubmit={submitSearch} role="search"><Search size={18} /><input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search players by ID or nickname")} aria-label={t("Search players")} /><kbd>/</kbd></form>
            </div>
          ) : <div className="topbar__spacer" />}
          <div className="topbar__actions">
            {(role==="member"||role==="analyst")&&<span className="member-access-label">{t("Read-only")}</span>}
            {authenticated ? (
              <button className="utility-button" onClick={signOut}><LogOut size={17} />{t("Sign out")}</button>
            ) : (
              <button className="utility-button" onClick={() => navigate("/login")}><LogIn size={17} />{t("Sign in")}</button>
            )}
          </div>
        </header>
        <main className="main-content">{path==="/calendar"||path==="/groups"||path==="/admin"||path.startsWith("/events/")||path.startsWith("/players/")?<Fragment key={selectedGroup?.id??""}>{children}</Fragment>:children}</main>
        <footer className="statusbar">
          <span>{t("Alliance workspace")}</span>
          {authenticated && canManage && <ProductionVersion />}
          <span className="statusbar__note">{t("Verified records only · no inferred absences")}</span>
        </footer>
      </div>
    </div>
  );
}
