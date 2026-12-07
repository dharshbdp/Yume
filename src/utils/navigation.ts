import React from 'react';
import { Home, Zap, Users, Search, Bookmark } from 'lucide-react';
import { Screen } from '../types';

export interface NavItemConfig {
  id: Screen;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const PRIMARY_NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'shorts', label: 'Shorts', icon: Zap },
  { id: 'subscriptions', label: 'Subscriptions', icon: Users },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'library', label: 'Library', icon: Bookmark },
];
