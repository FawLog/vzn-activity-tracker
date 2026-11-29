import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { allowNavigation } from "./navigation-guard";
import { useAuth } from "./auth";
import type { Alliance, AllianceGroup } from "./types";

interface GroupContextValue {
  groups: AllianceGroup[];
  alliances: Alliance[];
  selectedGroup: AllianceGroup | null;
  primaryAlliance: Alliance | null;
  loading: boolean;
  refresh: (selection?: { groupId?: string }) => Promise<void>;
  selectGroup: (groupId: string) => void;
}

const GroupContext = createContext<GroupContextValue | null>(null);
const GROUP_KEY = "vzn-active-group";

export function GroupProvider({ children }: { children: ReactNode }) {
  const { authenticated } = useAuth();
  const [groups, setGroups] = useState<AllianceGroup[]>([]);
  const [alliances, setAlliances] = useState<Alliance[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(() => localStorage.getItem(GROUP_KEY));
  const selectedRef = useRef(selectedGroupId);
  const generation = useRef(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (selection?: { groupId?: string }) => {
    const request = ++generation.current;
    if (!authenticated) { setGroups([]); setAlliances([]); setLoading(false); return; }
    setLoading(true);
    try {
      const nextGroups = (await api.groups()).items;
      if (request !== generation.current) return;
      const targetGroupId = selection?.groupId ?? selectedRef.current;
      const activeGroup = nextGroups.find(group => group.id === targetGroupId)
        ?? nextGroups.find(group => group.status === "active") ?? nextGroups[0] ?? null;
      const nextAlliances = activeGroup ? (await api.alliances(activeGroup.id)).items : [];
      if (request !== generation.current) return;
      // Commit group and its alliances together. Never retain a previous group's
      // roster or choose an auxiliary alliance as a fallback.
      setGroups(nextGroups);
      setAlliances(nextAlliances);
      selectedRef.current = activeGroup?.id ?? null;
      setSelectedGroupId(selectedRef.current);
      if (activeGroup) localStorage.setItem(GROUP_KEY, activeGroup.id);
      else localStorage.removeItem(GROUP_KEY);
    } finally { if (request === generation.current) setLoading(false); }
  }, [authenticated]);

  useEffect(() => {
    localStorage.removeItem("vzn-active-alliance");
    void refresh().catch(() => undefined);
    return () => { generation.current++; };
  }, [refresh]);

  const selectGroup = useCallback((groupId: string) => {
    if (!allowNavigation() || groupId === selectedRef.current) return;
    void refresh({groupId}).catch(() => undefined);
  }, [refresh]);
  const selectedGroup = groups.find(group => group.id === selectedGroupId) ?? null;
  const primaryAlliance = alliances.find(alliance => alliance.group_id === selectedGroup?.id && alliance.alliance_type === "primary") ?? null;
  const value = useMemo(() => ({ groups, alliances, selectedGroup, primaryAlliance, loading, refresh, selectGroup }), [groups, alliances, selectedGroup, primaryAlliance, loading, refresh, selectGroup]);
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

export function useGroupContext(): GroupContextValue {
  const context = useContext(GroupContext);
  if (!context) throw new Error("useGroupContext must be used inside GroupProvider");
  return context;
}
