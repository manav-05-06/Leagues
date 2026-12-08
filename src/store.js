import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getTodayDateKey } from './api';

// Wrap our store inside `persist`
export const useAppStore = create(
  persist(
    (set) => ({
      // --- Standard UI State (Not Saved to LocalStorage) ---
      selectedLeague: 'all',
      selectedSeason: '2026',
      selectedDate: getTodayDateKey(),
      selectedMatch: null,
      selectedMatchId: null,
      selectedPlayer: null,
      activeTab: 'matches',
      statusFilter: 'all',
      tacticsSeed: null,

      // --- Favorites State (Saved to LocalStorage) ---
      favorites: [], 

      // --- Followed teams and match alerts (saved) ---
      followedTeams: [], // [{ id, name, logo }]
      alertPrefs: { soon: true, kickoff: true, goals: true, redCards: true, fullTime: true },
      // Phone notifications (web push) turned on for this device: see src/push.js.
      pushEnabled: false,

      // --- Actions ---
      setSelectedLeague: (league) => set({ selectedLeague: league }),
      setSelectedSeason: (season) => set({ selectedSeason: season }),
      setSelectedDate: (dateKey) => set({ selectedDate: dateKey }),
      setSelectedMatch: (match) => set({ selectedMatch: match, selectedMatchId: match?.id ?? null }),
      setSelectedMatchId: (id) => set((state) => ({ 
        selectedMatchId: id, 
        selectedMatch: id ? (state.selectedMatch?.id === id ? state.selectedMatch : { id }) : null 
      })),
      setSelectedPlayer: (player) => set({ selectedPlayer: player }),
      setActiveTab: (tab) => set({ activeTab: tab }),
      setStatusFilter: (filter) => set({ statusFilter: filter }),
      setTacticsSeed: (seed) => set({ tacticsSeed: seed }),

      // Toggle favorite action (adds if missing, removes if exists)
      toggleFavorite: (matchId) => set((state) => {
        if (state.favorites.includes(matchId)) {
          return { favorites: state.favorites.filter(id => id !== matchId) };
        } else {
          return { favorites: [...state.favorites, matchId] };
        }
      }),

      // Follow or unfollow a team (by id); keeps name and crest for the Saved page.
      toggleFollowTeam: (team) => set((state) => {
        const id = String(team?.id ?? '');
        if (!id) return {};
        if (state.followedTeams.some((t) => t.id === id)) {
          return { followedTeams: state.followedTeams.filter((t) => t.id !== id) };
        }
        return { followedTeams: [...state.followedTeams, { id, name: team.name || '', logo: team.logo || '' }] };
      }),
      setAlertPref: (key, value) => set((state) => ({ alertPrefs: { ...state.alertPrefs, [key]: value } })),
      setPushEnabled: (on) => set({ pushEnabled: Boolean(on) }),
    }),
    {
      name: 'matchday-storage', // Name of the key in localStorage
      // Only what the user chose is saved, never UI state like the open tab.
      partialize: (state) => ({
        favorites: state.favorites,
        followedTeams: state.followedTeams,
        alertPrefs: state.alertPrefs,
        pushEnabled: state.pushEnabled,
      }),
      // Older saves have no alert settings: fill in the defaults.
      merge: (saved, current) => ({
        ...current,
        ...saved,
        alertPrefs: { ...current.alertPrefs, ...(saved?.alertPrefs || {}) },
        followedTeams: Array.isArray(saved?.followedTeams) ? saved.followedTeams : [],
      }),
    }
  )
);

export default useAppStore;
