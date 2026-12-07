import { useCallback, useEffect, useState } from 'react';
import { MonthlyRecapModal, useMonthlyRecapCheck } from '../MonthlyRecap';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useCommandMenu } from '../../context/CommandMenuContext';

/**
 * The window that opens once on the desktop Início: the monthly recap. It lived in the old panel of widgets; since P27 L9
 * it opens from the new Início (desktop only, as before). The old panel of widgets left the app (P32 L1), so nothing else
 * shows it. The news modal left in P32 L4.
 */
export default function StartupNotices() {
  const { householdId } = useDefaultHousehold();
  const { shouldShow: shouldShowRecap, markAsSeen: markRecapAsSeen } = useMonthlyRecapCheck();
  const [showRecapModal, setShowRecapModal] = useState(false);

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
      {householdId && <MonthlyRecapModal isOpen={showRecapModal} onClose={handleCloseRecap} householdId={householdId} />}
    </>
  );
}
