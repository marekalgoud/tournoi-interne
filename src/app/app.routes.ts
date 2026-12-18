import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { TournamentStore } from './tournament.store';

const tournamentGuard: CanActivateFn = () =>
  inject(TournamentStore).tournament() ? true : inject(Router).parseUrl('/');

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home/home').then((module) => module.HomePage),
  },
  {
    path: 'tournoi',
    canActivate: [tournamentGuard],
    loadComponent: () =>
      import('./pages/tournament/tournament').then((module) => module.TournamentLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'participants' },
      {
        path: 'rencontres',
        loadComponent: () => import('./pages/matches/matches').then((module) => module.MatchesPage),
      },
      {
        path: 'participants',
        loadComponent: () =>
          import('./pages/participants/participants').then((module) => module.ParticipantsPage),
      },
      {
        path: 'classement',
        loadComponent: () => import('./pages/ranking/ranking').then((module) => module.RankingPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
