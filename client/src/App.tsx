import { Lobby } from './components/Lobby';
import { Session } from './components/Session';
import { useSession } from './store';

export default function App() {
  const room = useSession((s) => s.room);
  return room ? <Session /> : <Lobby />;
}
