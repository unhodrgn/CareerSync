import { useCallback, useEffect, useState } from 'react';
import { api } from '@/api/client';
import type { Role } from '@/types/common';
import type { RecentApplicationSummary } from '@/types/company';
import type { SeekerOffer } from '@/types/talent';

/**
 * The shell's badges and notification list: a seeker's pending offers, or a company's new applications and the latest
 * ones. A failed request shows none. `refreshOffers` reloads them (pages call it through the outlet context).
 */
export function useShellAlerts(role: Role) {
  const [pendingOffers, setPendingOffers] = useState(0);
  const [pendingOfferItems, setPendingOfferItems] = useState<SeekerOffer[]>([]);
  const [companyAlerts, setCompanyAlerts] = useState(0);
  const [recentApps, setRecentApps] = useState<RecentApplicationSummary[]>([]);
  const [offersRound, setOffersRound] = useState(0);
  const refreshOffers = useCallback(() => setOffersRound((n) => n + 1), []);

  useEffect(() => {
    let current = true;
    if (role === 'seeker') {
      api.myOffers().then(
        (offers) => {
          if (!current) return;
          const pending = offers.filter((o) => o.status === 'pending');
          setPendingOffers(pending.length);
          setPendingOfferItems(pending.slice(0, 6));
        },
        () => {
          if (!current) return;
          setPendingOffers(0);
          setPendingOfferItems([]);
        },
      );
    } else {
      api.myCompanyOverview().then(
        (ov) => {
          if (!current) return;
          setCompanyAlerts(ov.stage_counts.submitted);
          setRecentApps(ov.recent_applications);
        },
        () => {
          if (!current) return;
          setCompanyAlerts(0);
          setRecentApps([]);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [role, offersRound]);

  return { pendingOffers, pendingOfferItems, companyAlerts, recentApps, refreshOffers };
}

export type ShellAlerts = ReturnType<typeof useShellAlerts>;
