import { useCallback, useEffect, useState } from 'react';
import { WhatsNewModal, WHATS_NEW_DISMISSED_KEY } from '../WhatsNewModal';
import { MonthlyRecapModal, useMonthlyRecapCheck } from '../MonthlyRecap';
import { useAuth } from '../../context/AuthContext';
import { useUser } from '../../hooks/api/useUsers';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useCommandMenu } from '../../context/CommandMenuContext';

/**
 * The windows that open once on the desktop Início: the news of a release (after the onboarding, until dismissed) and
 * the monthly recap. They lived in the old panel of widgets; since P27 L9 they open from the new Início (desktop only,
 * as before). The old panel of widgets left the app (P32 L1), so nothing else shows them.
 */
export default function StartupNotices() {
  const { currentUser } = useAuth();
  const { data: user } = useUser();
  const { householdId } = useDefaultHousehold();
  const { shouldShow: shouldShowRecap, markAsSeen: markRecapAsSeen } = useMonthlyRecapCheck();
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(false);
  const [showRecapModal, setShowRecapModal] = useState(false);

  // The news: once per release, only after the onboarding.
  useEffect(() => {
    const check = () => {
      if (!currentUser) {
        setShowWhatsNewModal(false);
        return;
      }
      if (localStorage.getItem(WHATS_NEW_DISMISSED_KEY) === 'true') {
        setShowWhatsNewModal(false);
        return;
      }
      if (user?.onboardingCompleted === true) {
        setTimeout(() => setShowWhatsNewModal(true), 1000);
      }
    };
    const timer = setTimeout(check, 500);
    return () => clearTimeout(timer);
  }, [currentUser, user]);

  // The monthly recap, a little after the page opens.
  useEffect(() => {
    if (shouldShowRecap && householdId) {
      const timer = setTimeout(() => setShowRecapModal(true), 2000);
      return () => clearTimeout(timer);
    }
  }, [shouldShowRecap, householdId]);

  const handleCloseRecap = () => {
    setShowRecapModal(false);
    markRecapAsSeen();
  };

  // The command menu (and the browser console, for tests) can open the recap by hand.
  const { registerHandler, unregisterHandler } = useCommandMenu();
  const handleOpenRecap = useCallback(() => {
    if (householdId) {
      setShowRecapModal(true);
      import('../../utils/analytics').then(({ analyticsHelpers }) => {
        analyticsHelpers.logMonthlyRecapViewed();
      });
    }
  }, [householdId]);

  useEffect(() => {
    registerHandler('showMonthlyRecap', handleOpenRecap);
    return () => unregisterHandler('showMonthlyRecap');
  }, [registerHandler, unregisterHandler, handleOpenRecap]);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    w.openMonthlyRecap = handleOpenRecap;
    w.resetMonthlyRecap = () => {
      localStorage.removeItem('monthlyRecapLastShown');
      handleOpenRecap();
    };
    return () => {
      delete w.openMonthlyRecap;
      delete w.resetMonthlyRecap;
    };
  }, [handleOpenRecap]);

  return (
    <>
      <WhatsNewModal isOpen={showWhatsNewModal} onClose={() => setShowWhatsNewModal(false)} />
      {householdId && <MonthlyRecapModal isOpen={showRecapModal} onClose={handleCloseRecap} householdId={householdId} />}
    </>
  );
}
