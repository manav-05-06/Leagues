import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getTodayDateKey } from './api';
import { currentSeason } from './ui/seasons.js';
import { addRecent } from './ui/playerSearch.js';
import { cleanPicks, togglePick } from './ui/beatModel.js';
import { cleanGuess } from './ui/guess.js';

// Wrap our store inside `persist`
export const useAppStore = create(
  persist(
    (set) => ({
      // --- Standard UI State (Not Saved to LocalStorage) ---
      selectedLeague: 'all',
      selectedSeason: currentSeason('all'),
      selectedDate: getTodayDateKey(),
      selectedMatch: null,
      selectedMatchId: null,
      selectedPlayer: null,
      activeTab: 'matches',
      statusFilter: 'all',
      // Matches page team filter: a team picked from the list ({ id, name }) and/or typed text.
      // Cleared when the league, season or day changes; kept while a match popup opens and closes.
      teamFilter: null,
      teamQuery: '',
      tacticsSeed: null,

      // --- Favorites State (Saved to LocalStorage) ---
      favorites: [], 

      // --- Followed teams and match alerts (saved) ---
      followedTeams: [], // [{ id, name, logo }]
      alertPrefs: { soon: true, kickoff: true, goals: true, redCards: true, fullTime: true },
      // Phone notifications (web push) turned on for this device: see src/push.js.
      pushEnabled: false,

      // --- Player cards opened lately, for the players page (saved) ---
      recentPlayers: [], // [{ id, name, team, teamLogo, pos, retired, leagueSlug }], newest first
      followedPlayers: [], // the same shape, in the order followed

      // --- "Beat the model" picks, by match id (saved): see src/ui/beatModel.js ---
      picks: {},

      // --- The daily guessing game: today's game and the streak, for each puzzle (saved): see src/ui/guess.js ---
      guess: cleanGuess(),

      // --- Actions ---
      // A new league starts on its own current season (MLS follows the calendar);
      // a season picked for it stays while moving between its fixtures, table and stats.
      setSelectedLeague: (league) => set((state) => (
        state.selectedLeague === league
          ? {}
          : { selectedLeague: league, selectedSeason: currentSeason(league), teamFilter: null, teamQuery: '' }
      )),
      setSelectedSeason: (season) => set((state) => (
        state.selectedSeason === season ? {} : { selectedSeason: season, teamFilter: null, teamQuery: '' }
      )),
      setSelectedDate: (dateKey) => set((state) => (
        state.selectedDate === dateKey ? {} : { selectedDate: dateKey, teamFilter: null, teamQuery: '' }
      )),
      setSelectedMatch: (match) => set({ selectedMatch: match, selectedMatchId: match?.id ?? null }),
      setSelectedMatchId: (id) => set((state) => ({ 
        selectedMatchId: id, 
        selectedMatch: id ? (state.selectedMatch?.id === id ? state.selectedMatch : { id }) : null 
      })),
      setSelectedPlayer: (player) => set({ selectedPlayer: player }),
      setActiveTab: (tab) => set({ activeTab: tab }),
      setStatusFilter: (filter) => set({ statusFilter: filter }),
      setTeamFilter: (team) => set({ teamFilter: team?.id ? { id: String(team.id), name: team.name || '' } : null }),
      setTeamQuery: (query) => set({ teamQuery: String(query ?? '') }),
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
      // Follow or unfollow a player (by id).
      toggleFollowPlayer: (player) => set((state) => {
        const id = String(player?.id ?? '');
        if (!id) return {};
        if (state.followedPlayers.some((p) => p.id === id)) {
          return { followedPlayers: state.followedPlayers.filter((p) => p.id !== id) };
        }
        return { followedPlayers: [...state.followedPlayers, { ...player, id }] };
      }),
      togglePick: (match, outcome) => set((state) => ({ picks: togglePick(state.picks, match, outcome, Date.now()) })),
      // change(picks) gives the new picks, or the same object to leave everything alone.
      updatePicks: (change) => set((state) => {
        const picks = change(state.picks);
        return picks === state.picks ? state : { picks };
      }),
      setGuess: (kind, saved) => set((state) => ({ guess: { ...state.guess, [kind]: saved } })),
      setAlertPref: (key, value) => set((state) => ({ alertPrefs: { ...state.alertPrefs, [key]: value } })),
      setPushEnabled: (on) => set({ pushEnabled: Boolean(on) }),
      addRecentPlayer: (entry) => set((state) => (entry?.id ? {
        recentPlayers: addRecent(state.recentPlayers, entry),
        // A followed player's club can change: the card just read is the latest.
        followedPlayers: state.followedPlayers.map((p) => (p.id === entry.id ? entry : p)),
      } : {})),
      clearRecentPlayers: () => set({ recentPlayers: [] }),
    }),
    {
      name: 'matchday-storage', // Name of the key in localStorage
      // Only what the user chose is saved, never UI state like the open tab.
      partialize: (state) => ({
        favorites: state.favorites,
        followedTeams: state.followedTeams,
        alertPrefs: state.alertPrefs,
        pushEnabled: state.pushEnabled,
        recentPlayers: state.recentPlayers,
        followedPlayers: state.followedPlayers,
        picks: state.picks,
        guess: state.guess,
      }),
      // Older saves have no alert settings: fill in the defaults.
      merge: (saved, current) => ({
        ...current,
        ...saved,
        alertPrefs: { ...current.alertPrefs, ...(saved?.alertPrefs || {}) },
        followedTeams: Array.isArray(saved?.followedTeams) ? saved.followedTeams : [],
        recentPlayers: Array.isArray(saved?.recentPlayers) ? saved.recentPlayers : [],
        followedPlayers: Array.isArray(saved?.followedPlayers) ? saved.followedPlayers : [],
        picks: cleanPicks(saved?.picks),
        guess: cleanGuess(saved?.guess),
      }),
    }
  )
);

export default useAppStore;
