import MobileHome from '../components/home/MobileHome';
import StartupNotices from '../components/home/StartupNotices';
import { useIsMobileShell } from '../hooks/useIsMobileShell';

/**
 * The Início (P27 L9): the same four blocks on the phone and on desktop; from 768 px up the blocks sit in two columns.
 * The panel of widgets that used to be the desktop Início is the page of the route /app/reports/classic.
 */
const Dashboard = () => {
  const isMobileShell = useIsMobileShell();
  return (
    <>
      <MobileHome wide={!isMobileShell} />
      {/* The news and the monthly recap open on desktop, as they did on the old Início. */}
      {!isMobileShell && <StartupNotices />}
    </>
  );
};

export default Dashboard;
